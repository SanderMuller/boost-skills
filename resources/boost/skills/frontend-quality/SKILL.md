---
name: frontend-quality
description: "Frontend quality checks: TypeScript type check, linting, and the JS test suite (Vitest/Jest). Activate after editing JS/TS files. Triggers: eslint, typescript, tsc, type check, lint, vitest, jest, test:js, frontend tests, frontend checks, .d.ts, type declaration, vendor API type, vendor window global."
metadata:
  boost-tags: "frontend"
  schema-required: "^1"
---

# Frontend Code Quality

Run all frontend quality checks after making changes to JavaScript or TypeScript files. The static checks (type-check, lint) and the test suite must all pass before work is complete. A change that renders UI is also eye-verified in a real browser when a harness can run — and when one genuinely can't this session, that's an explicit deferral, not a silent skip.

## When to Use This Skill

Activate this skill when:
- JS or TS files have been created or modified
- Finalizing a feature, bug fix, or refactor that touched frontend code
- The user asks to run frontend checks, ESLint, or TypeScript checks
- Before creating a PR with JS/TS changes
- Applying review feedback or rework with JS/TS changes
- A change renders UI that should be *seen running*, not just type-checked
- A hand-written type for a third-party API or a vendor-owned `window` global changed, or the code reads a member off one

## Checks (Run in Order)

### 1. Type Checking

If the project uses TypeScript, run its type-check script with the project's package manager — it is defined in `package.json` (commonly a `type-check` script; the underlying command is usually `tsc --noEmit`):

```bash
npm run type-check        # or: yarn / pnpm / bun — match the project's lockfile
```

Must show 0 errors. Fix any type issues found. Skip this check for a plain-JavaScript project with no type-checker.

### 2. Linting

Run the project's lint script — it runs whatever linter the project uses (ESLint, Biome, oxlint, …):

```bash
npm run lint        # or: yarn / pnpm / bun
```

If the project uses **ESLint**, you can scope it to the changed files for speed instead of linting everything. Run the project-local ESLint via its package manager (`npm exec` / `pnpm exec` / `yarn` / `bunx`):

```bash
eslint --cache --cache-location ".cache/eslint/" <file1> <file2> ...
```

Must show 0 errors. Fix any linting issues found. Skip this check when `package.json` defines no lint script, or the project has no `package.json` — a server-rendered project may have templates and styles but no JS linter.

### 3. Tests

Run the project's JS/TS test suite — its script is in `package.json` (commonly `test`, or a dedicated script such as `test:js`; the underlying runner is Vitest, Jest, etc.):

```bash
npm test        # or: yarn / pnpm / bun — match the project's lockfile
```

Must show 0 failures. Fix any failing tests. When the change added or altered testable logic, **add or update a test for it** before the work is done — the `test-writing` skill covers what to write and where. During development, scope the run to the changed area (for example `vitest run <path>` for Vitest, `jest <path>` for Jest). Run the full suite once at completion, after the last code edit. Skip it when a full run passed earlier in this conversation and no file it covers changed since. Name that run instead. On a failure, run only the failed tests while you fix them, then the full suite once more. Skip this whole step only when the project has no JS test setup.

### 4. Eye-verify — see UI changes run in a browser

If the change renders UI (not pure logic), type-check and lint aren't enough — runtime/visual
bugs (stale state, dead toggles, broken scroll / sticky behaviour, z-index show-through, async
races, untranslated keys) only show in a browser. Do it whenever a harness can run against the
change; if one genuinely can't this session (no running app, an external service that can't be
seeded), name the deferral in a NOT-VERIFIED list rather than reporting an unqualified green.

- **Follow the coverage contract, don't just "click around".** Derive the checklist first
  (ticket steps, edge cases, design annotations), assert one testable per check, drive full
  flows and mutations (create → round-trip → delete), and list what you couldn't verify. The
  contract, the traps that fake a green run, fault injection, and the reproducible-harness-vs-
  ad-hoc-browser decision are all in [`references/eye-verify.md`](references/eye-verify.md).
  For the URL of this checkout, see **Local dev server** below.
- **This skill ships a framework-agnostic harness** — `scripts/screenshot.mjs` (capture +
  crop-to-selector with ≥15px padding), `scripts/console.mjs` (console/page errors + a leak
  scan over text *and* screen-reader attributes + an optional `--axe` accessibility pass),
  `scripts/auth-capture.mjs` (save a login session the others reuse via `--storage-state`), and
  `scripts/lib.mjs` (helpers to write a drive-script: `createChecker` for the contract,
  `capturePageIssues`, `withFailedRoute` for fault injection). See
  [`scripts/README.md`](scripts/README.md); it needs Playwright in the project
  (`npm i -D playwright && npx playwright install chromium`) and points at the *already
  running* app. Use it, the project's own harness if it has one, or a Playwright MCP server.
- **Read the server errors too**, by rule 5 of **Local dev server**. Where the project has the
  `local-sentry-events` skill, also read the error events of this checkout after the pass.
- **Put the app into the state that reveals the change before capturing.** A feature that ships
  *off* by default — behind a flag, a new column, or per-record opt-in — renders nothing until
  enabled, so make the fixture sufficient first: run its migration, set the flag/field on a
  seeded record, rebuild the frontend bundle if JS/CSS changed. Verify behaviour, not just
  geometry; revert seeded test data after.
- **Drive the personas when the project has them.** When the project ships a persona model
  (conventionally `docs/quality/personas.md`, with persona-tagged stories beside it), search
  the stories for the changed surface and add each match's expected behaviour, edge cases,
  and feared failure to the checklist. Drive the browser as the personas they tag, logged in
  as each one, with its role, device, and locale. Drive at least the persona that uses the
  surface most, and one role that must be refused. Do not drive a story marked as not built
  (for example `GAP`) as if it shipped. Persona labels stay out of the PR and the issue.
  The persona pass in [`references/break-it.md`](references/break-it.md#the-persona-pass)
  lists the set-ups.
- When the change has an approved design, verify it **per element** and assert computed values
  rather than eyeballing the whole image — see
  [`references/design-verification.md`](references/design-verification.md).
- Here the browser pass is one step of the gate; when a change deserves a full, mandatory
  browser pass — resolving the testables from the PR/issue/spec and the persona model,
  driving every one, trying to break the change, and publishing the proof screenshots to the
  PR or issue — run that as its own flow rather than ad hoc: the `eye-verification` skill
  (`/eye-verification`), where the project ships it.

See the `javascript` guideline ("Eye-verify frontend changes" and "Verify against the design, per element") for the why.

### 5. Vendor contract types

Applies when the change touches a hand-written type for a third-party runtime contract (a vendor API, an SDK, a `window` global that a vendor script owns), or reads a member off such an object. It does not apply to a global the application sets itself: there is no vendor spec to compare it with.

The type check cannot catch this class of bug. It proves that the code agrees with the declaration, never that the declaration agrees with the vendor. Check two rules by hand:

1. **Declare only members the vendor spec guarantees.** A member no vendor provides makes every read of it type-check and return `undefined` at runtime. Keep your own lifecycle state in your own code instead of reading it back off the vendor object.
2. **Keep test doubles and stubs spec-shaped and strict.** A fake exposes only the members the real vendor exposes, and rejects what the real vendor rejects.

For each member the change reads off a vendor object, confirm it in the vendor spec, then search for every other reader of it in source, tests and test harnesses.

## Local dev server

Server on this machine: <!--boost:conv path="dev_server.current" mode="inline"-->auto<!--boost:conv:end-->.
Servers this project supports:

```boost:conv
<!--boost:conv path="dev_server.servers" mode="yaml"-->none listed — follow the project's own setup notes<!--boost:conv:end-->
```

When servers are listed (the list is YAML: inside a quoted value, `''` stands for one
single quote):

1. **Pick the entry.** Use the entry whose `name` equals the server on this machine. When that
   value is `auto`, or names no entry, run each entry's `detect` command from the project
   root, in order, and use the first that exits 0. Exit status 127 means the tool was not
   found, not that the server is absent: apply rule 6 and run the command again. When none
   exits 0, say that no listed server serves this checkout and continue with the generic
   guidance in check 4. Do not guess a URL.
2. **Get the URL by command.** When the entry has a `url` command, run it and use its output
   as the base URL of *this* checkout. When the output is not a URL (empty, or `null`), say
   so and do not continue with it. Never reuse a URL from memory or from another checkout,
   and never build a host from the folder name. Without a `url` command, confirm that a
   real page loads before you trust a result.
3. **Every page returns 5xx.** When the entry has them, run `status`, then `restart` for the
   service that is down.
4. **A second checkout.** When the entry has `second_checkout`, read it before you make a
   git worktree (when the value is a file path, read that file): a plain worktree may not be
   served, or may share a database.
5. **Server errors.** When the entry has `errors`, run it before the browser pass and keep
   the output. After each testable, run it again: an entry that is not in the earlier
   output is new. Compare whole entries, not times, because each log source writes its
   time in its own format. A new error is a finding, even when the page looked right. Quote
   only its time, level, source, and first line, and mask personal data in it.
6. Run each command from the project root, as it is written, with two exceptions: fill a placeholder in angle
   brackets (`<service>`), and use the tool's full path when the bare name is not found. Do
   not replace a command with a variant that prints more: the listed form is chosen to keep
   credentials out of the output.

A ready-made entry for a known server, and the rules for work in its second checkouts,
are in [`references/dev-servers.md`](references/dev-servers.md).

## Quick Reference

| Check | Command | Pass criteria |
|-------|---------|---------------|
| Type checking | the project's type-check script, for example `npm run type-check` or `npm run typecheck` (TypeScript projects) | 0 errors |
| Linting | `npm run lint` (the project's lint script) | 0 errors |
| Tests | `npm test` (the project's JS test script) | 0 failures |
| Eye-verify (UI changes) | Drive it in a real browser per the coverage contract (`references/eye-verify.md`) | every testable checked or listed NOT-VERIFIED; no console/page errors or untranslated keys |
| Vendor contract types (hand-written vendor `.d.ts` or `window` global changed) | Manual: compare declared members with the vendor spec; search every reader | every declared member is spec-guaranteed; no fake carries a member the real vendor lacks |

## Important

- Type-checking is project-wide — a change in one file can surface type errors in another, so a clean run matters beyond the files you edited.
- Know what your project's type-checker covers. Some setups leave certain component file formats (e.g. framework single-file components) out of the static check — those surface errors only at build or runtime.
- Type-check and lint prove the code is well-formed, not that it behaves — run the test suite too, and cover changed logic with a test (see the `test-writing` skill).
- A green test suite shows that no covered behaviour broke, not that the change works. See the `verification-before-completion` guideline, *A Green Suite Is a Partial Signal*.
- Run every applicable check before the work is considered done — all must pass.
