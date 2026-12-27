# Game fundamentals · 27 December 2026 UTC

Use the [original six findings and acceptance checks](game-fundamentals/HANDOFF.md)
on `925069d1` as the baseline. Fix the failure a pilot encounters in each
case. Keep old saves readable and test the combined behaviour. Use finite
Boat forks with disposable guest and account data. Keep public services,
existing PR heads and live pilot data untouched.

| Assignment | Boat sandbox | Scope |
| --- | --- | --- |
| FG1–4 · Lead | `bx_yh7sd5d3` | Flight, save and recovery behaviour, warning priority, WebKit replay |
| FG5 | `bx_s8be8nah` | First purchase choices, exchange and progression history |
| FG6 | `bx_7vsa59ar` | Survey reach, mission offers and Saturn |
| FG integration · Lead | `bx_4hhmmym6` | Full simulations, database, draft interruption, Saturn and braking replays |
| FG journeys · Lead | `bx_qb4eezzy` | Browser transfers, cloud history, UI, flight and mission regressions |
| FG compatibility · Lead | `bx_ebkfcv46` | Local integration with the game modes changes, menu and file previews |
| FG review · Claude Opus 5.6 High | `bx_vucayy6e` | Independent verification of all six fixes on the combined candidate |
| FG recheck · Claude Opus 5.6 High | `bx_yznmxsg6` | Recheck all six, especially original and earned retries, repair and local restore |
| FG restore order · Lead | `bx_b3x7cqjf` | Replay the reviewer's storage failures and the three restore orders in IndexedDB |
| FG restore review · Claude Opus 5.6 High | `bx_se7xkmgx` | Verify the combined revision and both directions of restore through another crash |

Review the actual saves before and after two impacts, a pause and reload,
two retries and an explicit restore. Test the same logic with a pilot
archive, an unarmed plan that exceeds remaining fuel, and an active
mission. Check low lunar orbits, each first purchase starting with
seed 42, and a Saturn report at 740 km. Use the lead's browser captures
for visual assessment. Record evidence and any outstanding limitations
in the handoff and [review log](../../reviews/LOG.md).
