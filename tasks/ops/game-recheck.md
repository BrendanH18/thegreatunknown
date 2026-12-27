# Verification follow-up · 27 December 2026 UTC

The [first verification](game-verification/HANDOFF.md) left the Chrome
memory limits and Firefox browser checks open. Use the same flight,
warm-up, timing, limits and controls. Keep the original failed readings.
Start with `565a4a67` and the verified source and test patch `87706a73`.
Each fork contains its own working copy of that candidate in `~/tgu`.
Use only that fork for its assignment. Return a diff and evidence under
`artifacts/verify2/` with a local handoff. Check before extending the
scope to shared interfaces. Do not publish or change pilot accounts.

| Assignment | Boat | Scope |
| --- | --- | --- |
| F1 | bx_z3vdpqbz | Firefox pointer and layout checks, exercise the real controls and make the tests portable |
| F2 | bx_yqteydju | Investigate Observatory opening and disposal, allocation and retention, verify improvements with measurements |
| F3 | bx_9wmuhb8b | Allocation profiles for normal Sol flight, identify avoidable hot paths and validate focused improvements |
| F-R1 | bx_3pm35a6r | Independently review input coverage, targets, flight records and station timing |
| F-R2 | bx_z3ynk3gd | Independently check visibility, resource budgets, sky and atlas output against the captures |
| F-R3 | bx_346rxz4b | Independently score the raw flights and check browser totals and exclusions |

See the [handoff](game-recheck/HANDOFF.md) and [review log](../../reviews/LOG.md#f-r3--timed-flights-and-browser-coverage).

## Lead runs

Each entry identifies the separate Boat lease for that work. Browser
groups use the same screen sizes and weights as the checks on main.
The final column covers the two-tab test change, with the full second
group on Chromium and the save and resume file on the other browsers.

| Browser | Group 1 | Group 2 | Group 3 | Group 4 | Extra pilot and download checks | Two-tab update |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium | bx_9jcc2xpj | bx_a6je7tjq | bx_v4dvg3j7 | bx_5g6523em | In regular groups | bx_ffm59yr5 |
| Chrome | bx_q3r5bupu | bx_srqvzxyd | bx_nmxmr83d | bx_bh8fxbee | bx_wk7du4d8 | bx_k5f2bh3x |
| WebKit | bx_knph7s9m | bx_qeftnpy3 | bx_8cpy92xn | bx_7hwwzf4j | bx_kdxr7p8j | bx_7nfaj3k6 |
| Firefox | bx_twn4qya9 | bx_9sdtgcvd | bx_c3wkevk5 | bx_q8ugv5wq | bx_f5up9km3 | bx_t4t6keeg |
| Edge | bx_nwjt46es | bx_ap9u8nwz | bx_3wscfsc6 | bx_htt3bumu | bx_zukd7nst | bx_qdhfwme4 |

| Work | Boat assignments |
| --- | --- |
| Flight allocations, integration and targets | bx_p4ymtzf6 and bx_4v8uh8gm |
| Natural collection traces | Previous bx_qwqvshn5 and combined bx_vy3ym49s |
| Chrome controls | Trial bx_2q449pz2, ten minutes each on bx_jr236p2u and bx_dwz8tt3g, continuous twenty on bx_ep2g9a8k |
| Browser counts, memory audit and rapid repeated visits | bx_zbqgg4rj |
| Recalculate the saved windows and check every title in the final reruns | bx_ryegtruk |
| Dev sign-in without real users or mail | bx_2989665b |
| Build, assets, device reports, graphics, HTTPS delivery and warm Observatory | bx_9nmxhems |
| Unit tests, lunar sweeps and PostgreSQL 16 | Setup bx_dqz8ux3c, integrated test bx_7y4svz6d and final rerun bx_7agaf9vp |
| Two-tab interruption and reload | Repetitions before bx_q4bjxn8k, after bx_jnmzwfe4, real timer comparison bx_z7cet4zg |
| Landing, docking, sound, mission controls and input | Chromium bx_8kqt74g5, Firefox bx_v7yzjygk and WebKit bx_mwcbpuq3 |
| Multiple pointers and safe areas | bx_vujhgnue and bx_yywq666y |
| Planner and tutorial, including interrupted guidance | bx_rj8wqf59, WebKit replay bx_ck6fasys and both projects in CI order bx_g92vkecw |
| Earth Return with station clearance, landing and powered takeoff | Desktop bx_82qwd5a2 and phone bx_4m4dfjf9 |
| Four lunar burns and a paid sample | bx_krc4phtr |
| Binary arrival, reload and return home | bx_jnzj3pnk |
| Flight modes and journal on desktop and phone | bx_sf4jnhhn |
| Telescope tour, photographs, interruption, retargeting and context recovery | bx_2fh9m9w6, bx_32q8hydj and bx_7a2dudaj |
| Device lab, manual flight and export | bx_b8n34nbk |
| Pilot sound, control settings, display resolution and photography | bx_uey9urhj |

## PR 41 follow-up

The lead checks the three review findings against `e82b299a` and uses
the same source and test changes in each rerun.

| Scope | Boat |
| --- | --- |
| Reproduce clock rollback and mixed links, verify the recorded patch and build the fixes | `bx_x4s7y9w2` |
| Formatting, lint, the full unit suite, PostgreSQL 16 and Chromium resume checks | `bx_nbyaz9jy` |
| Recovery races and shared locations in Chromium, Chrome and WebKit | `bx_43whnsz2`, `bx_b3sm6yej` and `bx_2jm4huz7` |
| Same suites in Edge and Firefox | Edge `bx_x45qtt6s`, Firefox `bx_wqdr2km3` and `bx_vkt7utbw` interrupted, Firefox on tmpfs and disk `bx_nx4argsv` |
