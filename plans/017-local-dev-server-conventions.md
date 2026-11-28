# Plan 017: Conventions for the local dev server

<!-- spec:planned-at 37c7acbee71556d8c594c8c2568a98622f861d2a 2026-11-28 -->

## Overview

Skills that drive a browser or make a second checkout need facts about the
local dev server: which URL serves this checkout, what to do when every page
returns 5xx, and how to get an isolated second checkout. Today the shipped text
is generic ("the app may be served on a different host/port"), so projects
write server-specific pairs into their own docs by hand. This plan adds a
`dev_server` conventions group: a committed list of the servers a project
supports, each with its commands, plus a machine-local value that names the
server on this machine. The skills then render the project's own commands.

## Non-Goals

- **Out of scope:** command sets for servers other than Nexus. Each one needs
  verification on a machine that runs that server. A project that uses another
  server writes its own entry.
- **Out of scope:** a raised `boost-core` floor. The floor stays `^1.6` (see
  `## Assumptions`).
- **Out of scope:** starting, stopping or installing a dev server. The skills
  still point at an already-running app
  (`resources/boost/skills/frontend-quality/references/eye-verify.md:142-143`).
- **Out of scope:** rewriting a consumer project's own docs. A sample
  conventions block for a consumer goes into `internal/` (gitignored).
- **Anti-goal:** a project that sets nothing gets different behaviour than
  today. Its skills gain one short section whose rules apply only "when servers
  are listed"; with nothing listed, the agent does what it does today.
- **Anti-goal:** a stored URL or port. In a second checkout they differ per
  checkout, so a stored value points the browser at the wrong tree. The skills
  get them by command at run time.
- **Anti-goal:** a skill runs a command that prints credentials into the
  transcript.

## Assumptions

<!-- Audit ledger. "User" = confirmed by the user. "Assistant's call" = chosen by the assistant; overrule by editing this list. -->

- **Slot names (user):** `dev_server.current` and `dev_server.servers`.
- **Nexus only (user):** the one shipped command set is for Nexus. The
  commands in §3 were run on Nexus 1.2.0 on 2026-11-28.
- **Slot stays generic (assistant's call):** the list can hold any server,
  because this package is public and projects use different servers.
- **No floor change (assistant's call):** `"local": true` is a `boost-core`
  1.15 keyword. An older engine does not know it, and a JSON Schema validator
  skips a keyword it does not know, so `dev_server.current` is then a normal
  project slot and the per-developer files do not exist. Nothing breaks; only
  the per-machine override needs `boost-core` 1.15. `UPGRADING.md` says so.
  Phase `schema` proves it on `boost-core` 1.14.0 (the version the gitignored
  lock holds today) before the implementer updates the local engine to 1.15
  for the remaining tests.
- **Schema version (assistant's call):** no `schema-version` or `$id` change.
  A new optional group is additive within major 1.
- **Product name in a shipped asset (assistant's call):** Nexus is a public
  product, and `~/Library/Application Support/Nexus/bin/nexus` is its public
  install path. Both are tool names in the sense of `AGENTS.md`, not a leak.
- **`current` default (assistant's call):** `"auto"`. It means: run each
  listed server's `detect` command in list order and use the first that exits
  0. A schema default is required: `boost validate` (1.15) warns about a
  `"local": true` slot without one.
- **`current` is a name, never a command (assistant's call):** a
  per-developer file can only select an entry of the committed list. Every
  command comes from the committed `boost.php`, which has the same trust as the
  project's scripts.
- **A `current` value that names no entry (assistant's call):** the skill
  says so and falls back to detection.
- **No match at all (assistant's call):** the skill reports that no listed
  server serves this checkout and continues with today's generic guidance. It
  does not guess a URL.
- **Entry fields (assistant's call):** `name` and `detect` are required;
  `url`, `status`, `restart`, `second_checkout` and `notes_doc` are optional.
  All are strings. `second_checkout` is prose or a doc path, not a command to
  run blind.
- **Tokens only in `SKILL.md` bodies (assistant's call, verified):** no asset
  file and no guideline in this package holds a `boost:conv` token today
  (`grep -rln "boost:conv" resources/boost` lists only `SKILL.md` files), and
  `boost-core` copies skill assets verbatim. Asset files and the JavaScript
  guideline get a plain pointer to the skill section.
- **No `dev_server.current` token in a guideline (assistant's call):**
  guidelines render into the tracked `AGENTS.md`, which uses project values
  only, so the token would show `auto` on every machine. A new catalog
  invariant enforces it.
- **Consuming skills (assistant's call):** `eye-verification` and
  `frontend-quality` get the full section. `resolve-conflicts` and
  `implement-spec` get one sentence each about the second checkout. `write-spec`
  mentions "worktree" only for its dirty-tree stamp and is not changed.
- **Release (assistant's call):** minor, not breaking.

---

## 1. Current State

- `resources/boost/conventions-schema.json` has 12 groups and no slot for the
  local server. The root is `additionalProperties: false`, so a new group must
  be declared there.
- Generic text about the served host:
  - `resources/boost/skills/eye-verification/SKILL.md:102-105`
  - `resources/boost/skills/frontend-quality/references/eye-verify.md:142-147`
  - `resources/boost/skills/frontend-quality/scripts/README.md:46-49`
  - `resources/boost/guidelines/javascript.md:50-53`
- Second-checkout text:
  - `resources/boost/skills/resolve-conflicts/SKILL.md:45-51` (`git worktree add`
    for a pull request whose head is not checked out)
  - `resources/boost/skills/implement-spec/SKILL.md:69` (phase agents in
    worktree isolation)
- Token metadata: `eye-verification` already carries `metadata.schema-required`.
  `frontend-quality`, `resolve-conflicts` and `implement-spec` hold no token
  and no `schema-required` today. Invariant G in `.github/validate-catalog.php`
  requires the field exactly when the body uses a token.
- CI: `.github/workflows/validate-skills.yml` runs `validate-skills.php`,
  `validate-catalog.php`, two Node tests and the gitattributes check. There is
  no PHP test suite.

## 2. Schema

Add as a new top-level group (position is cosmetic; after `mcp` is fine):

```json
"dev_server": {
  "type": "object",
  "additionalProperties": false,
  "description": "Local development server facts for skills that drive a browser or make a second checkout (eye-verification, frontend-quality, resolve-conflicts, implement-spec). ABSENT ⇒ the skills keep their generic text (no behavior change).",
  "properties": {
    "current": {
      "type": "string",
      "local": true,
      "default": "auto",
      "description": "The `name` of the dev_server.servers entry that this machine runs. Machine-local: set it in the per-developer conventions file (boost-core 1.15+), not in boost.php. 'auto' ⇒ the skill runs each entry's `detect` command in list order and uses the first that exits 0. A value is only ever a name; it never holds a command."
    },
    "servers": {
      "type": "array",
      "render": "yaml",
      "description": "The local dev servers this project supports, in detection order. Commands run from the project root. A command MUST NOT print credentials: pick a form that prints only what the field asks for.",
      "items": {
        "type": "object",
        "required": ["name", "detect"],
        "additionalProperties": false,
        "properties": {
          "name": { "type": "string", "description": "Label, for example 'nexus'. dev_server.current refers to it." },
          "detect": { "type": "string", "description": "Shell command that exits 0 when this server serves the current checkout." },
          "url": { "type": "string", "description": "Shell command that prints the base URL of the current checkout and nothing else." },
          "status": { "type": "string", "description": "Shell command that shows whether the server's services run. First step when every page returns 5xx." },
          "restart": { "type": "string", "description": "Shell command, or a command template, that restarts the failing service." },
          "second_checkout": { "type": "string", "description": "How to get an isolated second checkout that this server serves: prose, or the path of a project doc. Read before making a git worktree." },
          "notes_doc": { "type": "string", "description": "Optional path to a project-owned doc with more server notes." }
        }
      }
    }
  }
}
```

## 3. Skill text

### 3.1 The section (in `eye-verification/SKILL.md` and `frontend-quality/SKILL.md`)

One section, same wording in both skills, heading `## Local dev server`:

````markdown
Server on this machine: <!--boost:conv path="dev_server.current" mode="inline"-->auto<!--boost:conv:end-->.
Servers this project supports:

```boost:conv
<!--boost:conv path="dev_server.servers" mode="yaml"-->none listed — follow the project's own setup notes<!--boost:conv:end-->
```

When servers are listed:

1. **Pick the entry.** Use the entry whose `name` equals the server on this
   machine. When that value is `auto`, or names no entry, run each entry's
   `detect` command from the project root, in order, and use the first that
   exits 0. Exit status 127 means the tool was not found, not that the server
   is absent: apply rule 5 and run the command again. When none exits 0, say that no listed server serves this checkout
   and continue with the generic guidance. Do not guess a URL.
2. **Get the URL by command.** Run the entry's `url` command and use its
   output as the base URL of *this* checkout. Never reuse a URL from memory or
   from another checkout, and never build a host from the folder name.
3. **Every page returns 5xx.** Run `status`, then `restart` for the service
   that is down.
4. **A second checkout.** Read `second_checkout` before you make a git
   worktree. A plain worktree may not be served, or may share a database.
5. Run each command as it is written, with two exceptions: fill a placeholder
   in angle brackets (`<service>`), and use the tool's full path when the bare
   name is not found. Do not replace a command with a variant that prints
   more: the listed form is chosen to keep credentials out of the output.
````

The paired visible default keeps the text readable under `laravel/boost` and at
user scope, where no slot resolves.

Placement:

- `eye-verification/SKILL.md`: a new `## Local dev server` section directly
  before `## Step 3 — Set up the harness` (`:96`); the bullet at `:102-105`
  gains "see **Local dev server** above". The link to the Nexus file is
  `../frontend-quality/references/dev-servers.md`.
- `frontend-quality/SKILL.md`: a new `## Local dev server` section between the
  end of `### 5. Vendor contract types` and `## Quick Reference` (`:110`), so
  it does not split the numbered checks. The eye-verify step at `:73` gains
  "see **Local dev server** below". The link is `references/dev-servers.md`.
  Add `metadata.schema-required: "^1"`.
- Apart from those two relative links and "above"/"below", the section text is
  identical in both skills.

### 3.2 One sentence each

Both skills are untagged, so they cannot rely on the frontend-tagged section
of §3.1. Each sentence carries its own pick rule.

- `resolve-conflicts/SKILL.md`: a new paragraph directly BEFORE the
  `git worktree add` code block (`:47-49`), so an agent reads it before it runs
  the command (moved from "after the block" on review): "When the project lists local dev servers, first find the entry
  whose `detect` command exits 0 in this checkout, and read its
  `second_checkout` before you make the worktree: a plain worktree may not be
  served, or may share a database." followed by the fenced
  `dev_server.servers` token with the default "none listed — a plain git
  worktree is enough". The skill has no `metadata` block today
  (`:1-5`): add one with `schema-required: "^1"`.
- `implement-spec/SKILL.md:69`, appended to the worktree-isolation bullet:
  "When the project's conventions list local dev servers
  (`dev_server.servers`), make each agent's checkout the way the
  `second_checkout` of the server that serves this checkout says; a plain
  worktree may not be served." No token here: the bullet names the slot, and
  the list renders in the other three skills. No `schema-required` change.

### 3.3 Pointers without tokens

- `frontend-quality/references/eye-verify.md:145-147`,
  `frontend-quality/scripts/README.md:47-49`: append "The `frontend-quality`
  skill's **Local dev server** section lists the project's servers and the
  command that prints this checkout's URL."
- `guidelines/javascript.md:50-53`: append the same pointer. No token.

### 3.4 The Nexus command set

New asset `resources/boost/skills/frontend-quality/references/dev-servers.md`.
It holds a `withConventions` block that a project copies into `boost.php`, and
the facts behind it. Verified on Nexus 1.2.0:

| Field | Command | Verified |
|---|---|---|
| `detect` | `PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus site info >/dev/null 2>&1` (the same `PATH` prefix on every command below) | exits 0 in a site folder and in a workspace folder, 1 outside both |
| `url` | `nexus site info --json \| jq -r .url` | `--json` output has a top-level `url` string; in a site folder it is the site URL, in a workspace folder it is the workspace's own URL |
| `status` | `nexus status` | lists each service with its state and port |
| `restart` | `nexus restart <service>` | per `nexus --help`: "Stops a service and starts it again" |
| `second_checkout` | prose: make the git worktree, run `nexus workspace create` in it, then `nexus workspace wait`, which prints the URL or says why the workspace is not isolated | per `nexus workspace --help`; not run in this session |

Peer review of this spec (run on Nexus 1.2.0) added the points below; each was
then checked against the CLI help or a run, and the file carries them:

- **Self-contained commands.** A shell that does not have `nexus` on `PATH`
  gives exit 127, which rule 1 would read as "not this server". Each shipped
  command therefore sets `PATH` itself (verified: bare `nexus` exits 127 in a
  minimal shell, the prefixed form exits 0).
- **Credentials.** Plain `nexus site info` and unfiltered `--json` both print
  database passwords. Only the `jq -r .url` form is allowed.
  `nexus workspace info --json` has no password field (keys checked).
- **Second checkout.** `git fetch origin`, then
  `git worktree add -b <branch> <path> origin/<base>`, then
  `nexus workspace create` in that folder (harmless when the workspace exists
  already), then `nexus workspace wait`. When `wait` says "not isolated": fix
  the cause, run `nexus workspace retry <host> <name>`, wait again. Remove with
  `nexus workspace remove <name>`. `nexus workspace create <branch>` from the
  main checkout starts the branch from the main checkout's current branch
  (per its help), which can be behind.
- **Background processes.** Per the `--workspace-processes` help, each running
  workspace runs the site's background processes. On a Laravel site these were
  seen to include the queue worker and the scheduler, so the schedule runs
  once per running workspace, on a copy of the database but against the same
  outside services. Decide `nexus site edit --workspace-processes off <host>`
  before the first workspace.
- **5xx in a workspace.** After `nexus status`, check
  `nexus workspace info --json | jq '{state, runState, problem, warnings}'`;
  `nexus workspace start` starts a stopped workspace.
- **`.env` in a workspace.** Nexus writes host, URL, port and Redis database
  keys itself (`nexus workspace env <host>` lists them). Do not edit those keys.
- **Database clients.** `mysql` and `psql` are in
  `~/Library/Application Support/Nexus/runtimes/<engine>/<version>/bin`, not on
  `PATH` by default.

Not shipped: memory figures and anything seen in one project only.

The file states three more facts:

- Plain `nexus site info` prints database passwords. Use only the `--json`
  form with the `.url` filter, or the `detect` form that discards output.
- The CLI is at `~/Library/Application Support/Nexus/bin/nexus` and is on
  `PATH` only when the shell profile adds it. The copyable block uses the bare
  name; the file tells the reader to use the full path when `nexus` is not
  found.
- `jq` must be installed for the `url` command. The file gives a `node -p`
  variant for a machine without it.

## 4. Catalog invariant

`.github/validate-catalog.php` gets invariant K: no file under
`resources/boost/guidelines/` holds a `boost:conv` token whose slot (or an
ancestor in the schema) carries `"local": true`. The check reads the schema, so
it also covers later local slots.

## Edge Cases

| Scenario | Handling |
|----------|----------|
| Project sets nothing | Tokens render the visible defaults (`auto`, "none listed …"); the numbered rules apply only "when servers are listed". Phase `skills` test: sync with no `dev_server` values and read the emitted section. |
| `dev_server.servers` set, `current` unset | `auto`: detect in list order. Phase `skills` test. |
| `current` set in a per-developer file (boost-core 1.15+) | The emitted skill shows that name; `AGENTS.md` is unchanged. Phase `skills` test. |
| `current` set, engine below 1.15 | Works only when set in `boost.php`; then it is a project value. Documented in `UPGRADING.md`, phase `docs`. |
| `current` names no listed entry | Skill text: say so, then detect. Rule 1 of §3.1. |
| No `detect` exits 0 | Skill text: report it, use the generic guidance, do not guess a URL. Rule 1. |
| Entry without `url` | Rule 2 applies only when the entry has a `url` command; otherwise the generic "confirm a real page loads" guidance stays. Add that clause to rule 2. |
| A token for `dev_server.current` in a guideline | Invariant K fails CI. Phase `schema` test: a temporary guideline with the token makes `validate-catalog.php` exit non-zero. |
| Skill used under `laravel/boost` or at user scope | Paired visible defaults read as plain prose. Covered by the default-render test. |
| `servers` entry with an unknown key | Schema `additionalProperties: false` → `boost validate` error. Phase `schema` test. |
| Command prints credentials | Schema description and rule 5 forbid it; the Nexus set uses the `--json` + filter form. Not testable from this repository: see `## STOP Conditions`. |

## Implementation

### Phase 1: Schema and invariant (Priority: HIGH)

**ID:** schema · **Depends:** none

- [x] Add the `dev_server` group from §2 to `resources/boost/conventions-schema.json` — the slot vocabulary.
- [x] Add invariant K from §4 to `.github/validate-catalog.php`, and list it in the file's header comment and in its list of checks near the end of the file — keeps a machine-local token out of tracked guidance.
- [x] Tests — `php .github/validate-skills.php` and `php .github/validate-catalog.php` pass. Invariant K: add a `dev_server.current` token to an EXISTING guideline (`guidelines/javascript.md`, so no other invariant fires), confirm `validate-catalog.php` exits non-zero with the K message, then revert the edit. On `boost-core` 1.14.0, in a scratch project (a temp folder with a `boost.php` that allowlists this package by path, tag `frontend`): `boost validate` accepts a valid `dev_server` block, rejects an entry with an unknown key and an entry without `detect`, and gives no diagnostic about the `"local"` keyword (STOP 1).

### Phase 2: Skill text (Priority: HIGH)

**ID:** skills · **Depends:** schema

- [x] Add the `## Local dev server` section (§3.1, with the "entry without `url`" clause from `## Edge Cases`) to `eye-verification/SKILL.md` and `frontend-quality/SKILL.md`; add `metadata.schema-required: "^1"` to `frontend-quality`.
- [x] Add the sentence and the fenced token to `resolve-conflicts/SKILL.md` and `metadata.schema-required: "^1"`; add the sentence to `implement-spec/SKILL.md:69` (§3.2).
- [x] Add the token-free pointers to `references/eye-verify.md`, `scripts/README.md` and `guidelines/javascript.md` (§3.3).
- [x] Tests — both validate scripts pass (invariants F and G cover the new tokens and metadata). All sync tests run in the scratch project of phase `schema`, because this repository's own `.config/boost.php` has no `frontend` tag: (a) with no `dev_server` values, the emitted `frontend-quality` and `eye-verification` skills show the section with the visible defaults; (b) with a two-entry `dev_server.servers`, the emitted skills show the YAML list, and each command, including `>/dev/null 2>&1` and `| jq -r .url`, can be copied out of the YAML unchanged; (c) after `composer update sandermuller/boost-core` to 1.15 (the lock is gitignored), a `boost.local.json` that sets `dev_server.current` shows that name in the emitted skill and not in the emitted `AGENTS.md`.

### Phase 3: Nexus command set and docs (Priority: MEDIUM)

**ID:** docs · **Depends:** skills

- [x] Add `resources/boost/skills/frontend-quality/references/dev-servers.md` (§3.4) and link it from the new skill section — the copyable Nexus entry.
- [x] `UPGRADING.md`: a "no floor change" entry — the new group, that `dev_server.current` is per-machine only on `boost-core` 1.15+, and the pointer to `dev-servers.md`.
- [x] `README.md`: one line where it describes conventions slots, when a matching place exists; otherwise no change.
- [x] `internal/dev-server-conventions-sample.md` (gitignored): a sample `withConventions` block for a consumer project that replaces hand-written server pairs — not shipped.
- [x] Tests — both validate scripts and `composer qa-check` pass; every command in `dev-servers.md` is the verified form from §3.4.

---

## STOP Conditions

Stop and report — do not improvise — if any of these proves false during implementation:

1. **`boost-core` below 1.15 ignores `"local": true` in a schema.** If an
   engine in the supported `^1.6` range rejects the keyword, the floor question
   reopens: stop and ask.
2. **A fenced `boost:conv` token with `mode="yaml"` renders a list of maps,
   and a shell command survives the YAML dump copy-safe.**
   `codex-review/SKILL.md:46-48` does the first for `branches.patterns`. If
   `dev_server.servers` does not render the same way, or a command with `>`,
   `|` or quotes comes out changed, stop.
3. **`boost-core` copies skill assets verbatim.** If a token in an asset file
   would resolve, §3.3 can use tokens; do not add them without asking.

---

## Open Questions

None.

---

<!-- ## Resolved Questions
1. **{Original question?}** **Decision:** {What was decided.} **Rationale:** {Why.}
-->

## Findings

<!-- Notes added during implementation. Do not remove this section. -->

1. **STOP 1 holds on `boost-core` 1.14.0.** A scratch sync with a valid
   `dev_server` block gave no diagnostic; an unknown key and a missing `detect`
   each gave a schema error. Engines 1.6 to 1.13 were not run.
2. **STOP 2 holds.** The YAML render shows each command as a quoted value with
   its content unchanged, including `>/dev/null 2>&1`, `| jq -r .url` and
   `"$HOME/..."`. YAML doubles a single quote inside a value, so the skill
   section says so and `dev-servers.md` tells authors to avoid single quotes.
3. **Per-developer value on `boost-core` 1.15.0.** With
   `{"dev_server": {"current": "nexus"}}` in `boost.local.json`, both skills
   show "Server on this machine: nexus." and `AGENTS.md` is byte-identical to
   the run without the file. A wrong type gives a warning and renders `auto`.
4. **Invariant K red check.** A `dev_server.current` token appended to
   `guidelines/javascript.md` made `validate-catalog.php` fail with exactly the
   K message; the edit was reverted.
5. **Tests ran in a scratch project** driven by a small PHP runner
   (`SyncEngine` with this checkout as the one installed package, tag
   `frontend`), because this repository's own config has no `frontend` tag.
   "`boost validate` accepts/rejects" was checked through the sync
   diagnostics, which come from the same schema validation.
6. **Peer review of the spec** found one design defect: a shell without
   `nexus` on `PATH` exits 127, which rule 1 read as "not this server". Fixed
   twice: the shipped Nexus commands set `PATH` themselves, and rule 1 now
   says that exit 127 means "tool not found". The other peer points are in
   §3.4; each was checked against the CLI help or a run before it shipped.
   `nexus workspace env` needs a `<host>` argument (found by running it).
7. **README unchanged.** It has no place that lists single slots; its table
   points to the conventions docs.
8. **Local engine.** `composer update sandermuller/boost-core` moved the
   gitignored lock to 1.15.0 for the tests. `composer.json` is unchanged.
9. **Review fixes (peer and independent review of the implementation).**
   Rule 2 rejects output that is not a URL (outside a site, the Nexus `url`
   pipe prints nothing and exits 0). Rules 3 and 4 apply only when the entry
   has the field. The `resolve-conflicts` paragraph moved above the command.
   `implement-spec` says where the list is shown. Invariant K also fails for a
   token on a group that contains a machine-local slot. `dev-servers.md` says
   that the background processes run unless the site turned the switch off,
   names them, puts the `retry` step into the `second_checkout` string, and
   no longer suggests `nexus workspace env` as a routine step.
10. **Schema wording.** Two descriptions differ slightly from §2 (`current`:
    "a per-developer conventions file"; `restart`: "with a placeholder in
    angle brackets"). The schema file is the shipped truth.
11. **Codex review (after the push).** Two findings, both fixed in a follow-up
    commit. `resolve-conflicts` still told the agent to copy `.env` into the
    second checkout, which overwrites the values a server wrote there; it now
    skips a file the server made. The shipped `second_checkout` text always
    started a new branch from `origin/<base>`, which is wrong for a pull
    request's existing head; it now says "for the revision the task needs",
    and `resolve-conflicts` keeps its own revision.
12. **Audits after the push (simplification, comments).** `notes_doc` is
    removed from the schema: no rule read it, and removal is free before the
    release. Invariant K also walks list `items`. Rule 4 says to read the file
    when `second_checkout` is a path; rule 5 names the project root as the
    working directory.
