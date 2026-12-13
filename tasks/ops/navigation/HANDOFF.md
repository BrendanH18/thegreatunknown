# Navigation boundaries

This revision refines the A003 follow-ups and the scope of orbital integration.
The main remaining risks are missed intermediate SOI crossings, an unbounded
prediction cost, and memory pressure while preparing a second renderer.
Check those in application fixtures before releasing the corresponding feature.

The initial run is at artifacts/ops/A006/checks.log on 46d396e. The revised
run is at artifacts/ops/navigation/checks.log. Its first line identifies
the tested SHA. Check that the runtime also rejects storage and navigation
in isolated tests, including calls from ordinary input and HUD actions.

R2 fixed the differential gravity equation but missed the old wording on
the W4 card. R3 aligns the cards, including the planned W6 migration and
cutoff edge tests. Use artifacts/ops/navigation-r3/checks.log for R3.
