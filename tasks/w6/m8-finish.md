# M8 · Fix sustained flight memory growth without changing the test

Start from exact 2757a7192dc9fb8e348e4d1ec111c96c0f136a6f on feat/ops/m8-main.
Private branch feat/w6/m8-finish, only in your assigned T3 worktree.
Use only bx_b6jd96yv with the lead-provided finite lease.

## Ownership

src/flight/{play,ticks,sceneBudget,photos}*.ts, src/core/clock*.ts, src/render/vehicle*.ts, tests/m8-endurance/ and tasks/w6/m8-finish/HANDOFF.md.
Read AGENTS.md, PLAN.md, INTERFACES.md, docs/ART_DIRECTION.md and the relevant M7/M8 handoffs. Coordinate any additional path or contract with the lead first.

## Outcome

The normal production Mesa ten-minute check and the 90-second warmed control failed. Reuse the original evidence in ~/w6m8 including the allocation sample. Address concrete sources of retained memory or costly recurring allocations in the actual pilot experience. Find the dominant cause via the original retained profiles and a focused measurement, then land a real fix and run the unchanged 600-sample warmed control and relevant release regressions. The target is stable heap under unchanged thresholds. No forced GC, subtracting compilation, estimator changes, reduced workload, extra warm-up, extra heap fillers or repeats to obtain green. Keep all first failures, even if V8 behaviour makes this irreducible. If scope needs expanding, request specific paths immediately. W7 owns viewport and craft, W1 telescope, W8 HUD. This is a release fix. No standalone study or investigation branch.

## Verification and handoff

Check the exact pushed SHA in a clean detached clone on that Boat using the existing read-only ~/tgu as source. Run sfw pnpm install --frozen-lockfile, scoped lint, formatting, strict types, production build, focused tests and proportional real browser coverage. Prefix all package operations including pnpm exec with sfw. Stop and report any firewall failure. No package changes. Pi is for orchestration, status, editing and Git only. Run one server at a time in local isolation. Do not operate any GPU service or public host, access secrets or run new agents. Send the first usable source revision promptly, and keep the final source stable for combined verification. Send a short request for any necessary screenshot transfer. Keep original evidence on Boat and do not stream, transfer, or copy without a lead-approved serial slot and a quiet minute. Follow the high craft release brief, no large matrices or private experiments. Record failures, evidence, remaining risk and exact revisions. Close all your processes, stop this Boat with boat stop bx_b6jd96yv --exact, verify final completed snapshot, clean worktree and idle. Alert lead early if lease extension is necessary.
