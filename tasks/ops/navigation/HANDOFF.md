# Navigation boundaries

This revision refines the A003 follow-ups and the scope of orbital integration.
The main remaining risks are missed intermediate SOI crossings, an unbounded
prediction cost, and memory pressure while preparing a second renderer.
Check those in application fixtures before releasing the corresponding feature.

The initial run is at artifacts/ops/A006/checks.log on 46d396e. The revised
run is at artifacts/ops/navigation/checks.log. Its first line identifies
the tested SHA. Check that the runtime also rejects storage and navigation
in isolated tests, including calls from ordinary input and HUD actions.
