# M8 W8 · Count hitches across the full terrain flight

Take the M8-R1-3 finding back to the original W8 device report stream.
Use the exact first reviewed release `f6f7ebf84336da31104d1f6eace2ebc7b92e814c` on
`feat/ops/m8-flight` as base. Private branch `feat/w8/m8-terrain-report`.
Your T3 worktree, bx_7necnryg only. See AGENTS.md, PLAN.md,
INTERFACES.md, ops/BOAT.md, docs/ART_DIRECTION.md and the measurement
protocol. The finite lease is through 22:41 UTC today. Check the actual
deadline and alert the lead if more is needed.

The UI and strict reader both pass a valid-looking trajectory with a
60, 400 or 950 ms stall between crossings. On the actual flight the
reviewer saw a 7,824 ms software stall at frame 66 with level steady,
and uploads four frames before crossings. Only j-1 through j+1 count.
A software capture cannot certify hardware. Fix the production scorer,
the UI and exports. Retain the per-crossing evidence and require whole
traverse coverage including every actual measured interval, the
synchronous peak and relevant long tasks. Preserve the drain boundary,
clock and issue checks. A measured miss over 50 ms must survive missing
data, overflow or interruption. Missing coverage without a miss cannot
pass. No pass on partial data. Show the cause clearly. Validate the new
measurements on import and through the strict release reader. Keep the
game and frame contract unchanged. Coordinate additional findings
with the lead. Retain the v2 flight protocol, scoped to the exact build.

Own src/diagnostics/, tests/perf/, tests/e2e/device*.spec.ts,
tests/fixtures/device.ts, tests/m8-reports/, the related tests in
tools/perf/release/ and tasks/w10/MEASUREMENTS.md. Include a tracked
tasks/w8/m8-terrain-report/HANDOFF.md. Check with the lead before any
additional file. Add focused positive and negative tests for this
miss, UI and round-trip. Run strict types, scoped lint and format,
production build, relevant tests and an emulated browser exercise.
No new profiling campaigns. One server at a time, loopback-isolated
browser. Send an early stable source pin for integration.

Pi is for source editing, Git, orchestration and system status only.
No scratch, packages, test or project execution there. Use a clean
detached clone on your assigned Boat. Always sfw pnpm install
--frozen-lockfile and sfw pnpm exec there. Report any firewall
failure, never bypass. Keep originals and failures on Boat. No file
transfers, credentials, live deployments, GPU work, further
delegations or other sandbox operations. Push only your own private
branch using the project's GitHub noreply address with no config
changes. Stop your jobs, stop bx_7necnryg with --exact as soon as
finished and verify the final snapshot. Send the final pin, evidence,
limitations, clean and idle status to the lead.

The lead approved the additional tests/m8-release/evidence.test.ts
fixture update and regression through the existing strict reader.
See the complete traversal object in INTERFACES.md.
