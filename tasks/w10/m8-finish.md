# M8 · Reliable cold-start delivery verification for every supported browser

Start from exact 3e80dd55db9d65277f756a61a1cdd1b7469bd429 on feat/ops/m8-finish.
Private branch feat/w10/m8-finish. Use only your own assigned T3 worktree
and bx_myeykjbm. Current lease through 21:48:43 UTC on December 16.

## Ownership and outcome

Own tools/perf/release/browser.ts, focused delivery helper tests in
tests/m8-release, and tasks/w10/m8-finish/HANDOFF.md. Agree on extra paths
first. Read AGENTS.md, PLAN.md, INTERFACES.md, docs/ART_DIRECTION.md,
the first W10 handoff and the worker and browser guarantees.

The lead saw two failures on 34f7b23e, identical application startup to
this revision. Firefox 162 crashed in worker.evaluate after reaching
the cockpit. The next run passed Firefox but WebKit froze the document
and worker timing list before the response for lights-8192.bin was
observable on both sides. Its server ledger ended with a 200, while the
timings included day-8192 but omitted lights-8192. The other browsers
worked. Required release CI needs reliable collection through the full
production route. Resolve the race. Check all actual responses, including
late maps, against fresh worker and page timing evidence before freezing.
Retain cold wire, adoption, timing, interruption, first failure and
gameplay assertions unchanged. Bound all waits. No sleeps as proof,
no truncation, retries that discard failed runs, simulated observations,
reduced workload, or exceptions for a browser crash. Avoid broad suites
beyond one full five-browser run and focused regressions. Notify the
lead if you find a product crash or cannot exercise the new browsers.

## Verification and handoff

Check the exact pushed SHA in a clean detached clone on that Boat using the existing read-only ~/tgu as source. Run sfw pnpm install --frozen-lockfile, scoped lint, formatting, strict types, production build, focused tests and proportional real browser coverage. Prefix all package operations including pnpm exec with sfw. Stop and report any firewall failure. No package changes. Pi is for orchestration, status, editing and Git only. Run one server at a time in local isolation. Do not operate any GPU service or public host, access secrets or run new agents. Send the first usable source revision promptly, and keep the final source stable for combined verification. Send a short request for any necessary screenshot transfer. Keep original evidence on Boat and do not stream, transfer, or copy without a lead-approved serial slot and a quiet minute. Follow the high craft release brief, no large matrices or private experiments. Record failures, evidence, remaining risk and exact revisions. Close all your processes, stop this Boat with boat stop bx_myeykjbm --exact, verify final completed snapshot, clean worktree and idle. Alert lead early if lease extension is necessary.
