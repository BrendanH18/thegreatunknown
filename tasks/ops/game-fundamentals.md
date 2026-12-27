# Game fundamentals · 27 December 2026 UTC

Use the [original six findings and acceptance checks](game-fundamentals/HANDOFF.md)
on `925069d1` as the baseline. Fix the failure a pilot encounters in each
case. Keep old saves readable and test the combined behaviour. Use finite
Boat forks with disposable guest and account data. Keep public services,
existing PR heads and live pilot data untouched.

| Assignment | Boat sandbox | Scope |
| --- | --- | --- |
| FG1–4 · Lead | `bx_yh7sd5d3` | Flight, save and recovery behaviour, warning priority, WebKit replay and database runs |
| FG5 | `bx_s8be8nah` | First purchase choices, exchange and progression history |
| FG6 | `bx_7vsa59ar` | Survey reach, mission offers and Saturn |
| FG integration · Lead | `bx_4hhmmym6` | Full simulations, database, draft interruption, Saturn, braking, Chromium group 4 and mode compatibility |
| FG journeys · Lead | `bx_qb4eezzy` | Browser transfers, cloud history, UI, flight and mission regressions and Chromium group 1 |
| FG flight matrix · Lead | `bx_zrp85a7t` | Chromium group 2 including first flights, recovery and saved flights |
| FG landing matrix · Lead | `bx_gt4ujr3j` | Chromium group 3 including landings, journal, missions and upgrades |
| FG compatibility · Lead | `bx_ebkfcv46` | Game mode compatibility, fault injection, final simulation and Chromium group 3 rerun |
| FG review · Claude Opus 5.6 High | `bx_vucayy6e` | Independent verification of all six fixes on the combined candidate |
| FG recheck · Claude Opus 5.6 High | `bx_yznmxsg6` | Recheck all six, especially original and earned retries, repair and local restore |
| FG restore order · Lead | `bx_b3x7cqjf` | Replay storage failures, restore orders and damaged backups in IndexedDB, Chromium group 1 rerun |
| FG restore review · Claude Opus 5.6 High | `bx_se7xkmgx` | Verify the combined revision and both directions of restore through another crash |
| FG backup review · Claude Opus 5.6 High | `bx_645mkfft` | Recheck all six fixes with the correction for a damaged previous backup |
| Combined delivery · Lead | `bx_7bf2e9uq` | Build, static checks, data tables and full simulation suite with the Exploration and Sandbox changes |
| Combined browser checks · Lead | `bx_73395ure` | Flight starts, mixed links, crash recovery, progression and uncertain coasts on the combined build |
| Startup retry and checkpoints · Lead | `bx_rs3z7qxa` | Reproduce and verify a failed start from a rejected mixed link and a return through the Moon's orbit |
| Integration review · Claude Opus 5.6 High | `bx_85ans9m3` | Verify the flight menu integration, launch retry and preservation of the six fixes |
| Coast review · Claude Opus 5.6 High | `bx_u324qsy3` | Verify checkpoint retention, the transition back to a clear orbit and recovery labels |
| Sandbox orbits · Lead | `bx_676shmyy` | Reproduce the WebKit failure and replay the Saturn and Earth recovery cases |
| Orbital checks · Lead | `bx_djany3d3` | Verify the combined build, database and simulation suite after the orbit correction |
| Orbit review · Claude Opus 5.6 High | `bx_cpybthdc` | Check that clear orbits between moons and possible encounters remain distinct |

Review the actual saves before and after two impacts, a pause and reload,
two retries and an explicit restore. Test the same logic with a pilot
archive, an unarmed plan that exceeds remaining fuel, and an active
mission. Check low lunar orbits, each first purchase starting with
seed 42, and a Saturn report at 740 km. Use the lead's browser captures
for visual assessment. Record evidence and any outstanding limitations
in the handoff and [review log](../../reviews/LOG.md).
