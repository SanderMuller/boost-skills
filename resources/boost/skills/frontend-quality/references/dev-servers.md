# Local dev server entries

The `dev_server` conventions group tells skills which local server serves a checkout, and
which commands to run for it. The project lists its servers in `boost.php`; each developer
names their own server in a per-developer file. This file holds a ready-made entry for
Nexus. For another server, write an entry with the same fields.

## The two slots

| Slot | Where to set it | Meaning |
|---|---|---|
| `dev_server.servers` | `boost.php`, committed | The servers the project supports, in detection order. Fields: `name`, `detect` (required), `url`, `status`, `restart`, `errors`, `second_checkout`. |
| `dev_server.current` | A per-developer file: `~/.config/boost/conventions.json` or `boost.local.json` (boost-core 1.15+) | The `name` of the entry this machine runs. Default `auto`: the skill runs each `detect` in order. |

Put `dev_server.current` in the user file, not in `boost.local.json`: the server is a fact
about the machine, and a new git worktree does not contain `boost.local.json`.

```json
{
    "dev_server": {
        "current": "nexus"
    }
}
```

A command in an entry must print only what its field asks for. Never list a command that
prints credentials. Avoid single quotes inside a command: the skills show the list as YAML,
which doubles them.

## Nexus

Checked on Nexus 1.2.0 (macOS); the `errors` command on Nexus 1.3.0.

```php
->withConventions([
    'dev_server' => [
        'servers' => [
            [
                'name' => 'nexus',
                'detect' => 'PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus site info >/dev/null 2>&1',
                'url' => 'PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus site info --json | jq -r .url',
                'status' => 'PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus status',
                'restart' => 'PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus restart <service>',
                'errors' => 'PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus errors --limit 20 --json | jq -c ".errors[] | {time, level, source, message: .message[0:160]}"',
                'second_checkout' => 'Make a Nexus workspace, not a plain worktree: make the git worktree for the revision the task needs (for a new branch: git fetch origin; git worktree add -b <branch> <path> origin/<base>); in that folder run `nexus workspace create`, then `nexus workspace wait`, which prints the URL. When wait says "not isolated": fix the cause it names, run `nexus workspace retry <host> <name>`, then wait again. Nexus writes the .env of the workspace: do not copy another .env over it.',
            ],
        ],
    ],
])
```

Why each command has this form:

- **`PATH` prefix.** The CLI is at `~/Library/Application Support/Nexus/bin/nexus` and is on
  `PATH` only when the shell profile adds it. Without the prefix, a shell that lacks it
  exits 127, and that reads as "this server does not serve the checkout".
- **`detect`.** `nexus site info` exits 0 in a site folder and in a workspace folder, and 1
  outside both. The output is discarded on purpose.
- **`url`.** The `--json` output has a top-level `url`: the site URL in the main checkout,
  the workspace's own URL in a workspace. Plain `nexus site info` and unfiltered `--json`
  both print database passwords, so use only the `jq -r .url` form. Without `jq`, replace the
  filter with `node -p "JSON.parse(require(\"fs\").readFileSync(0)).url"`.
- **`status` and `restart`.** `nexus status` lists each service with its state and port.
  `nexus restart <service>` takes a service name from that list.
- **`errors`.** `nexus errors` shows the newest errors of the site or workspace of the
  current folder: the Laravel log, the PHP errors, and the requests with status 500 or
  higher. 20 is its maximum. The full `--json` output carries the whole message and a stack
  trace, so the `jq` filter keeps only the time, the level, the source, and the first 160
  characters of the message, one entry per line. Each source writes its time in its own
  format, so the skills compare whole entries, not times.

### A second checkout: a workspace

A Nexus workspace is a git worktree with its own database server, its own URL, and its own
`.env` keys. A plain worktree has none of these, unless the site's workspace switch is on:
then Nexus turns each new worktree into a workspace.

1. Make the git worktree for the revision the task needs. For a new branch:
   `git fetch origin`, then `git worktree add -b <branch> <path> origin/<base>`, which
   starts the branch from the remote base. For an existing branch, such as the head of a
   pull request, check that branch out in the worktree instead. `nexus workspace create
   <branch>` from the main checkout also makes the worktree, but starts the branch from the
   main checkout's current branch.
2. In the new folder, run `nexus workspace create`. When the site has its workspace switch
   on, Nexus makes the workspace by itself and this command reports that it exists.
3. Run `nexus workspace wait`. It prints the URL, or says why the workspace is not isolated.
   For "not isolated": fix the cause it names, run `nexus workspace retry <host> <name>`,
   then wait again.
4. Remove it with `nexus workspace remove <name>`, not `git worktree remove`. Nexus keeps a
   database dump by default.

### Before the first workspace: background processes

Each running workspace runs the site's background processes, unless the site's
`--workspace-processes` switch is off. On Nexus 1.2.0 the switch was on for a site that
never set it, and Nexus started the processes for a Laravel application without any site
configuration: `php artisan queue:work`, `php artisan schedule:work`,
`php artisan reverb:start`, and a Vite dev server. Each workspace has a copy of the
database, but it reaches the same outside services, so a scheduled job that calls an
outside service runs once per running workspace. Decide this first:

```bash
nexus site edit --workspace-processes off <host>
```

With the switch off, the artisan processes stop and the Vite dev server still starts.

### In a workspace

- **Main checkout or workspace.** `nexus site info --json | jq .workspace` prints `null` in
  the main checkout and an object in a workspace.
- **Every page returns 5xx.** After `nexus status`, check the workspace itself:
  `nexus workspace info --json | jq '{state, runState, problem, warnings}'`.
  `nexus workspace start` starts a stopped workspace.
- **`.env`.** Nexus writes the host, URL, port and Redis database keys of a workspace's
  `.env` itself. Do not edit those keys, and do not copy the main checkout's `.env` over
  the workspace's file. `nexus workspace env <host>` shows which keys, with
  values from the project's `.env`, so do not run it as a routine step.
- **Database clients.** `mysql` and `psql` are in
  `~/Library/Application Support/Nexus/runtimes/<engine>/<version>/bin`, and are not on
  `PATH` by default. A tool that calls `mysql`, such as a schema-dump load, needs that
  folder on `PATH`.

## `errors` without a server command: the Laravel log

Valet has no command that prints a site's errors: its nginx and PHP-FPM logs are shared by
every site, and it keeps no access log. For a Laravel app on such a server, read the app's
own log:

```php
'errors' => 'tail -n 5000 "$(ls -t storage/logs/laravel*.log | head -n 1)" | grep -E "^\[[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9:.+-]+\] [A-Za-z0-9_-]+\.(ERROR|CRITICAL|ALERT|EMERGENCY):" | sed -E "s/ \{\".*//" | tail -n 20 | cut -c1-200',
```

- **The file.** `laravel*.log` covers the `single` channel (`laravel.log`) and the daily
  files. A plain `storage/logs/*.log` can pick another channel that was written last, such
  as a deprecations log, and then finds no error at all.
- **The filter.** It keeps the 20 newest entries at level ERROR or higher, one line each,
  with the time. The `sed` step cuts the JSON context Laravel appends after the message, so
  the exception context and the stack trace do not print. The message itself can still
  hold data, for example the SQL of a query exception; `cut` only limits its length.
- **What it misses.** Errors before Laravel boots (a fatal or a syntax error), a 502, and a
  timeout reach only the server's shared logs. A custom log channel or Monolog format needs
  its own pattern.
