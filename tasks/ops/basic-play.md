# Basic gameplay review · 28 December 2026 UTC

The owner asked for a fresh Claude review of the combined work and a
search for basic gameplay mistakes outside the previous findings.
Compare the candidate `af13e740` with `5066be86` and follow dependencies
into unchanged systems. Start from the instructions a pilot can see.
Show the difference between the promised result and the state after
the action. Check whether a player can reach each case and recover.

The previous [polish reviews](../../reviews/LOG.md#flight-polish--27-december-2026)
covered different scopes and revisions. The last one reviewed save and
checkpoint messages at `7e390bbd`. Later edits changed tests and
documentation. Include these in the new review.

The lead prepared the dependency and build snapshot on `bx_a9r5453b`.
Each Claude Fable 5.2 High reviewer has a separate checkout and an
expiring Boat fork at the same commit. Codex handles computer use and
player input. Use synthetic test profiles only. All tests, builds and
browser sessions run in the assigned forks.

| Card | Boat | Scope |
| --- | --- | --- |
| BA1 | `bx_5hfn8r6f` | Combined work, interaction between features, tests and gaps |
| BA2 | `bx_jx63f34n` | Lesson, Orbit, first burn and transfer |
| BA3 | `bx_2u6a5q6z` | Device saves, multiple tabs, backup, loss and resume |
| BA4 | `bx_x9fbvfah` | Entry, pilots, transfer, reconnect and cloud sync |
| BA5 | `bx_jje7qx57` | Manual control, assists, input, time, sound and instruments |
| BA6 | `bx_9krrk63e` | Survey and upgrade progression, objectives, map and travel |
| BA7 | `bx_pbb939dh` | Landing, walking, stations, Earth Return and Observatory |
| Lead | `bx_xqdp4xwa` | Playthroughs, reproduction, screenshots and triage |
| Lead | `bx_d4mqg2x4` and `bx_4uurnrcy` | Keyboard and touch cross-checks on Chrome and WebKit |
| BA8 | `bx_86cvn8nu` | Boot, rendering, sound, saved locations and frame lifecycle |
| BA9 | `bx_vc5r5gzr` | Flight deck, HUD, Settings, controls, responsive layout and captures |
| BA10 | `bx_5kygnahm` | Changes to browser tests, auxiliary flight tools and late test edits |
| BA11 | `bx_jw7c5euw` | Saved flight UI, preservation, backup, recovery, replacement and crash |
| BA12 | `bx_5b5s4gnj` | Mission and guide changes, tutorial, Orbit, Autopilot, Atlas and System |
| BA13 | `bx_fz69xd6s` | Surface, stations, transition design, Observatory and Earth Return |
| Lead | `bx_a9w36k5p` | Isolated account fixture, local recovery, Earth Return from Sandbox and camera controls |
| BA14 | `bx_havdew9x` | Homepage, account and mode choices, private transfer and public promises |
| BA15 | `bx_6jtzkc7t` | Transfer, sync and recovery test deltas, including restart and backup |
| BA16 | `bx_6jd7z4ew` | Flight, landing, chart, notice and Orbit browser test deltas |
| BA17 | `bx_x5xb6qgz` | Control and milestone tests, remaining layout, tools and evidence gaps |
| BA18 | `bx_jyvqwpmt` | Independent challenge of reported fuel traps and recovery routes |
| BA19 | `bx_4yx84m86` | Remaining lesson, map and renderer test and layout changes |
| BA20 | `bx_6wabmg63` | Review the original evidence, claims and fresh playthroughs |
| Lead | `bx_h5uqw72m` and `bx_wgb3ce4d` | Fly via Far Lantern and check edge cases with the test clock |

The [findings and replay steps](basic-play/HANDOFF.md) distinguish
browser results, simulated journeys and unresolved risks. The [file
index](basic-play/coverage.csv) lists the assignment that covered each
change and flags the nine late test files separately.
