#!/usr/bin/env node
// Self-test for the frontend-quality harness helpers. A fake page stands in for
// Playwright, so the test needs no browser.

import assert from 'node:assert/strict';
import process from 'node:process';
import { createChecker, withFailedRoute } from '../resources/boost/skills/frontend-quality/scripts/lib.mjs';

function fakePage({ matches }) {
    let handler = null;

    return {
        async route(_pattern, fn) {
            handler = fn;
        },
        async unroute() {
            handler = null;
        },
        async sendRequest() {
            if (matches && handler) {
                await handler({ fulfill: async () => {} });
            }
        },
    };
}

async function summarizeExitCode(checker) {
    process.exitCode = 0;
    const summary = await checker.summarize();
    const exitCode = process.exitCode;
    process.exitCode = 0;

    return { summary, exitCode };
}

const quiet = () => {};

// A fault that fired returns what the action returns.
let page = fakePage({ matches: true });
assert.equal(await withFailedRoute(page, '**/api/save', async () => {
    await page.sendRequest();

    return 'shown';
}), 'shown');

// A fault that never fired throws, so the checks inside cannot pass on the real response.
page = fakePage({ matches: false });
await assert.rejects(
    withFailedRoute(page, '**/api/save', async () => {
        await page.sendRequest();

        return true;
    }),
    /never fired/,
);

// An error from the action wins over the never-fired error.
await assert.rejects(withFailedRoute(fakePage({ matches: false }), '**/api/save', async () => {
    throw new Error('drive broke');
}), /drive broke/);

// attempt(): a throw is "could not run" (exit 2), and only the first line of the message is kept.
let lines = [];
let checker = createChecker({ log: (line) => lines.push(line) });
checker.check('page booted', true);
assert.equal(await checker.attempt('save shows error', async () => {
    throw new Error('Timeout 5000ms exceeded\n  at stack frame');
}), false);
assert.equal(checker.ok, false);
let { summary, exitCode } = await summarizeExitCode(checker);
assert.equal(exitCode, 2);
assert.equal(summary.ok, false);
assert.equal(summary.errors.length, 1);
assert.ok(lines.some((line) => line.includes('ERROR save shows error') && line.includes('Timeout 5000ms exceeded')));
assert.ok(!lines.some((line) => line.includes('at stack frame')));

// A failed check wins over a check that could not run: exit 1.
checker = createChecker({ log: quiet });
checker.check('save button usable', false);
await checker.attempt('save shows error', async () => {
    throw new Error('crash');
});
({ exitCode } = await summarizeExitCode(checker));
assert.equal(exitCode, 1);

// A run that only had errors is not an empty run.
checker = createChecker({ log: quiet });
await checker.attempt('save shows error', async () => {
    throw new Error('crash');
});
({ summary, exitCode } = await summarizeExitCode(checker));
assert.equal(summary.empty, false);
assert.equal(exitCode, 2);

// A run that recorded nothing still fails: exit 1.
({ summary, exitCode } = await summarizeExitCode(createChecker({ log: quiet })));
assert.equal(summary.empty, true);
assert.equal(exitCode, 1);

// attempt() records the returned condition as a normal check, also when destructured.
checker = createChecker({ log: quiet });
const { attempt, summarize } = checker;
assert.equal(await attempt('menu opens', async () => true), true);
assert.equal(await attempt('menu closes', async () => false), false);
process.exitCode = 0;
summary = await summarize();
assert.equal(process.exitCode, 1);
process.exitCode = 0;
assert.equal(summary.passed, 1);
assert.equal(summary.failed, 1);

// A green run exits 0.
checker = createChecker({ log: quiet });
await checker.attempt('menu opens', async () => true);
({ summary, exitCode } = await summarizeExitCode(checker));
assert.equal(exitCode, 0);
assert.equal(summary.ok, true);

process.stdout.write('eye-verify lib self-test: clean\n');
