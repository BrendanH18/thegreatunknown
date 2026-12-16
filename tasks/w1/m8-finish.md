# M8 · Make telescope navigation work on a trackpad and recover stalled optics

Start from exact 2757a7192dc9fb8e348e4d1ec111c96c0f136a6f on feat/ops/m8-main.
Private branch feat/w1/m8-finish, only in your assigned T3 worktree.
Use only bx_5zmzfgae with the lead-provided finite lease.

## Ownership

src/ui/observatory/{input,index}.ts, src/observatory/{hole,holeTransfer}.ts, tests/m8-telescope/ and tasks/w1/m8-finish/HANDOFF.md.
Read AGENTS.md, PLAN.md, INTERFACES.md, docs/ART_DIRECTION.md and the relevant M7/M8 handoffs. Coordinate any additional path or contract with the lead first.

## Outcome

M7-R1-2 found that a desktop trackpad pinch over the canvas increased page scale to 1.8× while leaving the view at 1.00×. Handle canvas pinch (including Ctrl+wheel) in the telescope while leaving page zoom outside the canvas and browser shortcuts available. Fix H with Caps Lock. R1-7 found the central ray table request can hang forever. Give the initial acquisition a finite, abortable deadline and an accessible Try again. Cancel both fetch and unfinished decode work where possible, no stale result or stray timer. Keep normal analytic fallback labels and immediate Close. Check desktop pinch, wheel, touch, keyboard, never-resolving response, retry and normal capture on the production path. No hosting or cache policy changes.

## Verification and handoff

Check the exact pushed SHA in a clean detached clone on that Boat using the existing read-only ~/tgu as source. Run sfw pnpm install --frozen-lockfile, scoped lint, formatting, strict types, production build, focused tests and proportional real browser coverage. Prefix all package operations including pnpm exec with sfw. Stop and report any firewall failure. No package changes. Pi is for orchestration, status, editing and Git only. Run one server at a time in local isolation. Do not operate any GPU service or public host, access secrets or run new agents. Send the first usable source revision promptly, and keep the final source stable for combined verification. Send a short request for any necessary screenshot transfer. Keep original evidence on Boat and do not stream, transfer, or copy without a lead-approved serial slot and a quiet minute. Follow the high craft release brief, no large matrices or private experiments. Record failures, evidence, remaining risk and exact revisions. Close all your processes, stop this Boat with boat stop bx_5zmzfgae --exact, verify final completed snapshot, clean worktree and idle. Alert lead early if lease extension is necessary.
