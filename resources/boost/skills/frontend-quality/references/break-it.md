# Break it — an adversarial browser pass, and a persona pass

> Loaded on demand by the `eye-verification` skill. The routine `frontend-quality` gate uses
> only the persona pass, not the attacks. Read [`eye-verify.md`](eye-verify.md) first: the
> coverage contract, the traps, and fault injection apply here unchanged.

The testables say what the change must do. This pass looks for what it does when a person
uses it in a way the author did not plan for. The goal is to find a defect before a user
does. A pass that finds nothing is a valid result, if it shows what it tried.

## Derive attacks from the diff, not from a list

Read the diff and write down what the change takes in, what it keeps, and what it waits
for. Each of these is a place to attack:

- **Inputs** — every field, upload, URL parameter, and value that comes from a setting.
- **State** — what the change stores (server, client store, URL, local storage) and what
  reads it again (a reload, a second tab, a list that shows the record).
- **Async calls** — every request the change sends, and every place it waits on one.
- **Conditions** — every branch, flag, role check, and count that changes what renders.

Then pick the attacks below that hit those places. A text-only change to a static page needs
no race attack. Skip a class with a reason; do not run the whole catalogue for show.

## Where the expected result comes from

Every attack needs an expected result before you drive it. Take it from, in this order:

1. the requirement — the PR, the issue, the spec, a story;
2. the persona's feared failure;
3. the product's own claims — the change's labels, help text, validation messages, and docs;
4. a comparable surface in the same product (another form, another list) — it shows what the
   product already promises;
5. the base branch — what the surface did before the change, where the change did not mean
   to alter it;
6. the world and the standards — totals add up, dates exist, units match, WCAG holds;
7. the platform convention (a link opens on click, `Escape` closes a dialog, Back returns to
   the previous page).

Never take it from the code under test. The code shows what the change does, not what it
must do. An expected result copied from the implementation turns a bug into the contract.
When no source gives an answer, the result is Unspecified, not Pass. Name the source in each
Fail and each Unspecified ("the field's help text says 50 characters; it accepts 51"), so the
reader can judge the claim.

## Attack classes

The first four use the names of the edge-case sweep in the `write-spec` skill, so a finding
maps back to a spec row. Time and locale, and environment, are added here.

### Boundary and lifecycle

- Empty, whitespace only, one character, the maximum length, and one past the maximum.
- One broken rule per probe: for each input rule, fill every other field with valid data and
  break only that rule, then assert that rule's message. A probe that breaks two rules is
  refused for the wrong reason, so a rule that is not enforced at all still looks green.
- A long unbroken string (a URL or a word with no spaces) in every place the value renders:
  a table cell, a heading, a badge, a dropdown, a toast.
- Unicode: an emoji, a combining character, right-to-left text, and text in a non-Latin
  script.
- Markup and script as plain input: `<b>x</b>`, `<img src=x onerror=alert(1)>`,
  `{{ 7*7 }}`. The page must show the text as typed. An alert, a rendered tag, or `49` is a
  Fail. Playwright dismisses dialogs by default, so an alert passes unseen: register
  `page.on('dialog')` before the input, record each dialog, and dismiss it.
- Text with leading and trailing spaces and line breaks, as pasted text often has. Enter a
  masked or validated field in two ways: `locator.fill()` (one `input` event) and
  `locator.pressSequentially()` (full key events). A mask or a check bound to key events
  misses the first.
- Defaults only: accept every default and prefilled value, leave the optional fields blank,
  skip the optional steps, and submit. A default that is shown but never saved is a Fail.
- Numbers: zero, negative, a decimal where an integer is expected, a very large value, and a
  leading zero.
- Counts: zero, one, two, and more than a page of rows. Check the empty state and the
  overflow (scroll, wrap, truncate).
- A related record that is missing, deleted, or deleted in another tab while this page is
  open.

### Interacting states

- Double-click and rapid repeat clicks on every button that sends a request. Count the
  requests and the created rows.
- Toggle a control on and off fast, then check that the final state matches the last click.
- Reload in the middle of a flow, and use the browser Back button after a submit.
- Open the same record in two tabs, change it in one, then save in the other. The result must
  be one of: the later save wins and the page says so, or the save is refused with a clear
  message. Silent loss of the first change is a Fail.
- Leave the page with unsaved changes, where the change adds or edits a form. Playwright
  dismisses dialogs by default, so a missing warning and a dismissed one look the same.
  Register `page.on('dialog')`, close with `page.close({ runBeforeUnload: true })`, and
  assert a dialog of type `beforeunload` came. Then dismiss it and check the edits are still
  there.
- Wait on a slow request: delay the response with `page.route()` and act during the wait
  (click again, navigate, close the dialog).
- Responses out of order: send two requests from one control (type in a search, change a
  filter twice, switch tabs), and delay the first more than the second. The page must show
  the result of the last action, not of the slowest response.
- Open and close the new dialog, panel, or route about 20 times, then do one action. Count
  the requests, toasts, and handlers it fires. More than one means a listener leaks.
- Follow the data: after the change stores a value, visit every place that reads it (list,
  detail, search, filter, export, generated document, email in the local inbox, another
  role's view). Then edit it and delete it, and check each place again.
- Deep links: load the URL of each new state (a tab, a filter, a step, a sort) in a fresh
  context, and reload it. Then change its parameters: a negative page, an unknown sort key,
  the id of another user's record.

### Setting and flag combinations

- Each flag, setting, or option the diff reads, on both sides.
- A combination of two settings the diff reads together.

### Time and locale

Use these when the change shows, stores, or compares a date, a time, a number, or money.

- Set the time zone and locale on the context: `browser.newContext({ timezoneId, locale })`.
  Use a time zone far from the server's and a locale with a decimal comma.
- Fix the clock before the first navigation (the clock API needs Playwright 1.45 or later):
  `page.clock.install({ time })`, then
  `page.clock.setFixedTime()` or `page.clock.fastForward('30:00')`. Probe:
  - a time near local midnight, where the UTC date is a different day;
  - the 31st of a month, then one month later;
  - the day of a daylight-saving change in the user's time zone;
  - relative labels ("2 minutes ago"), session timeouts, and polling.
- Number and money input and output in that locale: `1.234,56` must not become `1.23456`.
- On a server-rendered page, a client time zone or locale that differs from the server's
  shows hydration mismatches. Fail on the framework's hydration warning in the console.

### Permission edges

- A user who must not see or change the surface: the control is absent or refused, and the
  direct URL or request is refused too, not only hidden.
- The session expires during the flow: clear the cookies mid-flow and act. The page must ask
  for a new login, not fail silently or show a broken state.

### Environment

- A narrow viewport (`page.setViewportSize({ width: 320, height: 640 })`) and a wide one.
- Large text: set a 200 % root font size
  (`page.addStyleTag({ content: 'html { font-size: 200% }' })`), and check for clipped or
  overlapping text.
- Keyboard only: reach and use every new control with `Tab`, `Shift+Tab`, `Enter`, `Space`,
  and `Escape`. Check the focus is visible and returns to a sensible place after a dialog
  closes.
- A modal makes the page behind it inert. With the dialog open: focus starts inside it, `Tab`
  stays inside it, the accessibility snapshot (`page.locator('body').ariaSnapshot()`) lists
  no background controls, and a trial click on background content (`click({ trial: true })`)
  fails. After `Escape`, focus returns to the control that opened it.
- Touch: drive a phone user with a context that has `hasTouch: true` and `isMobile: true`,
  and use `tap()`. A control or a piece of text that only shows on hover (row actions, a
  tooltip, a hover menu) and cannot be reached by tap is a Fail.
- Display preferences: `page.emulateMedia()` with `colorScheme: 'dark'`,
  `reducedMotion: 'reduce'`, `forcedColors: 'active'`, and `contrast: 'more'`, one check per
  new state. Look for content that waits on an animation that never runs, focus rings and
  borders that vanish, and colours that are hard-coded. Where the change styles a state for a
  preference, read the same computed style under both values: identical values mean the
  stylesheet ignores the preference.
- Offline (`context.setOffline(true)`) and a failed request (`withFailedRoute` in
  `lib.mjs`): the page shows a visible error and a way forward, then recovers. Vary the
  failure with its `status` and `body` options:
  - `422` with field errors: the message shows next to the field and the typed input stays;
  - `401`, `403`, and `409` in the middle of a flow;
  - a `200` with an empty or malformed body;
  - a dropped connection: `route.abort('connectionreset')` in a `page.route()` handler.
- Accessibility: `scripts/console.mjs --axe` on each new or changed state.
- Layout shift: when the change adds content that loads late (a banner, an image, a list
  that fills after a request), read the layout shift sum after the page settles, at a fixed
  viewport, and compare it with the base branch at the same viewport. A new shift is a
  finding. Call the value "layout shift sum", not CLS: it adds every shift, and CLS counts
  only the worst burst. The same shift scores higher on a narrow viewport, so a number from
  another viewport says nothing.

  ```js
  // Chromium only. Read after waiting on the settled state, never after a fixed sleep.
  // A real click marks the shifts in the next 500 ms as input-caused, so they do not count;
  // a synthetic click does not, so it counts shifts the user caused.
  const readLayoutShift = (page) => page.evaluate(() => new Promise((resolve) => {
      if (!PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) {
          resolve({ supported: false, value: null, shifts: [] });
          return;
      }
      const observer = new PerformanceObserver(() => {});
      observer.observe({ type: 'layout-shift', buffered: true });
      const first = observer.takeRecords();
      requestAnimationFrame(() => requestAnimationFrame(() => {
          const entries = [...first, ...observer.takeRecords()].filter((entry) => !entry.hadRecentInput);
          observer.disconnect();
          resolve({
              supported: true,
              value: entries.reduce((sum, entry) => sum + entry.value, 0),
              shifts: entries.map((entry) => Math.round(entry.startTime)),
          });
      }));
  }));
  ```

  When `supported` is `false` (Firefox, WebKit), record the check as NOT VERIFIED, not as 0.

The harness ships no flags for viewport, text size, display preferences, clock, locale,
slow or out-of-order requests, or offline. Use the plain
Playwright calls above in a drive script, with `createChecker()` and `capturePageIssues()`
from `lib.mjs`.

## The persona pass

Where the project ships a persona model (conventionally `docs/quality/personas.md`), each
persona row names a feared failure. A feared failure is an assertion, so drive it as a
testable.

1. **Pick the personas.** Take them from the tags of the matching stories and the spec's
   `**Personas:**` line. Otherwise read the model and keep only the personas whose feared
   failure this change could cause. Do not drive the whole grid. Do not drive a story the
   model marks as not built (for example `GAP`) as if it shipped. Where the project ships
   the `eye-verification` skill, its Step 2b adds the rules for model drift and label
   mapping.
2. **Become the persona.** Set up what makes that persona different, then drive the change
   as them. Examples of the set-up:
   - a role with fewer rights → log in as that role (save its session with
     `scripts/auth-capture.mjs`);
   - a keyboard or screen-reader user → drive with the keyboard only, and read the
     accessible names;
   - a user on a phone → a narrow viewport and touch-sized targets;
   - a user in another language → switch the locale and look for long or untranslated text;
   - a user who tries to get round a rule → call the request directly, change the URL, or
     edit the form value in the DOM before submit.
3. **Assert the feared failure did not happen.** Write the check as what the persona does and
   sees, with an expected value.

When the project ships no persona model, skip this pass and say so. Do not invent personas.

## Record every attack

Each attack is one `check()` with an expected value, or one `skip()` with a reason. Give it
one of these results:

- **Pass** — the change handled it as expected.
- **Fail** — the change broke, and the diff caused it. Give steps, expected, and actual.
- **Pre-existing** — it breaks the same way on the base branch. This is a follow-up, not a
  Fail of this change. Check it on the base branch before you use this result; when you did
  not check, mark it `NEEDS-CONFIRMATION`.
- **Unspecified** — the change does something, but no requirement says what it must do (for
  example, the maximum length). This is a question for the author, not a Fail.
- **Not applicable** — the class does not reach anything the diff changed. Give the reason.
- **Could not run** — the drive threw before the check (a timeout, a crash, a fault that
  never fired). This is a gap of the pass, not a result about the change. `attempt()` in
  `lib.mjs` records it.

**How to check the base branch.** The working tree usually holds uncommitted work, so never
stash it, switch its branch, or reset it. Use a second checkout of the base branch, served
on its own URL: see rule 4 of **Local dev server** in the `eye-verification` skill. When no
second checkout can be served, mark the base-branch claim `NEEDS-CONFIRMATION`.

Harden a break before you call it a Fail:

- **Reproduce it again** from a fresh page load, a few times. A break you saw once can be a
  flaky wait in the drive script. Report how often it reproduced ("3 of 5 runs").
- **Check who can reach it.** Name the role and the steps. A break that only an admin can
  reach through a hidden URL is real, but less severe than one on the main path.
- **Check that it is not by design.** Read the spec, the story, and the docs for the surface.
  A documented choice is not a Fail, so leave it out.
- **Check the tests.** Search the test suite for a test that covers the case. When a test
  claims to cover it and the browser shows the break, say so: the test is wrong too.

A surface you could not attack is a gap, not a defect. List it as NOT VERIFIED.

A defect you find outside the diff's attack surface is not dropped. Report it under
follow-ups, after you check it on the base branch.

A Fail says what you saw. The cause is a separate claim: trace it to the code before you
write it, or mark it `NEEDS-CONFIRMATION`.

## Limits

- Use only local data, and only data this run created or recorded before it changed it.
  Restore it after. No destructive database commands, and never a shared or production
  environment.
- Do not fix what you find. Report it.
- Stop the pass when every class has a result from the list above. More attacks
  in a class that already passed add little.
