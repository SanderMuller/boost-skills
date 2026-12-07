---
name: production-queries
description: "Write, check and hand over SQL that runs on a production database, and recover when one blocks the app. Covers MySQL/InnoDB and PostgreSQL. Activates when: writing a query for production, asking the user to run a query on production, analysis or reporting queries on live data, a temporary table or INSERT ... SELECT on production, a lock wait timeout in production, a production query that runs long, timed out or was killed, or when the user mentions: prod query, production query, run this on production, query timeout, lock wait timeout, KILL query, processlist, pg_stat_activity."
metadata:
  boost-tags: "database"
---

# Production Queries

The user runs analysis SQL on production because the data is only there. Complex queries are fine. This skill makes sure the query does not block the app, and that the user knows how to find and stop it when it does.

## The failure this skill prevents

An analyst runs `CREATE TEMPORARY TABLE tmp_orders AS SELECT ... FROM orders ...` on a MySQL primary. It is a read, so it looks safe. Under the default REPEATABLE READ, InnoDB puts a shared lock on every `orders` row it reads. The client gives up after 30 seconds and shows a timeout, but the server keeps running the statement. Every app request and queue job that updates an order now waits, and fails with `1205 Lock wait timeout exceeded`. Someone runs a smaller version of the query, which queues more locks behind the first one. Restarts of the app servers and queue workers do nothing, because the lock lives in the database. The outage lasts until someone finds the thread and kills it.

## When to use this skill

- You write SQL that the user, or you through a tool, will run on production, in any client.
- A production query runs long, timed out in the client, or was killed.
- Production shows `1205 Lock wait timeout exceeded`, `Waiting for table metadata lock`, or, on PostgreSQL, queries that wait on a lock.

First find the production engine and its version (`SELECT VERSION();` on MySQL, `SHOW server_version;` on PostgreSQL). The local database can be a different engine. The SQL below is for MySQL 8.0 or later and for PostgreSQL. MariaDB names some of the views and settings differently (for example `max_statement_time` instead of `MAX_EXECUTION_TIME`), so check its documentation before you hand over a MariaDB script.

## What can hurt production

### MySQL / InnoDB

| Statement | Impact under the default REPEATABLE READ |
|---|---|
| `SELECT` | No row locks. It holds a metadata lock on each table until the transaction ends (with autocommit, until the statement ends). A migration on that table waits, and every query that comes after the migration waits too. A long `SELECT` also keeps old row versions alive and loads the server. |
| `CREATE [TEMPORARY] TABLE ... AS SELECT` | A shared lock on every row it reads, until the transaction ends. The app cannot update or delete those rows. |
| `INSERT ... SELECT`, `REPLACE ... SELECT` | The same shared locks on the source rows, plus locks on the rows it writes. |
| `UPDATE`, `DELETE` with a join or subquery | Exclusive locks. Never part of an analysis. |
| `SELECT ... FOR UPDATE` / `FOR SHARE` / `LOCK IN SHARE MODE` | Exclusive or shared locks. Never part of an analysis. |

`SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;` makes the source read of `CREATE TABLE ... AS SELECT` and `INSERT ... SELECT` a plain read without row locks. It does not make the query cheaper, and it does not remove the metadata lock.

### PostgreSQL

A read takes no row locks, and `CREATE TABLE ... AS SELECT` or `INSERT ... SELECT` does not lock the rows it reads. Two risks stay:

- Every statement holds an `ACCESS SHARE` lock on each table it reads until the transaction ends. A migration that needs `ACCESS EXCLUSIVE` (most `ALTER TABLE` forms) waits behind it, and every later read and write on that table queues behind the migration.
- A long transaction holds back vacuum on the whole database, so dead rows build up on busy tables while it runs.

### Which tables are sensitive

The tables that the app writes on each request or in a frequent job are the most sensitive. Find them before you hand over the query: read the models, jobs and scheduled commands that write the tables the query reads. Name them to the user.

## Before you hand the query over

1. Prefer a read replica or a copy of production. Ask the user whether one is available for this analysis. A locking read on a replica does not block the app's writes, but it has limits:
   - On MySQL, a long locking read can hold up the replication applier. The replica then lags, and an app that reads from it gets old data.
   - A PostgreSQL hot standby allows no temporary tables and no `CREATE TABLE ... AS SELECT`, so use CTEs or subqueries there. Replication can cancel a long query on it (`canceling statement due to conflict with recovery`), or the query can delay replay. `hot_standby_feedback` prevents only the conflicts from cleanup of dead rows, and it holds back vacuum on the primary instead. Other conflicts, for example a lock that DDL on the primary needs, can still cancel the query.
2. On MySQL, have the user check the server first: `SELECT @@binlog_format, @@transaction_isolation;`. READ COMMITTED removes the source-row locks when `binlog_format` is `ROW` (the default in current MySQL) or `MIXED`. With `STATEMENT` and binary logging on, a write under READ COMMITTED fails with error 1665. Then leave out the READ COMMITTED line, and use a plain `SELECT`, a replica, or short steps under REPEATABLE READ that hold their locks for seconds only.
3. Use a plain `SELECT` where you can. When you need a working table, build it in steps, each one under READ COMMITTED on MySQL.
4. Run the whole script on a local or staging database first. Fix syntax there, not on production.
5. Read `EXPLAIN` for each heavy statement. Look for a full scan of a large table (`type: ALL` on MySQL, `Seq Scan` on PostgreSQL), a dependent subquery that runs for each row, or a join column with no index.
6. Split the work by date or id range (for example `SET @from = ..., @to = ...;`) so that each statement finishes in seconds. Keep autocommit on, or commit after each step: a lock lasts until the transaction ends, so short statements in one long transaction still block the app. Start with the smallest range, and scale up only when it runs fast.
7. Set a time limit:
   - MySQL: `SET SESSION MAX_EXECUTION_TIME = 30000;` or the hint `SELECT /*+ MAX_EXECUTION_TIME(30000) */ ...`. MySQL applies this limit only to a read-only `SELECT`. It does not stop `CREATE TABLE ... AS SELECT` or `INSERT ... SELECT`.
   - PostgreSQL: `SET statement_timeout = '30s';`. It applies to every statement. Add `SET lock_timeout = '5s';` so that the query gives up instead of queueing behind a lock.
8. Put a header at the top of every file of production queries. On MySQL, the user runs it in a new session, before any `BEGIN`. Inside an open transaction, `SET SESSION TRANSACTION ISOLATION LEVEL` applies only to the next transaction, so the current one still locks every row it reads. For MySQL:

   ```sql
   -- PRODUCTION: run in a new session, before any BEGIN:
   SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
   SET SESSION MAX_EXECUTION_TIME = 30000;
   SELECT CONNECTION_ID();  -- write this id down outside the client
   -- A client timeout does not stop a statement on the server. If a statement runs longer
   -- than a minute, run KILL <id>; with the id above, from another connection.
   ```

   For PostgreSQL:

   ```sql
   -- PRODUCTION: run in one session, first:
   SET statement_timeout = '30s';
   SET lock_timeout = '5s';
   SELECT pg_backend_pid();  -- write this pid down outside the client
   -- A client timeout does not always stop a statement on the server. If a statement runs
   -- longer than a minute, run SELECT pg_terminate_backend(<pid>); from another connection.
   ```

9. Tell the user in the chat which statement is the heavy one, and how long it took locally. Local data is small, so a fast local run proves only that the syntax is correct.
10. Tell the user what to do after a client timeout or a lost connection. The client reconnects with a new connection id, and the old statement can keep running on the server. First find the old statement and stop it. Only then run the query again, or a split version of it. A retry that starts while the first statement still runs doubles the load and the locks.

## While it runs

Have the user check from a second connection. Arrange a connection with enough privileges before the run starts:

- MySQL: `information_schema.innodb_trx` fails without the `PROCESS` privilege, `sys.innodb_lock_waits` also needs `SELECT` and `EXECUTE` on `sys`, and `performance_schema` needs `SELECT`. Without `PROCESS`, the processlist shows only the user's own threads. Metadata locks show only when the `wait/lock/metadata/sql/mdl` instrument is on (`SELECT ENABLED FROM performance_schema.setup_instruments WHERE NAME = 'wait/lock/metadata/sql/mdl';`, on by default). Run the monitoring queries once before the analysis starts, so a missing privilege or instrument shows up before an incident. When a check cannot run, an empty result means "unknown", not "no impact".
- PostgreSQL: without `pg_read_all_stats` (or superuser), `pg_stat_activity` hides the state and query of other roles' sessions, and the query below drops them. Then an empty result means "unknown", not "no impact". Keep this connection in autocommit mode: inside a transaction, PostgreSQL shows the same snapshot of `pg_stat_activity` on each run.

MySQL:

```sql
SELECT id, user, host, time, state, LEFT(info, 120) AS query
FROM information_schema.processlist
WHERE command <> 'Sleep' ORDER BY time DESC;

SELECT trx_mysql_thread_id, trx_started, trx_rows_locked, trx_state
FROM information_schema.innodb_trx ORDER BY trx_started;

SELECT COUNT(*) AS row_lock_waits FROM sys.innodb_lock_waits;

-- Metadata locks on one table, the sleeping holders included:
SELECT t.PROCESSLIST_ID AS id, t.PROCESSLIST_USER AS user, t.PROCESSLIST_HOST AS host,
       t.PROCESSLIST_COMMAND AS command, t.PROCESSLIST_TIME AS time, ml.LOCK_TYPE, ml.LOCK_STATUS
FROM performance_schema.metadata_locks ml
JOIN performance_schema.threads t ON t.THREAD_ID = ml.OWNER_THREAD_ID
WHERE ml.OBJECT_TYPE = 'TABLE' AND ml.OBJECT_SCHEMA = '<schema>' AND ml.OBJECT_NAME = '<table>'
ORDER BY ml.LOCK_STATUS, t.PROCESSLIST_TIME DESC;
```

`sys.innodb_lock_waits` shows only row-lock waits. A metadata-lock queue, for example an `ALTER` that waits behind a long `SELECT`, shows only in `performance_schema.metadata_locks`, as `PENDING` rows. The processlist query skips `Sleep` threads, so it does not show an idle holder with an open transaction.

PostgreSQL:

```sql
SELECT pid, usename, state, now() - query_start AS runtime, wait_event_type,
       pg_blocking_pids(pid) AS blocked_by, LEFT(query, 120) AS query
FROM pg_stat_activity
WHERE state <> 'idle' AND pid <> pg_backend_pid()
ORDER BY query_start;
```

Stop the query at once if:

- app queries wait on its thread (`sys.innodb_lock_waits` on MySQL, `blocked_by` on PostgreSQL);
- another query waits on a metadata lock or a table lock behind it;
- the client lost the connection, but the server still shows the statement.

On MySQL, `trx_rows_locked` above 0 is a reason to look, not to stop. An `INSERT` into a normal working table locks its own target rows, also under READ COMMITTED. Check which tables hold the locks:

```sql
SELECT OBJECT_SCHEMA, OBJECT_NAME, LOCK_TYPE, LOCK_MODE, LOCK_STATUS, COUNT(*)
FROM performance_schema.data_locks
WHERE THREAD_ID = (SELECT THREAD_ID FROM performance_schema.threads WHERE PROCESSLIST_ID = <id>)
GROUP BY 1, 2, 3, 4, 5;
```

A table-level `IS` or `IX` lock is normal. Many `RECORD` locks in mode `S` on an app table mean a locking read, so stop it.

## Recover

1. Find the holder. On MySQL, run `SELECT blocking_pid, COUNT(*) AS waiters FROM sys.innodb_lock_waits GROUP BY blocking_pid;` for row locks. One row with many waiters means that one transaction blocks the app, not general load, and `blocking_pid` is the id for `KILL`. For metadata locks, run the `performance_schema.metadata_locks` query above for the table. A thread with a `GRANTED` lock and no `PENDING` lock is a candidate holder, often a `Sleep` thread with an open transaction in `innodb_trx`. A waiting `ALTER` also holds a granted lock, but it has a `PENDING` row too, so it is not the holder. More than one candidate can show, for example a short app read. The holder is the one whose `time` matches the start of the waits. On PostgreSQL, follow `pg_blocking_pids()` to the session that blocks the others.
2. Before you stop it, confirm that the thread is the analysis query. Compare it with the id that the header wrote down. Without that id, check the user, host and query text. An idle holder shows no query text, so use `trx_started` in `innodb_trx` (MySQL) or `xact_start` in `pg_stat_activity` (PostgreSQL). To stop an app job, an import or a migration rolls back real work.
3. Stop it:
   - MySQL: `KILL QUERY <id>;` stops the running statement and keeps the connection. It releases nothing when the statement runs inside an open transaction, or when the holder shows `Sleep` with an open transaction: the transaction keeps its locks. Then run `ROLLBACK` in the owner's session, or `KILL <id>;`. `KILL <id>;` closes the connection, rolls back its open transaction, and drops its temporary tables. A user can kill their own threads. A thread of another user needs the `CONNECTION_ADMIN` privilege, and a thread of a user with `SYSTEM_USER` also needs `SYSTEM_USER`. Without them, ask whoever manages the database.
   - PostgreSQL: `SELECT pg_cancel_backend(<pid>);` stops the running statement. A session that shows `idle in transaction` runs no statement, so the cancel does nothing there. Use `SELECT pg_terminate_backend(<pid>);`, which closes the session and rolls back its transaction. A role can signal the sessions of roles it is a member of. Other sessions need the `pg_signal_backend` role, which cannot signal a superuser's session.
4. On MySQL, a killed write rolls back first. The rollback can take as long as the work done so far, and the locks stay until it ends. `innodb_trx` shows the state `ROLLING BACK`. Do not restart MySQL to make it faster: after the restart, crash recovery does the same rollback. On PostgreSQL, a rollback is almost instant.
5. Do not restart the app servers or the queue workers, or redeploy, to end the waits. None of them releases a database lock.
6. Check that the waits are gone: no lock waits are left, and no query waits on a metadata or table lock.
7. Check the damage in the error tracker for the time window. The database server and the error tracker can show times in different time zones, for example UTC, so convert before you compare. Look for lock wait timeouts, failed requests and failed jobs. Where the session has the `sentry-researcher` subagent, use it. Retry the failed queue jobs that do not retry themselves, and tell the user which scheduled work catches up on its next run.
8. Tell the user what happened, how long it took, and which errors show the impact.

## What this skill does not cover

- Migrations and other DDL on production: the `database-specialist` subagent and the Migrations guideline, where the project has them.
- Destructive commands: the Database Safety guideline.
- The cost of queries the app itself runs: the `performance-reviewer` subagent, where the project has it.
