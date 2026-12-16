# M8 · Restore fine shading at the ringed world's terminator

Start from exact 2757a7192dc9fb8e348e4d1ec111c96c0f136a6f on feat/ops/m8-main.
Private branch feat/w5/m8-finish, only in your assigned T3 worktree.
Use only bx_6j8bdc23 with the lead-provided finite lease.

## Ownership

shaders/planet/anomaly.ts, src/observatory/worlds.ts, tests/m8-worlds/ and tasks/w5/m8-finish/HANDOFF.md.
Read AGENTS.md, PLAN.md, INTERFACES.md, docs/ART_DIRECTION.md and the relevant M7/M8 handoffs. Coordinate any additional path or contract with the lead first.

## Outcome

M7-R1-2 saw 2×2 derivative blocks at the Ringed world terminator in the supplied phone frame. Correct the normals or shading on both backends while preserving physical shape, real lighting, ring shadows and the existing crisp bands. Avoid blur, extra full-screen passes or camera cheats. Verify the actual phone and desktop views, including motion, and guard all three worlds. Keep a small pair of native before and after images to let us review the material improvement. Confirm how to reproduce the original flaw and the final result.

## Verification and handoff

Check the exact pushed SHA in a clean detached clone on that Boat using the existing read-only ~/tgu as source. Run sfw pnpm install --frozen-lockfile, scoped lint, formatting, strict types, production build, focused tests and proportional real browser coverage. Prefix all package operations including pnpm exec with sfw. Stop and report any firewall failure. No package changes. Pi is for orchestration, status, editing and Git only. Run one server at a time in local isolation. Do not operate any GPU service or public host, access secrets or run new agents. Send the first usable source revision promptly, and keep the final source stable for combined verification. Send a short request for any necessary screenshot transfer. Keep original evidence on Boat and do not stream, transfer, or copy without a lead-approved serial slot and a quiet minute. Follow the high craft release brief, no large matrices or private experiments. Record failures, evidence, remaining risk and exact revisions. Close all your processes, stop this Boat with boat stop bx_6j8bdc23 --exact, verify final completed snapshot, clean worktree and idle. Alert lead early if lease extension is necessary.
