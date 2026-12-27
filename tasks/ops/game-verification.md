# Game verification · 27 December 2026 UTC

Verify the player journeys and release criteria against `565a4a67`.
Reproduce material failures, protect existing progress, correct them and
replay the affected journeys on the combined build. Keep the public
release distinct from the local candidate. Use isolated profiles and
test identities. Record the result, reproduction steps and remaining
limits in the [handoff](game-verification/HANDOFF.md).

## Assignments

| ID | Boat | Scope |
| --- | --- | --- |
| V1 | bx_kv3f7djb | Three flight modes, paid travel, surveys, upgrades, journal and return |
| V2 | bx_6uhx9stv | Surface flight, manual landing, sustained support, walking and ascent |
| V3 | bx_373tuwhg | Observatory, cameras, photographs, interruption and restore |
| V4 | bx_wz7cb9s8 | Missions and the second reading on a touch screen |
| V5 | bx_xuh7vbng | Autopilot, fuel, abort, navigation and coasting saves |
| V6 | bx_33yxwm9g | Input, simulated gamepads, sound, accessibility and recovery |
| V7 | bx_unxb2n5j | Stations, berth and refit, saved docking and transfer |
| V8 | bx_66bep829 | First flight, tutorial errors, mobile entry and shared locations |
| V9 | bx_756t4365 | Imported flights, damaged files and earlier versions |
| V9b | bx_amx7c5dc | Same-origin upgrades, interruption, displaced slots and export comparison |
| V10 | bx_qb94dszq | Five-browser startup, installation, fallback, cold and offline play |
| Lead | bx_dxaqmtrp | Integration, build and release checks, HUD, profiles, upgrades, Firefox saves, instruments and flight advice |
| Lead | bx_r3ps58un | PostgreSQL 16, signed-in recovery, concurrent tabs and cross-browser pilot tests |
| Lead | bx_8zmk57v3 | Earth Return, input suites and Chrome |
| Lead | bx_mmg2a8mg | Lunar flights and WebKit |
| Lead | bx_kuxjbp2u | Physical save validation, transfer regression checks and Chromium |
| Lead | bx_6vm7vjc5, bx_bbxjy7c4 | Baseline and candidate endurance with software graphics and optical recovery |
| Lead | bx_27etr8hg | Reproduce the walking discrepancy and replay full desktop and phone returns |
| Lead | bx_ngzqsfxf | Actual walk distances, 27 practice worlds, public flight and the original failed CI group |
| Lead | bx_2tbr7my6 | Independent long flight, repeated Observatory visits and three-mode campaign replay |
| Lead | bx_k44bgfag | Map fallback, entry failures, star systems, navigation, craft, sound, device lab and cross-browser save recovery |
| Lead | bx_4pqb48fy | Trace natural V8 garbage collection on the main thread during a continuous flight |
| Lead | bx_zqyn27gp, bx_f5jevt69 | PostgreSQL, builds and release checks after protecting the backup during import |
| Lead | bx_e7699dk7, bx_42fu8675 | Revised transfer and recovery controls on five browsers, then Firefox input diagnostics |
| Lead | bx_4478wrdn, bx_ujtqzrub | Repeat the ten-minute control and the consecutive windows on the revised game |
| Lead | bx_wkvgmsrz | Reconcile test names and results across the 20 browser groups, check the final heap calculations and verify Dev account navigation |

After reproducing backup loss on a valid import, replay the four groups
in each release browser. Run the same inventory separately in Firefox
and Edge using a temporary project definition. Keep original failures
and distinguish unsupported test actions from gameplay failures.

| Browser | Group 1 | Group 2 | Group 3 | Group 4 |
| --- | --- | --- | --- | --- |
| Chromium | bx_jkaktmwz | bx_ngzqsfxf | bx_x2m3f979 | bx_b4aqa8qg |
| Chrome | bx_zpwb3vj7 | bx_8zmk57v3 | bx_7exung93 | bx_kguuu8mf |
| WebKit | bx_5k7j4srz | bx_pgw38j3f | bx_pqfwrmqc | bx_rxe4xjb8 |
| Firefox | bx_9vundayg | bx_v7y4g59p | bx_pa8kgmxt | bx_nzhcz6rg |
| Edge | bx_fwmv3aya | bx_45gsrney | bx_j9pqgy39 | bx_rkem2jbe |

## Independent review

| ID | Boat | Scope |
| --- | --- | --- |
| V-R1 | bx_t9f9g2fc | Reproduce the failed resume in CI and assess loss of the backup |
| V-R2 | bx_kb9ggaw8 | Check the first correction for hide and reload |
| V-R3 | bx_9rzbpeyf | Verify both interruption orders and unrelated writers |
| V-R4 | bx_b22uvfnb | Check local and account transfers, old versions, backup and load parity |
| V-R5 | bx_r8p7rzrj | Assess HUD and menu captures, link behaviour and journey assertions |
| V-R6 | bx_5hxpuurx | Check physics, transfer and recovery together |
| V-R7 | bx_akv7eqex | Recheck the integrated recovery logic and the ship-derived walking site |
| V-R8 | bx_urfsmv6n | Recheck offline replacement, recovery exports and concurrent edits |
| V-R8 follow-up | bx_sw93d8h3 | Original reviewer rechecked the integrated changes, four-second limit and five supplied captures |
| V-R8 test recheck | bx_8yrk3ecn | Original reviewer verified the Moon panel, support and fuel assertions after Firefox exposed the selector race |
| V-R8 transfer recheck | bx_ea68xx6u | Original reviewer checked valid replacements over a damaged berth, cancellation and the cloud receipt |

See the [review log](../../reviews/LOG.md) for verdicts and follow-up.
