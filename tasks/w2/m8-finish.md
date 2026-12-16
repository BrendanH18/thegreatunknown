# M8 · Reduce large temporary allocations on actual black hole entry

Start from exact 2757a7192dc9fb8e348e4d1ec111c96c0f136a6f on feat/ops/m8-main.
Private branch feat/w2/m8-finish, only in your assigned T3 worktree.
Use only bx_xssgn86s with the lead-provided finite lease.

## Ownership

src/planet/{lensSky,lens}.ts, src/render/telescope.ts, tests/m8-optics/ and tasks/w2/m8-finish/HANDOFF.md.
Read AGENTS.md, PLAN.md, INTERFACES.md, docs/ART_DIRECTION.md and the relevant M7/M8 handoffs. Coordinate any additional path or contract with the lead first.

## Outcome

The ordinary repeated Observatory control failed both memory limits. W6 attributed ~47.4 MB of allocations to lensSky and ~22 MB to atlas plus ~14 MB to transfer conversion. Reduce allocations and GC pressure in the real telescope path without altering any light, direction, accumulation order, cancellation, caps, output or quality. Consider bounded reusable scratch private to each invocation, handling the full polar footprint, typed fills and avoiding Float32Array.from/Uint16Array.from intermediate allocation. Preserve storage telemetry, seed order, abort responsiveness and release lifetimes. No global GPU cache. W1 owns the loader, UI and timeouts. W6 owns coast allocations and final ten-minute control. Validate deterministic outputs and both APIs through normal flight on this pushed release, aiming for a real reduction in repeated visit churn. Send W6 and lead the first testable pin. No separate benchmark project, no changes to thresholds. The baseline desktop and phone plate captures are in artifacts/ops/m8-stage1 in the primary checkout. Inspect actual images using the in-session viewer only.

## Verification and handoff

Check the exact pushed SHA in a clean detached clone on that Boat using the existing read-only ~/tgu as source. Run sfw pnpm install --frozen-lockfile, scoped lint, formatting, strict types, production build, focused tests and proportional real browser coverage. Prefix all package operations including pnpm exec with sfw. Stop and report any firewall failure. No package changes. Pi is for orchestration, status, editing and Git only. Run one server at a time in local isolation. Do not operate any GPU service or public host, access secrets or run new agents. Send the first usable source revision promptly, and keep the final source stable for combined verification. Send a short request for any necessary screenshot transfer. Keep original evidence on Boat and do not stream, transfer, or copy without a lead-approved serial slot and a quiet minute. Follow the high craft release brief, no large matrices or private experiments. Record failures, evidence, remaining risk and exact revisions. Close all your processes, stop this Boat with boat stop bx_xssgn86s --exact, verify final completed snapshot, clean worktree and idle. Alert lead early if lease extension is necessary.
