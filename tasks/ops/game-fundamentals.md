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
| FG integration · Lead | `bx_4hhmmym6` | Full simulations, database, draft interruption, Saturn, braking and Chromium group 4 |
| FG journeys · Lead | `bx_qb4eezzy` | Browser transfers, cloud history, UI, flight and mission regressions and Chromium group 1 |
| FG flight matrix · Lead | `bx_zrp85a7t` | Chromium group 2 including first flights, recovery and saved flights |
| FG landing matrix · Lead | `bx_gt4ujr3j` | Chromium group 3 including landings, journal, missions and upgrades |
| FG compatibility · Lead | `bx_ebkfcv46` | Local integration with the game modes changes, menu, file previews and fault injection |
| FG review · Claude Opus 5.6 High | `bx_vucayy6e` | Independent verification of all six fixes on the combined candidate |
| FG recheck · Claude Opus 5.6 High | `bx_yznmxsg6` | Recheck all six, especially original and earned retries, repair and local restore |
| FG restore order · Lead | `bx_b3x7cqjf` | Replay the reviewer's storage failures, three restore orders and damaged backups in IndexedDB |
| FG restore review · Claude Opus 5.6 High | `bx_se7xkmgx` | Verify the combined revision and both directions of restore through another crash |
| FG backup review · Claude Opus 5.6 High | `bx_645mkfft` | Recheck all six fixes with the correction for a damaged previous backup |

Review the actual saves before and after two impacts, a pause and reload,
two retries and an explicit restore. Test the same logic with a pilot
archive, an unarmed plan that exceeds remaining fuel, and an active
mission. Check low lunar orbits, each first purchase starting with
seed 42, and a Saturn report at 740 km. Use the lead's browser captures
for visual assessment. Record evidence and any outstanding limitations
in the handoff and [review log](../../reviews/LOG.md).
