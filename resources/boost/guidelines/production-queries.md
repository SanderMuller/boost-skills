## SQL for the Production Database

An analysis query on production is allowed, complex ones included. Before you give one to the user, or run one through a tool that reaches production, judge what it does to the running app, and give the recovery with it. A query that looks harmless can block the app for an hour.

- On MySQL, start every production script with `SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;`. Under the default REPEATABLE READ, `CREATE TABLE ... AS SELECT` and `INSERT/REPLACE ... SELECT` put a shared lock on every row they read. The app cannot write those rows until the transaction ends. Run it in a new session, before any `BEGIN`, and with `binlog_format` set to `ROW` or `MIXED`. The skill has the checks.
- Tell the user that a client timeout does not stop the statement on the server. A statement that the client gave up on keeps its locks until it ends or someone kills it. Stop it before anyone runs the query again.
- Prefer one plain `SELECT` over a temporary table or `INSERT ... SELECT`, because it writes nothing and locks no rows.
- Split a heavy query into steps that each finish in seconds and commit on their own, and say which step is the heavy one.
- Use a read replica or a copy of production when one is available.

The `production-queries` skill owns the checks before, during and after a run, and the recovery when a query blocks the app.
