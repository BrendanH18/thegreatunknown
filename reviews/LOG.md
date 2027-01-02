# Review log

Approval tags identify the exact tree reviewed. Summaries enter the next
reviewed change so that recording a verdict cannot alter the approved tree.

| ID | Branch | Verdict | Round | Summary |
| --- | --- | --- | --- | --- |
| A001 | feat/ops/architecture | REQUEST_CHANGES | 1 | 49c5b17. Trial propulsion, common presentation time, poles, frame resolver, worker ownership, key isolation, scope. |
| A002 | feat/ops/flight-cards | REQUEST_CHANGES | 1 | 9229289. Device criteria, mismatched cards and contracts, overlapping W2 scope. |
| A001 | feat/ops/architecture | APPROVE | 2 | b4d175f. Seven findings resolved. Strict checks and five WebGL2 readbacks passed. Clarify star, belt and orientation oracles before M2. |
| A002 | feat/ops/flight-cards | REQUEST_CHANGES | 2 | 4480821. Define reproducible scenes and a rule for frame quantization at nominal refresh. |
| F010 | feat/w10/tooling | APPROVE | 1 | b9599b0 vs 4480821. Fresh install, build, two unit and ten HTTP/browser checks. Headers, link refusal and exposed paths checked. CI access unresolved. |
| F002 | feat/w2/empty | REQUEST_CHANGES | 1 | 60d77a6. Confirmed white Chrome error surface washed out the loss message. Add active, suspended and unsupported-state evidence. |
| A002 | feat/ops/flight-cards | APPROVE | 3 | 1f05d6a. Versioned flight scenarios and refresh limitations. Keep missing measurements open. |
| A003 | feat/ops/flight-boundaries | REQUEST_CHANGES | 1 | 1dbfb78. Relative control actions, closed keys, replay boundaries and typed worker entries required. |
| A004 | feat/ops/preview-notices | REQUEST_CHANGES | 1 | d84845a. Provide accessible license links, explicit UTF-8 and an automated fidelity check. |
| F002 | feat/w2/empty | APPROVE | 2 | 116e835. Chrome loss and suspension now legible. Three software render paths clean. Repeat context-loss paths in CI. |
| A003 | feat/ops/flight-boundaries | APPROVE | 2 | 08c3ecd. Closed bindings, relative commands, replay phases, terrain level samples and worker paths verified. |
| A004 | feat/ops/preview-notices | APPROVE | 2 | 0e1c1e0. Visible UTF-8 license copies exact in dev and preview with and without scripts. F011 must check public bytes. |
| C101 | feat/w1/clock | REQUEST_CHANGES | 1 | b59efd6. Distinct roots produced identical first-byte fork streams. All paths shared one short sequence. Correct and recheck. |
| C103 | feat/w3/sol | REQUEST_CHANGES | 1 | 35176eb. Some osculating elements drift relative to synchronous rotations. Fit mean rates and verify all periods and long-term locks. |
| C104 | feat/w4/conics | REQUEST_CHANGES | 1 | 045ddd0. Allocation evidence sensitive to object layout. Document and reprobe it. Include tiny hyperbolic anomalies. |
| F011 | feat/w10/host | APPROVE | 1 | 51f91f7. Static response isolation, worker, cleanup, header, license and loopback TLS evidence verified. Public HTTPS tested independently after approval. |
| M000 | feat/ops/m0-evidence | APPROVE | 1 | 40f48c7. The four images reproduced, and the public build matched the approved release bytes. |
| M0 | main | BLOCK | 1 | CI was unregistered. M000 also requested automated assertions on pixels, recovery and disposal. |
| F012 | feat/ops/ci-graphics | APPROVE | 1 | ff5ad42. Positive and negative graphics, lifecycle, TLS and hosted evidence passed. |
| M0 | main | APPROVE | 2 | Condition met by fast-forward to ff5ad42. All six public files and four captures reproduced. Boat Actions green on this SHA. |
| C310 | feat/w10/flight-host | APPROVE | 1 | 3025578. Restricted hosting and lifecycle tests. Retain visible credits and recheck the final flight assets before release. |
| A005 | feat/ops/galaxy-cards | APPROVE | 1 | 2e94863 relative to 35176eb. Reviewed the cards only. Check all dependencies before integration. |
| A006 | feat/ops/navigation | REQUEST_CHANGES | 1 | 46d396e. Define differential tidal acceleration and cleanup for rejected and accepted jump preparations. |
| A006 | feat/ops/navigation | REQUEST_CHANGES | 2 | 850cbf0. Gravity equation and jump handling accepted. Specify the W6 cutoff producer and align the W4 card with the revised force and impulse rules. |
| C104 | feat/w4/conics | APPROVE | 2 | ebe33e5. Independent numerical oracle, high-e velocity and last-stage limits reproduced. Allocation caveat remains. |
| C204 | feat/w4/ephemeris | APPROVE | 1 | 5774aba. Atomic frame sampling, transforms and orientations verified, including the revised C104 solver in combination. |
| A006 | feat/ops/navigation | APPROVE | 3 | c3f3c33. Cutoff timing and direct and indirect gravity specified. |
| C101 | feat/w1/clock | APPROVE | 2 | e89cdc3. New domain-separated streams matched 487 independent reference cases and passed frame and clock probes. |
| C201 | feat/w1/controls | REQUEST_CHANGES | 1 | 93fb135. Release held keys on Meta or context menu and fix edits to non-default remappings. |
| C103 | feat/w3/sol | APPROVE | 2 | 0064c69. All 32 periods verified. Mean motion locks for 21 moons, with constant phase offsets. |
| C102 | feat/w2/viewport | APPROVE | 1 | 5822a32. Independent 10 m to 1 AU sweep repeated twice. Hidden detail lifetime remains open. |
| C106 | feat/w6/pilot | APPROVE | 1 | a862cfd. Accurate rocket equation and torque. Small hold corrections interfere with warp. |
| C201 | feat/w1/controls | REQUEST_CHANGES | 2 | f0c40db. Reapplying ambiguous mappings reverts edits. |
| M001 | feat/ops/m0-close | APPROVE | 1 | 9fe8ed8. M0 evidence matched the active release, logs and captures. Main now at this SHA. |
| C107 | feat/w7/survey | APPROVE | 1 | 0b5ff32. Confirmed real IndexedDB, award boundaries and root-only ship effects. |
| C109 | feat/w9/mix | APPROVE | 1 | 4c65070. Gesture-only activation, cabin isolation and measured vacuum silence. |
| C201 | feat/w1/controls | APPROVE | 3 | 4a062e4. Stable replacement from defaults under 3,000 random layouts. Meta and menu releases pass. |
| C105 | feat/w5/earth | APPROVE | 1 | f177695. NASA sources and orbital rendering verified. Pin compact preset on constrained devices and repeat texture path on real flight. |
| C203 | feat/w3/catalogue | APPROVE | 1 | 479d885. 4,049 stars reproduced. Display estimates cautiously and review mass bins, credits and transport before publication. |
| C110 | feat/w10/metrics | REQUEST_CHANGES | 1 | 79c230b. Keep a measured miss when probes are absent or ticks drop. Ignore unrelated delayed timings beyond the route. |
| C210 | feat/w10/device | REQUEST_CHANGES | 1 | 012f5d0. Adopt C110 corrections, exercise GPU timing and retain share, cancellation and five-browser checks in the repo. |
| C202 | feat/w2/vehicle | REQUEST_CHANGES | 1 | d2f3260. Reflected lighting ignores the planet phase and distance. Add measured umbra and daylight captures. |
| C206 | feat/w6/cutoff | APPROVE | 1 | 3cd5c52. Exact exhaustion boundary verified. |
| I101 | feat/ops/arrival | REQUEST_CHANGES | 1 | efbb6f3. Pin exterior orientation against vehicle rotation. |
| I102 | feat/ops/ticks | APPROVE | 1 | fa4005b. Rerun with corrected I101. |
| C301 | feat/w1/jobs | APPROVE | 1 | d161a5c. Reserve header bytes 4 through 7 for ownership. |
| C401 | feat/w1/runtime | APPROVE | 1 | 7f0a725. Guard null loader output before runtime integration. |
| I106 | feat/ops/shared-timer | APPROVE | 1 | 811d9e8. All three type environments verified. |
| C207 | feat/w7/guide | REQUEST_CHANGES | 1 | ff061af. Orbital hints reject a one-ulp inversion between apsides of a circular orbit. |
| C304 | feat/w4/stepper | REQUEST_CHANGES | 1 | 420d2bf. Resolve repeated zero-duration shell warnings and false SOI re-entry under compensated time. |
| C303 | feat/w3/cells | REQUEST_CHANGES | 1 | 653a7fe. Reverse arm winding and use an independent ridge or longitude test before versioning. |
| C403 | feat/w3/stellar-estimates | APPROVE | 1 | b4b2f02. All 4,049 records match outside the three estimate fields. Bound hot estimates on bright typed stars next. |
| C410 | feat/w10/oracles | APPROVE | 1 | e5f861b. Independent checks reproduced for Sol and all 21 synchronous moons. |
| C110 | feat/w10/metrics | APPROVE | 2 | be166a4. Corrected delayed sample handling. Measured failures survive interruption and missing probes. |
| C210 | feat/w10/device | APPROVE | 2 | 91f1629. Five-browser synthetic checks passed twice. Share, interruption and file handling exercised. |
| I104 | feat/ops/device-root | APPROVE | 1 | 6c6fdd2 as a library. I105 owns real navigation and isolation checks. C510 will retain a joint test. |
| I101 | feat/ops/arrival | APPROVE | 2 | 4193dec. Rotation independence reproduced after piloting in Chromium and WebKit. |
| I102 | feat/ops/ticks | APPROVE | 2 | Unchanged fa4005b rechecked with revised camera at 4193dec. Repeat with final stepper. |
| C202 | feat/w2/vehicle | APPROVE | 2 | d7523d4. Day to umbra brightness fell to 3%. Show compressed fill assist and the primary-only shadow caveat. |
| C302 | feat/w2/belt | APPROVE | 1 | 7ecd38b. Kepler projections, masking and cleanup verified. Check compact contrast against the sky. |
| C402 | feat/w2/instruments | APPROVE | 1 | 568af40 with d7523d4. Working gauges and teardown. Prewarm the first switch and check phone text on hardware. |
| C108 | feat/w8/hud | REQUEST_CHANGES | 1 | 2418e8c. Escape leaves flight keys on the closed select. Reproduce with real keyboard events and restore flight focus. |
| C208 | feat/w8/settings | APPROVE | 1 | 7a9da9a. All 32 swaps and accessible dialog flows pass. Keep rejected patches in sync with the displayed value. |
| C308 | feat/w8/system | APPROVE | 1 | 4d8c4d1. Positions, periods and gestures verified. Address omitted large limbs and lost focus on clear. |
| C408 | feat/w8/orbit | REQUEST_CHANGES | 1 | 72ee1ce. A 65.5° plane change projects the safe departure through Earth. Resolve foreshortening visually and test the actual first leg. |
| I105 | feat/ops/shell | REQUEST_CHANGES | 1 | 02616c3. Empty storage opens at 60°, device at 51°. Forced compact Low overwrites saved preferences. Keep the two settings separate. |
| C207 | feat/w7/guide | APPROVE | 2 | 52498ef. One millimetre tolerance holds through 900,000 samples per engine and real stepper runs. |
| C307 | feat/w7/snapshot | APPROVE | 1 | e957de3. 1,550 malformed mutations rejected. Preserve unreadable slots and expose explicit recovery before adoption. |
| A008 | feat/ops/m1-preflight | APPROVE | 1 | 9dfcb78. Staged HYG credit, follow-up ownership and 199-case conic oracle verified. |
| C205 | feat/w5/worlds | APPROVE | 1 | 1f78722. 63 draws, phase, ring filtering and flux verified. Cold software compilation up to 3.1 s. Hot shader cache affects results. |
| C304 | feat/w4/stepper | REQUEST_CHANGES | 2 | efd3e5e. Exit bounce and numerical progress inside the shell fixed. Receding grazing pass at epoch 800000000 repeats a sub-ulp interval. Align start and probe classification. |
| C404 | feat/w4/prediction | APPROVE | 1 | 1569029. Patched forecast independent, continuous and bounded. Replan near lunar arrival. Synchronous run off live tick. |
| C504 | feat/w4/incremental | APPROVE | 1 | 5edfcff. 163 paths matched at three slice budgets. Occasional slices over 1 ms remain visible. |
| C306 | feat/w6/finite-burn | APPROVE | 1 | 2580924. Verified fuel accounting, first moment and timing. A frame change cancels a burn. |
| C506 | feat/w6/lunar | APPROVE | 1 | 7564e22. Four lunar captures and unbraked control verified. Repeated on R2. Separate real-root and browser proofs required. |
| A014 | feat/ops/flight-contracts | APPROVE | 1 | 71573e3. Contracts, factories and frame counters verified. Do not promote the underlying C304 R2 freeze. |
| C303 | feat/w3/cells | APPROVE | 2 | 0f8ced2. Verified trailing arms, bar orientation, unchanged HYG, both new pins in three engines. |
| C503 | feat/w3/formation | APPROVE | 1 | d1288a3. Checked spacing and three-engine generation. Use C603's joint pin with R2 cells. Long-term stability remains open. |
| C603 | feat/w3/neighbourhood | APPROVE | 1 | 5aaa369. Verified changes to 14 estimates, canonical identities, 1,602 systems and pin. Fix depth and cutoff in C903 before public sky. |
| C502 | feat/w2/sky | APPROVE | 1 | d6381f3. Verified astrometry and depth. C1002 must address bright-star compression and faint points before M5. |
| C702 | feat/w2/starlight | APPROVE | 1 | b04316c. Good parallax and disposal. C1002 must address per-frame upload, Low cockpit overrun and realistic samples before public wiring. |
| C501 | feat/w1/tangent | APPROVE | 1 | a2a609c. Independent 60,000-sample round trip, including polar regions, within 5.3 nm. |
| C601 | feat/w1/residency | APPROVE | 1 | fa775bc. Verified arithmetic and 160,000 ledger operations. Final retest medians 122 and 685 ns differ from initial handoff. |
| C701 | feat/w1/streams | APPROVE | 1 | e2a6c27. Fault and re-entry stress, 88,593 requests, no leaks. Remove allocating stats reads from streaming path. |
| C602 | feat/w2/admission | REQUEST_CHANGES | 1 | 4bec552. Near-surface denial throws on every draw. Eviction after 24 draws can cause a full reload within 0.2 s. Add bounded fallback, time or pressure based retention and return captures. |
| C801 | feat/w1/local-pose | APPROVE | 1 | 613934e. Verified 12,000 rotations and impulses, 4.30 µm drift in a day. Allocation source still open. |
| C901 | feat/w1/focus | APPROVE | 1 | ce46860. Verified 600,000 simulated polls. Add hysteresis near the 0.15 dead zone before hardware sign-off. |
| A016 | feat/ops/voyage-contract | APPROVE | 1 | d15c4b5. 26 normalized output files unchanged. A018 clarifies panel pause, cooldown and batch rejection. |
| F013 | feat/w10/ci-reliability | APPROVE | 1 | 0484489. Reproduced apt mirror case, rejected ten near misses, verified green Boat job. Trace upload on a failed hosted run unverified. |
| I105 | feat/ops/shell | APPROVE | 2 | 204bee8. Fresh FOV 51°, saved 60° survives, compact Low uses 4096 maps without overwriting High. Budget and capability handling continue separately. |
| I107 | feat/ops/transfers | APPROVE | 1 | fdab58b. 565 unit and 63 browser checks. Real UI burn complete, stray execute rejected, abort before and after ignition verified. Whole route requires I109. |
| C510 | feat/w10/flight-profile | APPROVE | 1 | 8279b5d, 502 unit, 60 browser and 8 profile checks. Carry I108 compact assertion. Readiness can precede a gap. Four identical heap values do not establish stability. |
| I108 | feat/ops/warm-view | REQUEST_CHANGES | 1 | 072eb03 removed the first-burn pipeline, but WebKit still stalled for 1277 ms. Report the same-base startup cost and test background, abort and real loss paths. |
| C802 | feat/w2/targets | REQUEST_CHANGES | 1 | 728ca44 fails on four large or high density screen configurations. Restore the regular pixel ratio cap, fit to actual capacity, disclose the filter fallback and keep the lab exact. |
| C304 | feat/w4/stepper | APPROVE | 3 | 4b699d8. 693 tests, 199 oracle cases. Chrome touch timeout with concurrent loads, then 84/84. Verified 1,116 real tick grazing runs and six analytic or numeric replays. Earth entry p95 5.19 ms. Low Io rail drift up to 123.7 km. |
| C806 | feat/w6/corrections | APPROVE | 1 | a222d06. 696 tests, one opt-in skip and 84 browser checks. Reproduced capture and three rejections. All 12 correction trials passed on C304 R3. Browser proof remains separate. |
| C406 | feat/w6/thermal | APPROVE | 1 | 19cac3d. 447 tests including 14 thermal cases and 48 browser checks. Rarefied Mars heating can exceed the free molecular bound by 10%. C1006 to clamp it before live integration. |
| C608 | feat/w8/guidance | APPROVE | 1 | aa17433. 561 tests, 60 browser, eight UI configurations. Keyboard abort works. Keep integration evidence for real burns. |
| C108 | feat/w8/hud | REQUEST_CHANGES | 2 | 2cd6348. Menu focus, release and selection fixes confirmed. Chromium touch approaches 120 s and times out on downstream gates. R3 tests only. |
| C408 | feat/w8/orbit | REQUEST_CHANGES | 2 | 3c581dd. True radii 8752 and 12267 km independently verified. Full gate 83/84 then 82/84 under menu and pad timeouts. Recheck after C108 R3. |
| I109 | feat/ops/lunar-proof | APPROVE | 1 | 36f9852. 701 unit, 84 browser, 4 lunar checks. An extra 10 s reaction delay worked, 25 s lost burn two. Scheduled frames usually exercise tick endpoints. |
| C710 | feat/w10/precision | REQUEST_CHANGES | 1 | cbbfe92. 695 unit, 84 browser, all traces matched. Blue channel test misses nonblack gaps. Report the broken ring 0.6 m from the pole. Add patch fault proof. |
| G001 | feat/ops/runpod-budget | APPROVE | 1 | df29cdc. Early separate verdict. 183 unit, 15 browser, graphics and loopback TLS. Check actual caps, zero storage and stop at creation separately. No provider access in review. |
| C602 | feat/w2/admission-current | APPROVE | 2 | d5a1fac. 722 unit, 84 browser and six probes. Near-surface denial recovered, 5 s retention works. Address pressure and backoff before transfers. |
| C902 | feat/w2/uploads | APPROVE | 1 | d09600c. 693 unit, 84 browser. Pixel parity, 1 and 4 MiB caps and 15 retirements. WebKit 94 ms and WebGPU 52 ms maximum gaps in review. |
| C802 | feat/w2/targets | APPROVE | 2 | 9b91934. 773 unit, 90 browser, seven probes. Restored 15 starts, exact calibrated sizes and disposal. High fallback reason omits 2× device limitation. |
| I116 | feat/ops/screen-fit | APPROVE | 1 | 3cf1cc6. 800 unit, 117 browser, 18 display cases and loopback HTTPS. Fixed-size mismatch rejected. Add root-level fault injection and filter visibility follow-up. |
| I108 | feat/ops/warm-view | REQUEST_CHANGES | 2 | 865d8f3. 771 unit, 90 browser, tabs passed, 5/8 profiles. Loss abort used fuel once, then passed alone. Cold WebGPU readiness 2324–2555 ms vs 521–797 control. WebKit still stalled 1984 ms at first burn. Move plume work, separate audio and change the abort input. |
| A018 | feat/ops/replay-policy | APPROVE | 1 | 1577676. 712 unit, 80/84 browser, isolated 6/6. Accepted arc, numerical evidence and encounter probe confirmed. |
| C108 | feat/w8/hud | APPROVE | 3 | 3749416. 796 unit, 111 browser and 24 repeated cases passed. Touch 44.4 s, pad 37.1 s maxima, half-scale scene with full HUD. |
| C408 | feat/w8/orbit | APPROVE | 3 | f0cc24c. 796 unit, 111 browser and both probes passed. 8751.6 km and 12266.8 km reproduced. Drag is coarse and omits inclination. |
| C710 | feat/w10/precision | APPROVE | 2 | dd416c1. 825 unit, 129 browser. Arcs of 85, 83, 101 pixels and all 432 fault controls reproduced. Retire the old exception at integration in C1210. |
| C1205 | feat/w5/polar | APPROVE | 1 | 9220bf2. 872 unit, 129 browser. Zero arc hits and unchanged distant frames. Three alternating WebGL2 trials showed a 10–20% median rise. Native cost unknown. |
| A023 | feat/ops/handover-proofs | APPROVE | 1 | 754db74. 824 unit, 129 browser. Budget unchanged. C108 R3 kept its edits in tests and handoff. |
| I108 | feat/ops/warm-view | APPROVE | 3 | 6617058. 771 unit, 90 browser, six loss, fifteen response and tab cases. WebGPU 378–453 ms vs 1385–1610 R2. Thirty held frames matched. Two combined profiles gave 5/8, also 5/8 on d420757. Isolated three passed. First gesture still stalls WebKit with audio. |
| C1210 | feat/w10/strict-poles | APPROVE | 1 | 4594c57. 983 unit and 174 browser passes, 30 strict cases, 48 historical image splices and 120 individual ring cases rejected. Sub-threshold contrast and locations outside the patches remain open. |
| C108-R2 | feat/w8/hud | APPROVE | 3 | 2cd6348 HUD files only within I111, with 3749416 half-scale test changes. Both touch and gamepad passed. The old failed test limits are excluded. |
| C408-R2 | feat/w8/orbit | APPROVE | 3 | 3c581dd fixture only within I111. Ten profiles reproduced. f0cc24c remains the approved R3 lineage. |
| I111 | feat/ops/first-flight | APPROVE | 1 | b0bceae. 279 mapped files, 14 assembly files and all exclusions checked. 578 unit, nine sweep, 90 browser, 30 strict, 18 display and four lunar tests. Manual profiles 5/8, repeated alone 0/3 twice, also 0/3 on 6617058. Warm check passed separately. The change review accepts the inherited interruptions. Milestone verdicts and native gates remain separate. |
| M1 | feat/ops/orbit-evidence | APPROVE | 1 | b0bceae. Three backend sweeps, 509 rebases, zero terminal arcs. Controlled AU route. One Chromium flag combination produced white output. |
| M2 | feat/ops/orbit-evidence | APPROVE | 1 | b0bceae. Real system, 33 chart rows, 199 oracle cases and 100,000× on two engines. Hosted visual gaps for Sun, belt and giant moons. |
| M3 | feat/ops/orbit-evidence | APPROVE | 1 | b0bceae. Two hosted WebKit lunar captures under a real clock. Fuel remaining 2675 and 2672 kg. Short response window and hidden phone fuel. |
| M103 | feat/ops/orbit-evidence | APPROVE | 1 | d378cd8. Six gates including 578 unit, 90 browser. Evidence and independent hosted checks passed. Two missing Pi originals recovered and verified after review. |
| A050 | feat/ops/opus-reviewer | APPROVE | 1 | e73ebfa. Opus 5.5 high for remaining reviews of this game build. Prior verdicts stand. Fresh six checks and 90 browser tests passed. The original branch has no separate handoff. |
| A086 | feat/ops/ci-trigger-main | APPROVE | 1 | ca3246a04c49a3e57667f4a063533a6e09a88a48 on 2e57c499. Claude Opus 5.5 high, effort confirmed in launch. Only the Checks trigger mapping changed. Both detached gate runs passed with 578 unit, one skip, 90 browser, graphics and loopback HTTPS. Parser scratch workaround and initial error retained. Browser installation was a dry run. Existing topic refs still use their old workflow. Dispatch and PR paths checked statically. Tag review/A086. See artifacts/ops/opus-ci-trigger/ca3246a/ and artifacts/ops/ci-trigger-main/ca3246a/. |
| A084 | feat/ops/github-public-prep | REQUEST_CHANGES | 1 | e4fd77ad5f0da7150a14308a6e8a12460603c485 on 2e57c499. Opus 5.5 high. All six gates passed, 578 unit with one skip, 90 browser. Three majors covering Dependabot activation, availability of reporting and scope of MIT licensing. Check headers, install and browser setup, template and formatting. This version predates A086. Its push policy no longer describes main. Reviewer used no lead evidence. Lead log exists in artifacts/ops/github-public-prep/e4fd77a/ and a separate report in artifacts/ops/opus-view-resume/e4fd77a-A084-verdict.md. No change to visibility. |
| A084 | feat/ops/github-public-prep | APPROVE | 2 | 6740bf434db4b7e42c72b0fd3b9bbe56d1c66492 over ca3246a0. Opus 5.5 high. Cleared all three majors. Six gates 578 unit, one skip, 90 browser. Strict, graphics, local HTTPS, three isolated browser checks, matching host and reversed SHA comparisons, 43 faults. Introduce sfw for browser setup and format the note before public cutover. Owner advised separately of pre-existing repository settings and historical attribution. No change to visibility. artifacts/ops/opus-community/a084/VERDICT.md. |
| I181 | feat/ops/ci-boundary | APPROVE | 1 | 33bac4b672471f18b6b04cfd3f64b5ff38821f76 on 6740bf4. Opus 5.5 high selected. Zero findings. All 6, strict, graphics and loopback HTTPS. 11 exact, joined workflow, two notes. 257 shell cases offline, 24 altered inventories and 22 faults rejected plus 35 independent launcher cases. 9 transfers. Late driver distinguished, hidden, covered and absent input caught. Exact reciprocal build and 15 host negatives. Debug masking, short secret tails and narrow WebKit fuel remain limited. No claim on ca3246a job 152226924141. See artifacts/ops/opus-community/i181/VERDICT.md. |

### M4 R1 · whole release at 19f6b24f, base 33bac4b6

Independent Claude Opus 5.5 High, round one, feat/ops/m4-release. [Candidate](requests/M4-R1-1.md) and [playable stage](https://box-node-ddfc86e7aee22940-4173.on.boat.dev/).

- [M4-R1-6](requests/M4-R1-6.md) **REQUEST_CHANGES**. The guide refused stable contact at 14, 18 and 30 seconds of coasting, and after a five-tick roll at tick 20 before a hold at 700. All 600 quiet ticks passed in the coasting cases. The last solver sample overstated the number of loaded pads needed. Reviewed rotation, drag, heat, fuel, branches, instruments and controls. Install, build, format, lint, 1,500 unit passes with one skip, focused panel, audio and return entry tests passed. No full live landing by this reviewer. Check integrated captures, retry guidance and required sound gesture. W6 owns the correction and regressions.
- [M4-R1-2](requests/M4-R1-2.md) **APPROVE** for gameplay and visuals. Passed build, 1,500 unit tests plus one skip and 28 Chromium checks. Reviewed integrated hosted phone through cockpit, sunset, hover and restart. Reviewer’s desktop run timed out in Land at 15 minutes. Lead's 30-minute cap let it finish at 17 minutes. Update component images, cloud credit, initial exit and Rapier notices. Check the phone log and horizon.
- [M4-R1-4](requests/M4-R1-4.md) **APPROVE** with scope gap. Desktop journeys on both WebGL2 and WebGPU passed. Joined terrain passes six material checks yet is only used on Earth in play. Connect the existing terrain to other bodies before closing the milestone. Keep phone HUD footprint, dark horizon and real-device sharpness on record.
- [M4-R1-5](requests/M4-R1-5.md) **REQUEST_CHANGES**. A 4,096 px texture limit permits preparing and consuming the orbit but cannot load the 8,192 px maps. Desktop and phone completed on unrestricted software WebGL2. Cancellation, loss and retirement passed. Require a supported map path and regression. Handle asynchronous loan cleanup and include embedded notices.
- [M4-R1-7](requests/M4-R1-7.md) **APPROVE** for delivery and regressions. 327 E2E passed. Probe of 63a1f8fa against the identical hosted build passed. Full journeys passed on desktop and touch. Delivery reviewer also recommends compact maps, provenance and clearer forecast timeouts. No native performance claim.

### M4 round one completion • 19f6b24f • 16 December 2026

- M4-R1-1, independent Opus 5.5 High. Architecture APPROVE, main REQUEST_CHANGES.
  Three of 37 sampled openings refused stable support after coasting 180, 1620 or 1800 ticks.
  Verified the 4096 device issue too. Desktop and phone completion and six gates passed.
  Follow up on JS checking, guidance duplication, notices, earlier abort and terrain coverage.
- M4-R1-3, independent Opus 5.5 High. REQUEST_CHANGES. Refusals at 1098 and 1813
  of 24 starts plus the separate 1800 control. Water and grade protection held.
  Build, 1500 unit passes with one skip, lint and format passed. Both desktop runs
  exceeded the 15 minute total limit, the second after a successful hover.
  Reviewer disclosed sending five small scripts to Boat and returning one screenshot
  outside the transfer brief. No product changes. Review box stopped.
- Combined outcome on feat/ops/m4-release was three approvals and four requests for changes.
  The landing and device failures block this first revision. No approval was carried to the next pin.

## M4 round two · 16 December · e61516a09ca088b3a913c5ca609ca57fa19d98d7

Independent Opus 5.5 High verdicts received by 07:56 UTC.

- M4-R2-1 · APPROVE. Architecture and main. Both R1 defects closed including 16 more real starts, 4096 and 8192. 1532 unit and 327 browser passes, full phone flight passed. Extreme warp backoff and terrain readout follow in M5. Stopped recursive search reported.
- M4-R2-5 · APPROVE. R1 compact transfer and asynchronous loan cleanup closed. Both allocations capped and offered widths worked, no stale or repeated claim, public phone flight through restart and 30 hosted hashes. Software WebGL2. Disclosed Pi fetch with no head, working tree or index change, two scratch checks via command text.
- M4-R2-6 · APPROVE. 33/33 real landings, including ten on diagonal support. All launched. 32/32 predicted impacts on 119 low passes. Follow mean-radius guide and extreme-rail limit on a few low icy orbits. Fixed a reviewer lookup mistake. No copies back.
- M4-R2-7 · APPROVE. All six gates 1532 unit and 327 browser, local/public HTTPS in Chromium WebGPU, Chrome and WebKit, map tiers and graphics. Found missing bincode notice requiring correction before promotion. Disclosed unwrapped curl for source archives and discarded crate, no install.

M4-R2-7 found a confirmed missing credit. Revision 7fd98c9b
retains the runtime and adds the bincode and precautionary Rust notices,
CI verification, HTTP assertions and reference archive hashes. The new
candidate requires its own review before promotion.

- M4-R2-2 · APPROVE gameplay, visuals and main on e61516a0. All 39 hosted files
  matched. Desktop reached powered hover in 18.2 minutes. Both map sizes
  passed. Follow up on relief clearance, warp cost, HUD area and the horizon.
  The review included a Pi fetch without a change of branch or files.
- M4-R2-4 · APPROVE in terrain scope on e61516a0. The reviewer measured 28
  successful flights and lava in 99 of 600 systems. The local phone run
  passed. A preview lock stopped the initial concurrent tests. Desktop
  completion was unknown after expiry. Three stills were cropped on the Pi
  in the review scratchpad outside the execution brief.
- M4-R3-7 · BLOCK on 7fd98c9b for missing independent execution evidence.
  The exact checked tree closed the bincode finding in source. The session
  stalled after install and the VM stopped on schedule. Resume returned
  machine_not_running to the reviewer. No defect or code change requested.
  The reviewer ran one text comparison in a Pi scratch directory.
  M4-R3-7b repeats the missing checks under a new finite assignment.

### M4 review closure · 16 December 2026

- M4-R2-3 · APPROVE on e61516a0. The delayed contact review confirmed
  12/12 successful flights including the three reported coast failures,
  powered departure in 88 ticks, a phone run and refusals on unsafe ground.
  The first desktop run timed out. Its retry outlived the lease. This
  completed seven independent round-two approvals, with a missing bincode
  credit to fix before promotion.
- M4-R3-7b · APPROVE on 7fd98c9bdff176f416e1890d1fb777dc6838c9ea.
  Independent replacement closed the execution block in M4-R3-7.
  Fresh build, format, lint, type check, notice verifier, 1,532 unit
  passes and one skip, six HTTP and 15 credit checks plus three-engine
  local HTTPS passed. The served MIT text names bincode and Ty Overby.
  All 84 archives appear in the notice. This does not reconstruct the
  publisher's missing lockfile or determine every linked crate.
- M4-R3-1 · APPROVE for architecture, gameplay, visual quality and main
  on the same SHA, conditional on the lead's six checks and hosted match.
  Only the licence differed in two builds after accounting for embedded
  revision and derived asset names. The phone flight passed in 6.4 minutes.
  Build, notices, format, lint, 1,532 unit passes and one skip, 6 HTTP,
  30 focused browser checks and local HTTPS passed. The initial session
  was interrupted, the lease expired and the lead resumed it. The reviewer
  used scratch files on the Pi and sent one Boat script as command text.
  The sunset ledge and softness of the software tier remain visible.
- Lead · all six passed on this clean release on bx_myeykjbm, including
  327/327 end-to-end. Both strict TypeScript checks, HTTPS, release files,
  graphics, controls, sound, maps and notices passed. The public HTTPS
  release matched an independent build. The full desktop journey passed.
  Fast-forwarded main from 33bac4b6, tagged review/M4-R3-1 and confirmed
  the remote object. Independent reviewers used Opus 5.5 High.

## December 16, 2026 · M5-R1 · Cleared for main

Branch `feat/ops/m5-release`, one round. All seven independent Claude Opus 5.5 High reviewers signed off on
`4cc0372a387503c111174bea3b03befe1a33c7eb` over `7fd98c9bdff176f416e1890d1fb777dc6838c9ea`.
Full signed responses are retained with the review sessions. The findings below
include the first failed attempts. The reviewers worked from distinct detached
clones on the sandboxes listed in the requests.

- [M5-R1-1 · Architecture and readiness for main](requests/M5-R1-1.md) APPROVE overall architecture and main. 330 e2e, 1,567 unit + 1 skipped, 39 files same hosted, navigation, voyage, formation, renderer and notices. 85 paid destinations safe, fast terrain replay and companion coast checked. Minor impact message order, shared colour and region definitions. Probe expected wrong block after arrival.
- [M5-R1-2 · Gameplay and visual milestone](requests/M5-R1-2.md) APPROVE gameplay, visuals and main conditional on six gates (passed). Hosted desktop 2.6m and phone 2.2m, four navigation and 29 focus specs, 10 layouts, 14 stills. Thirteen harness failures inside user namespace only, all pass native shell. Clarify mixed AU/Tm, destination framing, region list and Galaxy emphasis in M7. Five Pi scratch scripts removed, Pi Node one-liners formatted Boat output against brief. No product code ran locally.
- [M5-R1-3 · Catalogue, generation and determinism](requests/M5-R1-3.md) APPROVE. Rebuilt 4,049 HYG records byte-for-byte and checked coordinates. Canonical probes in three engines and 1,777 arrivals passed. Slow desktop missed cooldown twice, phone and separate drive checks passed. Lead's full desktop tests passed locally and hosted. Neighbourhood probe requires extra 7b233a2d fixture, unclear wording on unavailable stars. Empty Pi scratch file removed. HYG/Git network reads outside registry coverage.
- [M5-R1-4 · Binary flight and orbital mechanics](requests/M5-R1-4.md) APPROVE. 18 pairs among 51 systems, four seeds and epochs, orbital accuracy, A→B→A and restore, six terrain objects, 382 focused and desktop player trip. No blocker. High warp may drop to 1× near low terrain. Long companion approaches can exceed a one-year forecast. Warp omits far tides at ≥1000×. Three plain pnpm exec vitest invocations used installed binaries after frozen sfw install. VM logs ~/r4-*.log.
- [M5-R1-5 · Jump, cost, saves and discovery](requests/M5-R1-5.md) APPROVE travel, save, debit, discovery. 544 generated systems including 121 pairs. 204 focused tests plus local and hosted desktop and phone pass. A real paid M4 save loaded, visited and overwritten as Rev 2. Minor vague jump failure reason and journey timeout margin. Once used plain pnpm exec on installed Vitest after sfw install.
- [M5-R1-6 · Controls, rendering and resource use](requests/M5-R1-6.md) APPROVE. Uninterrupted and cancelled atlas, 24 open/close cycles with worker counts recovered, 11 sizes, 175 unit, 12 Chromium and four navigation passes. Immediate Esc Esc G before paint can leave a closed native dialog in flight. G restores. Correction assigned for M6. 320×568 action controls scroll. WebKit probes on 4190 timed out then passed on 4173.
- [M5-R1-7 · Release, CI, hosting and regression](requests/M5-R1-7.md) APPROVE distribution and integration. Six checks including all 330 e2e, TLS, graphics, credit verification, navigation, four canonical probes after retrieving the historical comparison. All 39 hosted files identical, release 10.82 MB uncompressed. Recommend raising 20 min CI limit. Read stage headers, run status and two receipts from Pi outside assigned scope.

I checked the workflow on the reviewed commit. The overall CI timeout is
already 50 minutes. Only firewall startup has a separate three-minute limit.
The 20-minute figure in R1-7 does not apply. Catalogue comparisons will
include the historical sources in M6, and I moved the drive check before
the first full-frame readback to preserve the advertised real-time window.

The lead ran the frozen install, format, lint, unit tests (1,567 passed and
one skipped), production build, 330 end-to-end checks (13.4 minutes),
type checks, notices, graphics, local HTTPS, navigation, canonical and
complete local and hosted desktop and touch journeys. Each mandatory
gate passed. All 39 public files matched the separate build. See
`~/m5-gates1-4cc0372a-logs` on bx_mpxzr7yd and
`~/m5-public-check1-4cc0372a-logs` on bx_myeykjbm. Receipts and eight
original images are in ignored `artifacts/ops/m5-live-4cc0372a`. All eight
were inspected. No native device performance conclusion follows from
software rendering. The main ref and review/M5-R1-1 tag both resolved
to the reviewed object after the atomic update.

## M7-G008-1 · Bake controller

Claude Opus 5.5 High REQUEST_CHANGES before use at c6ba24a2.
The seven isolated tests passed on bx_c6syq6tv. Budget and deletion
probes were sound, including a lost creation reply. One ad hoc probe
misclassified a late recovery. A non-interactive SSH shell might not
find nvcc and the rehearsal substituted the compiler command itself.
The lead now sets the toolkit path on every shell, verifies discovery in
staging and exercises an actual executable in a stand-in toolkit on
Boat. The three CUDA sources, verifiers, reservation and ledger are
unchanged. No paid action taken during this review.

## December 16, 2026 · M7-G008-2 · APPROVE

[Compiler discovery and export recheck](requests/M7-G008-2.md).
Independent Claude Opus 5.5 High approved `bf99aff0f5be09d11d6bb03c7878ae725e189cab`
on `feat/ops/working-flight` for one supervised offline job. G008-1's
compiler objection closed. This approval covers the reviewed controller
only. The old controller failed with the new fixture. All seven isolated
checks passed on bx_c6syq6tv. Both shells found a versioned toolkit.
Missing compiler, wrong device, truncated data and changed bytes failed
closed. No live operation by the reviewer. Exact stop verified at 19:08 UTC.

The lead used the pinned input on one RTX 4090. Live checks returned
$9.7146922888 of prepaid credit, $0.89/hour and no active Pod before
creation. Temporary 20 GB container, no external volume, automatic stop
19:21:43 UTC, restarts disabled. Creation at 19:09:43 UTC, deletion verified
at 19:10:32 UTC, empty active list afterwards. A $0.26 reservation stays
open pending matching bills. Private `188b9b95` carries the three original
outputs with the provenance and inventory entries. Boat then verified all
three files independently and compared them to newly compiled CPU output.
No hardware browser performance is inferred from the bake.

## December 16 · M6 campaign and lunar orbit

All reviewers used Claude Opus 5.5 High. Round one examined
`139fb73cf9cb7cb5aa0b61d281780d2840681b6e` over the M5 release `4cc0372a`.

- [M6-R1-1 · Whole-game architecture and readiness for main](requests/M6-R1-1.md) REQUEST_CHANGES · architecture approved. 330/333 e2e, invisible empty reminder rect rejected the armed witness across all engines. Isolated CSS fix passed three browsers and landscape. Full local Moon and both campaign journeys passed. Immediate Escape can precede menu paint. Two additional diagnostic servers and Pi formatting of Boat JSON disclosed.
- [M6-R1-2 · Gameplay and visual release](requests/M6-R1-2.md) APPROVE · two hosted journeys, cancelled jumps, HUD and controls, 335 tests pass. Sandbox screenshot exceeded 30s twice in optional route. Did not see invisible Add burn before arming. Tight 10s window, long digits and Low avatar quality.
- [M6-R1-3 · Moon flight and orbital dynamics](requests/M6-R1-3.md) REQUEST_CHANGES · Orbit Add burn near 1.05:1 and missing grips. Paid four-burn WebKit course passed in 8.8 min, 297.16 km periapsis, 14 valid variants plus the correct late refusal and 664 focused checks.
- [M6-R1-4 · Campaign, ownership and saves](requests/M6-R1-4.md) APPROVE · cancellation, immediate retry, fare and purchases, M5 migration and corrupted save recovery passed. One slow standalone capture, full-precision T+ and a single missed G before focus. Pi scratch remained, one unwrapped invocation of installed Vitest, read 100 encoded screenshot characters and stopped.
- [M6-R1-5 · Teaching, journal and controls](requests/M6-R1-5.md) APPROVE · 4 guide, 4 field journal, 10 lesson, WebKit held and all 15 6.85–9.02% opening masks passed. Consider earlier course wording, small T+ field and disclosure of unmeasured transient scan. Broad five-line ps then narrow filters. No credential exposure.
- [M6-R1-6 · Sound, compact HUD and lifecycle](requests/M6-R1-6.md) APPROVE · safe controls, consent and recovery. Desktop timing flake at ~2 fps, hybrid mouse/touch sound tap can be lost, 568×320 scan 15.25%, 480×320 entry 15.28% and scan 16.64%, precise T+. Direct installed Playwright with no package acquisition.
- [M6-R1-7 · Delivery, host and regressions](requests/M6-R1-7.md) REQUEST_CHANGES · unreadable enabled Add burn and missing slider handles, failed all three transfers witnesses. All 39 hosted assets, cross-browser canonical checks, both hosted routes and all three lunar projects passed. One ECONNRESET then two successful host checks, Pi header and CI status.

The lead withheld this revision. The normal CSS theme had moved from
`--gold` to `--accent`, leaving text on a transparent button. The HUD also
added an empty inline element. This produced the observer failure in
all three browsers while the actual burn remained functional.

### Round two · `f4e51e6707ff4cd54efaa1cf8fccbed67b16926b`

The correction changes only two stylesheets and a new regression test.
Reviewers checked this exact revision. Round-one approvals are recorded
only against the original revision.

- [M6-R2-1 · Whole-game architecture and readiness for main](requests/M6-R2-1.md) APPROVE architecture and main. Both R1 objections closed. 9 colour and transfer, 2 drafts and 3 readout cases passed. Optional destination captures stalled twice only with Playwright clock. Four variants, one arrival and correct fare and resources in all. Preserve first screenshot error and return to real time.
- [M6-R2-2 · Gameplay and visual release](requests/M6-R2-2.md) APPROVE gameplay, visual and integration. Hosted phone in 3.6m, both reminder states, 9 palette and witness, 2 compact readouts, one draft and 1,605 unit checks passed. 568×320 temporary scan 15.13%, old stills and brown Close-up. Separate typecheck exit unavailable.
- [M6-R2-3 · Moon flight and orbital dynamics](requests/M6-R2-3.md) APPROVE · both old failures reproduced vs R1. R2 9/9 controls and 2/2 drafts, 6 lunar and 1605 unit passed. Contrast at least 7.90 and 8.44, committed 10 m/s and separately aborted 12 m/s. Caption pre-R2 stills, readable lesson em colour.
- [M6-R2-6 · Sound, compact HUD and lifecycle](requests/M6-R2-6.md) APPROVE. 9 palette and transfer cases, all 3 readout profiles, 8 compact and paused, 3 flight sound, scan and cancel at three sizes passed. Guidance hit a reviewer cap after four layouts, including the last Enable and Abort steps left untested. Lesson accent is readable, short views and hybrid sound to address.
- [M6-R2-7 · Delivery, host and regressions](requests/M6-R2-7.md) APPROVE main. 339/339 without retries in 14.9m, 9 focused, both draft journeys, 1,605 unit, catalogue depth one, all hosted files match. Earlier launcher lacked sfw PATH, stopped before executing and restored environment. Stale evidence and minor colour/scroll notes.

The lead repeated format, lint, type checking, build, the unit suite
(1,605 passed and one skipped) and all 339 browser cases in 13.8 min,
plus notices, the graphics check and local HTTPS. The separate public
check compared the release against the new build. The hosted phone
journey passed on the first attempt. A Flight journal click exceeded
15 seconds on desktop. The unchanged retry passed, as did the follow-up
cancellation and field journal tests. Selected exact-build public receipts
and frames, including both planner palettes, accompany M7. All
rendering measurements in these reviews used software graphics.

## December 16 · M6 R3

[Architecture](requests/M6-R3-1.md) and [gameplay and visual](requests/M6-R3-2.md)
independently approved the content of `74a1efb2` and withheld permission
to push that history to main. Both Claude Opus 5.5 High reviewers confirmed
the 39 release files, passed all nine colour and transfer cases and found
the old private identities in 23 commits after M5. A corrected tip alone
would bring those identities to main. The standard still cuts off part of
a scrolled status line. The wording in the evidence legend overstated
the browser and contrast assertions.

The lead abandoned that promotion. Existing private refs remain unchanged.
The new candidate `61f4349b8c2228fc31db8242ff590e150ddf2926` has exactly
one commit above M5 with public noreply identities. It retains the R3 tree
except for the clarified evidence legend. No account setting was changed.
No rewrite or force push is needed. The private working branches and the
pre-existing records in main still need attention before a public cutover.

## December 16 · M6 R4

After GH007 the candidate became a single direct descendant of M5.
The earlier feature commits remain private and outside the release.
The new author and committer use a public noreply address. The only
file changed from R3 is the [legend](../docs/evidence/m6-live/README.md).
The application and tests are identical to approved R2.

[M6-R4-1](requests/M6-R4-1.md), independent Opus 5.5 High, APPROVE for
architecture and main on passing final gates at
`61f4349b8c2228fc31db8242ff590e150ddf2926`. Confirmed ancestry, both
identities, tracked text, legend, both stills and the hosted match of all
39 files on bx_hd6389gq. Older addresses already on main remain a private
history matter before any public transition. A scrolled status line
can clip below the header. No hardware timing claim.

[M6-R4-2](requests/M6-R4-2.md), independent Opus 5.5 High, APPROVE for
gameplay, visuals and main at the same commit. Both palettes matched
the supplied images. On bx_9a544dke build and all nine planner and
transfer checks passed. All 39 hosted files matched. Checked both
identities and confirmed bundle equivalence after accounting for the
build ID. No new objection. Both reviewers require the six checks
and both hosted journeys to pass before fast-forwarding.

## December 16 · M7 release review

Seven independent Claude Opus 5.5 High reviewers approved
`1a9cccca02c969981b4e6d7525d6a39817026805` over M6.
The [coordination branch](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/reviews/LOG.md)
also records the gate receipts and rollout.

[M7-R1-3](requests/M7-R1-3.md) · Claude Opus 5.5 High · Black hole lensing, disc physics and stellar views

APPROVE. Both local tours and 43 tests passed, 4 owner cases passed
with 2 skips. Independent tracer found 0.114% false bright and 0.004%
false dark pixels. Three baked files reproduced byte for byte. A
nearly edge-on Jupiter ring flickers as 11–16 dots and the disc
caption should disclose enhanced colour. Some cloud shear looks
stylised. Reviewer briefly stored and deleted Pi scratch scripts and
used installed ESLint without sfw. No package fetched.

[M7-R1-1](requests/M7-R1-1.md) · Claude Opus 5.5 High · Whole-game architecture, safety and readiness for main

APPROVE architecture and main on 1a9cccca with lead's exact 342/342
gate. His 43.3 min run passed 331 with 11 Chromium and Chrome timeouts
on bx_hd6389gq, all seven paths green in both when isolated. The
comparable M6 paths were also slow. All static gates, 1,642 tests,
asset identity, 24 retirements, four complete tours, keyboard, pause
and recovery passed. Timing and CI margin, cockpit contrast and
Observatory pacing remain follow-ups. Used unwrapped installed Vite on
the M6 comparison only. Logs at ~/m7logs with first-results and
e2e.log. Native and sound assessment open. Signed 21:14 UTC.

[M7-R1-2](requests/M7-R1-2.md) · Claude Opus 5.5 High · Hosted gameplay, visual direction and accessibility

APPROVE for play, visuals and main. Both hosted tours and post-return
burns passed. At six sizes all eight views kept controls clear. Unit
1642 passed, two skipped. Deck and pilot passed, owner four passed
with two skips. Desktop pinch zoomed the page, a pixel pattern was
visible at the ringed terminator, bright alloy weakened a few HUD
readings and H failed under Caps Lock. Suggested clearer pulsar
wording. Deleted brief Pi helper scripts. Software only.

[M7-R1-4](requests/M7-R1-4.md) · Claude Opus 5.5 High · Orbit, ground, spacecraft and the three GPU assets

APPROVE. Both full M4 flights, four WebGPU sunset times, forged
fallback, 1,642 unit checks with two skips and exact reproduction of
all three bakes passed. Unthrottled Low lost the optional craft finish
in 3/6 visits after an upload denial and 8/8 paced openings missed the
frame cap at 1,098,512 bytes. Investigate both before M8. Warm limb
transition and cockpit contrast are visible. Used installed Vitest
without sfw.

[M7-R1-5](requests/M7-R1-5.md) · Claude Opus 5.5 High · Seeded worlds, nebula and deterministic sky

APPROVE. 1,642 unit tests passed with two skips, both Observatory
routes and four owner cases passed with two skips. Sensor records
reproduced across voyages, ring radius, locking, 34.1 K rogue view and
visible light checked. Disclose illustrative filaments and smooth the
ringed terminator. WebGL2 desktop capture stalled twice, also
reproduced on M6. One local server overlap was discarded and repeated
alone. The lead took eight original frames for separate visual
inspection.

[M7-R1-6](requests/M7-R1-6.md) · Claude Opus 5.5 High · Sound, settings, PNG export, controls and lifecycle

APPROVE. 1,642 unit cases passed with two skips, four release suites
gave 16 passes and two skips. Two graphics paths produced native-size
clean PNGs. Interruption, sound consent, controls and disposal were
sound. A very early capture can time out on software graphics, a retry
succeeded. Heap rose from 14.52 MB to 16.07 MB despite all 12 closed
decks being collected. Caps Lock H fails. A first probe overlapped a
stale server, all suites repeated cleanly. The older sound rerun was
incomplete.

[M7-R1-7](requests/M7-R1-7.md) · Claude Opus 5.5 High · Delivery, release budget, licensing and CI

APPROVE. Full 342-case gate passed first try in 20.0 minutes. All 55
files and three bakes matched. Both hosted journeys and 14 local
checks passed. Eight cycles retired graphics and object URLs. The
older G008 rehearsal needs an off-branch commit, fixed-name files
re-fetch, the ray table needs a deadline and PROGRESS needs the URL.
Measure peak memory of the second GPU device on phones. Some cockpit
labels cross bright struts.

M7 reached main at 21:14 UTC with tag review/M7-R1-1. The lead
and review 7 each passed all 342 browser tests. Review 1 recorded
11 timeouts, with every affected case passing on its own. Both
hosted tours passed and the independently built files matched.
The promotion did not certify native performance.

## M8 first review · 16 December 2026

The architecture review was still open at assembly. The
[coordination log](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/reviews/LOG.md)
records further decisions as they arrive. These signed decision
summaries cover
f6f7ebf84336da31104d1f6eace2ebc7b92e814c
over 1a9cccca02c969981b4e6d7525d6a39817026805. One request for changes prevents promotion.
The [corrective handoff](../tasks/ops/m8-release/HANDOFF.md) records the
updated checks. All ten hardware requirements remain open.

[M8-R1-2](requests/M8-R1-2.md) · Claude Opus 5.5 High · Gameplay, accessibility and visual release

APPROVE gameplay, visuals and integration subject to the six lead
gates and exact hosted tours. No final hardware acceptance. All 1706
units with two skips, setup and static checks, 11 mixed input cases
(one skip), 12 planner, 2 telescope, phone manual and tour, 2 contrast
and 2 compact HUD checks passed. Peak was 14.704% at 480×320. Five
profiles passed blur, repeat telescope, draft and layout checks. Soft
lunar surface and ring-like craters, blocky Slow ship and dark shadow,
busy short view, long T+ decimals and loss of unsaved burns on reload.
Software heap and terrain failures remain on record. Two draft probe
mistakes corrected. Partial host comparison. Logs on bx_9a544dke in
~/m8r1-2-out. Signed Claude Opus 5.5 High at 22:04 UTC.

[M8-R1-3](requests/M8-R1-3.md) · Claude Opus 5.5 High · Timing, workload and score integrity

REQUEST_CHANGES for main. No device acceptance. The 405-frame WebGL2
route had 33 LOD changes. Frame 66 after the near material replacement
blocked 7824 ms at L6, outside the three-frame windows. Inserting 60,
400 or 950 ms there gave false passes even in the release reader.
Include every measured interval, submission and observed long task.
Update the protocol and add a regression. All 1706 units passed with
two skips. Build, format, lint, notices, desktop and touch labs,
hosted tours and delayed WebGPU and WebGL2 observations passed.
Missing timings, mismatched reports and interruptions were rejected.
Check for coarse heap minima and inspect the worst intervals on
high-refresh displays. Software heap failures remain open. Logs on
bx_98xztec5 in ~/m8r1-3-out. Signed Claude Opus 5.5 High at 22:02 UTC.

[M8-R1-4](requests/M8-R1-4.md) · Claude Opus 5.5 High · Terrain, rendering, sky and memory

APPROVE integration. Final M8 acceptance open. After the interruption
a fresh reviewer checked the first logs including the initial PATH
failure and the 1,706 passes, two skips. 406 valid lunar frames
reached level 18, 10 m, complete draw coverage with zero retirement
counts. Earth Return held 120 ticks and climbed to 5.005 m after
sunset. Approximately 269,000 flight steps and 96 sky plans agreed
with M7. Both hosted tours passed and all 58 files matched. Software
timing missed at 32/33 crossings including 4.17 s at frame 27 and also
stalled 6.52 s at frame 67 away from a crossing. Unscored memory
snapshots show substantial compiled code growth, no identified
game-object leak and about 170 KB unexplained in the second interval.
Watch the 15 s ray deadline on slow links, soft near ground and
shadow. No full e2e or native pass. Logs on bx_mpxzr7yd in
~/m8r1-4-out and ~/m8r1-4b-out. Signed Claude Opus 5.5 High at 22:16
UTC.

[M8-R1-5](requests/M8-R1-5.md) · Claude Opus 5.5 High · Reports, browser self-test and privacy

APPROVE for main only. All ten native checks open. Types, lint,
format, build, notices, 1706 units and two skips, 55 browser fixtures,
two lab flights, two hosted tours and 58 file comparisons passed. No
automatic uploads, storage or off-origin requests. Re-imported 1200
simulated sessions and refused 13 invalid inputs. Software WebKit
stalls on manual first use of standalone flight audio (about 1.85 s),
timing out the lab. Disabling audio completed the checklist. Keep it
silent. Interrupted reports stay unresolved even alongside good
passes. Watch exact 60 Hz classification and duplicate packet imports.
Software heap and terrain misses stand. Logs on bx_pdh3zfwq in
~/m8r1-5-logs. Signed Claude Opus 5.5 High, 21:57 UTC.

[M8-R1-6](requests/M8-R1-6.md) · Claude Opus 5.5 High · Flight safety, controls, audio and endurance

APPROVE integration subject to lead gates. Withhold native acceptance.
1,706 unit tests, 2 skips, 11 controls, one skip and 3 sound checks.
58 hosted files match. Held thrust, rapid Escape, touch cancel and
silent pause worked. Five flight routes matched M7 over 54,000 steps.
A 1,200-sample diagnostic following three visits and 90 s of warm-up
failed its first ten minutes (+4.57%, +0.642%/min). The next ten
(-0.40%, -0.102%/min) cannot substitute. In separate unscored forced
snapshots from visits 3 to 13, compiled code increased 1,407,216 bytes
and other non-native heap rose 27,620 bytes. 43 of 44 contexts
retired. Check iPhone sound manually and keep the warm-up risk
explicit. Two unfocused mouse probes invalid. Software only. Logs on
bx_dj3pbwp5 in ~/m8r1-6-out. Signed Claude Opus 5.5 High at 22:13 UTC.

[M8-R1-7](requests/M8-R1-7.md) · Claude Opus 5.5 High · Delivery, CI, licensing and regression

APPROVE for main. Withhold final native acceptance. All six gates
passed including 345 browser cases without retries in 15.3 min and
1,706 units with two skips. Confirmed 58 hosted files, both tours, 22
Firefox and Edge lab cases and all five cold wire totals
independently, at most 3,474,754 B and 3.14 s. HTTPS, notices, bakes
and sealed software controls passed. The lab sent only GET requests
with no storage. Missing OUT stopped the first revisit test, the
corrected invocation passed. New CI browser installation still needs a
real runner. Add selected regression coverage. Busy but legible short
cockpit and soft ground. Software heap growth unresolved. All ten
device results open. Reviewer used a temporary text log in Pi shared
memory and removed it. Evidence in ~/m8r1-7-logs on bx_v9qxbafs.
Signed 21:55 UTC.

[AP-R1](requests/AP-R1.md) · Claude Opus 5.5 High · Autopilot

APPROVE. Typecheck, lint, format and build passed. Vitest 221 files,
2,093 passed with two skips. Chromium autopilot, autopilot HUD and
flight-access specs 12/12 in 3.5 min. Five own probes passed: low fuel,
25 seeded engage and takeover rounds, orbit chart mid-burn, Moon hover
with the dialog and heavy quotes during braking (lowest 250.004 m, no
contact), and a two-burn plan. No warp past a burn and no per-tick
allocation in steering. Polish: refusal Δv differs from the totals row;
the chart shows the computer's burn as the plan. Evidence ~/rv on
bx_4b8hrrcp. Signed 00:52 UTC.

Lead follow-up: the refusal now says "available after margins", and
Execute in the chart explains that the autopilot is flying that burn.

AP council · Gemini 4 Neon High, Claude Fable 5.2 High, GPT 6.3 Astra High · Autopilot

The owner asked for a council until each gives 9.5 out of 10. Each round was
three fresh, independent, read-only reviews of one frozen snapshot, each with its own
worktree and Boat sandbox. Findings were fixed before the next round, or listed as
limits in the [handoff](../tasks/ops/autopilot/HANDOFF.md). The owner ended it with
round 13. Neon and Fable had reached 9.5 by then, Astra had not.

| Round | Neon | Fable | Astra | Main findings |
| --- | --- | --- | --- | --- |
| 1 | 8.6 | 9.0 | 8.0 | Browsing targets cancelled a running program, hover fuel and climb, quotes over budget |
| 2 | 9.0 | 9.0 | 8.8 | Highest ground ignored, reserve missing from a plan's total |
| 3 | 9.5 | 9.3 | 8.9 | Short steering taps missed, impact check stopped early |
| 4 | 9.0 | 9.5 | 8.7 | Burn plan checked as impulses, not looked at again in each new sphere |
| 5 | 9.2 | 9.4 | 8.9 | Burns unchecked between ignition and cutoff, direction of the plane match |
| 6 | 9.5 | 9.4 | 9.0 | Climb insertion fuel, capture quotes |
| 7 | 9.0 | 9.2 | 9.3 | Descent aborted at Tethys, partial burn edits, rescue past apoapsis |
| 8 | no score | 9.6 | 8.5 | Departure arc could meet the ground, switched departure. Neon ran out of quota |
| 9 | 9.0 | 9.4 | 8.9 | Arrivals on receding paths, obstructed waits |
| 10 | 9.2 | 9.0 | 8.7 | Tides during coasts with warp capped |
| 11 | 8.8 | 9.3 | 9.1 | Slow escapes, tidal waits, arrivals with warp capped |
| 12 | 9.5 | 9.4 | 9.3 | Hover quote, escape advice, Moon's pull just outside its sphere |
| 13 | 9.6 | 9.5 | 9.2 | Io to Europa on the least fuel could not capture, return to a moon just left |

Round 13's findings were fixed afterwards and checked by the lead, not scored
again. Quotes now count the pull of the target, and of a moon just left, as far
out as the flight feels it. Io to Europa with 2,010 m/s is refused up front.
Between moons 140 m/s is set aside for corrections instead of 120.

On the final code: typecheck, lint, format and build passed. Vitest 220 files,
2,118 passed with two skips. Full Chromium suite 120/120. Probes through the real
flight, none of which touched the ground:

- 400 flights on 20 routes from the least fuel a quote accepts, whole or taken up
  again beside the body just left: 263 ended as quoted, 137 refused.
- 128 flights between moons over eight dates: all in orbit, within 10 km of the
  quoted height.
- 1,323 older starts (leaving moons, slow escapes, resumed, solar and capped
  flights), flown or refused. Off their quote: two that met Callisto on the way
  down, and six with nearly empty tanks and warp held at 100×. One of those six
  used 40 m/s more than its quote. Four passed their moon again on the way and
  still ended within 1% of the quoted orbit.
  Twelve that drift in to a planet arrived early, as "in up to" says.

## Flight performance · 19 December 2026

- **G012 · APPROVE, round 1.** Opus 5.5 High verified the sealed pair
  `2ef2c835`, manifest `9fc30b34` and controller `086855a4` on
  `bx_er5rrj44`. Both clean rebuilds matched and all twelve offline
  controller tests passed. The shorter outer timeout can lose diagnostic
  evidence in a hang. The job still fails closed. Check the live price,
  match drivers and backends, count only intervals with work, verify
  the Observatory separately and reconcile the full bill.
- **P50-2 · REQUEST_CHANGES, round 1.** On `04c408be`, one long GPU
  stall could permanently halve presentation throughput at 60 or
  120 Hz. Declined draws could also fill the queue without a guaranteed
  GL flush. The reviewer reproduced both in simulations on `bx_eshz6v5f`.
  No material issue with the shell cull, weather, stars, belt, depth
  resolve or metered uploads.
- **P50-1 · APPROVE, round 1.** On `bx_g4w7khmr` the independent reviewer
  matched `04c408be` to the baseline across 48,980 forecasts, 225,031
  solver advances, 2,104 transfer quotes, six journeys and 268 action
  sessions. All 743 targeted tests and the app type check passed. High
  eccentricity can still require the general solver. Keep the fixed orbit
  and terrain assumptions in mind if the model changes.
- **P50-3 · APPROVE, round 1.** On `bx_c9tdrg2w` all 490 focused tests
  and three type checks passed. Eight 700-step terrain sequences,
  240,000 heights, about three million density evaluations, two galaxy
  charts and 432 ordered fields matched the baseline. Two rejections in
  the reviewer's first harness disappeared after it observed all of its
  own promises. The verdict covers correctness, excluding art direction
  and speed claims.
- **P50-1b · APPROVE on `b9b6b116` for the runtime.** 551 targeted tests
  passed on `bx_fq5zmgak`. Resampling preserved the paused state,
  consent and execution guards. The reviewer found a timing error in the
  broad flight harness. It measured from a listener installed after
  Apply's handler. Use capture for all actions and observe the enabled
  button directly. Drop next-callback timing, which depends on the phase
  of the event loop.
- **P50-2b · APPROVE on `b9b6b116`.** Both blocking queue findings
  resolved, 2,172 tests passed, two skipped on `bx_xp4tm9ks`. The reviewer
  verified storage, delayed fill and release. Two coarse simulations
  and 25 variable-cost cases in the fine sweep still had slow recovery.
  Follow up on elapsed wait time, repeat images on a clean stamped
  build and measure hardware again.
- **P50-final · APPROVE on `d870691f`.** On `bx_xzu4u2vu`, Opus 5.5
  High ran 2,175 tests with two skips, checked the production build
  and compared both graphics backends over 8,640 simulated workloads.
  The old queue triggered 776 recovery flags, the new one 24. All 24
  involved 40% variation in GPU work, recovered depth three and retained
  at least 85% throughput. At 70 and 105 ms per draw, the new queue can
  increase throughput and also latency relative to `b9b6b116`. Include
  p95 completion and thrust measurements. The reviewer verified the two
  measurement fixes, chart guards, quote validity and consent. A button
  can become enabled before a physical screen reflects the change.
- **G013 · APPROVE for one supervised comparison.** The same review
  rebuilt both sites and the full 255,930,066-byte archive identically.
  It covered archive `0d08774e`, manifest `35356827` and controller
  `6fd13aef`. Twelve isolated tests passed. Both payloads rejected a
  missing driver. Nine scenario tests kept time for shutdown, and a hung
  profiler left a receipt inside the outer timeout. A slow startup or
  transport failure can still cost a partial run. Keep the audit, live
  pricing and settlement conditions. Report this as one ordered pair.

The reviewer also reported that a Pi shell wildcard matched 13 other
sessions' scratch helpers. It ran `chmod +x` on them and started one
helper, stopped while awaiting input. The lead found earlier executable
mode commands for all 13, unchanged content timestamps and private
parent directories. The other sandbox was already stopped on December 16.
The review sandbox was confirmed stopped. No restoration was attempted.

- **P50-final recheck · APPROVE on `a21004c4`.** After the lead
  reproduced the delayed catalogue failure, the same reviewer verified
  the retry on `bx_597t4ks4`. All 72 combinations of preset, star count,
  arrival order and viewport passed the upload budget. The new phone
  assertion checks actual submission before readiness. All 2,175 active
  tests passed and two were skipped. The test viewport alone could
  reproduce the staged cockpit but omitted part of the chase load.
  The lead traced the production renderer. On the failing revision the
  chase needed 870,840 bytes of spacecraft geometry, a 65,536-byte star
  order and 262,144 bytes of cloud texture, exceeding the allowance.
  Finishing the cockpit first moved the cloud texture out of that pass.
  The original three failures, successful fixed trace and stock phone
  tests are retained. Future large additions still need the budget test.
- **G013 recheck · APPROVE for the replacement pair.** The same reviewer
  confirmed the full `6a5e1fbd` archive, `a76b6a3d` manifest and `578efe6c`
  controller. Fresh builds reproduced the archive exactly. Two expansions
  matched. All twelve isolated tests and the two sets of refusal checks
  passed. This replaces the previous approval before any paid run of
  G013. The billing, price, one-attempt and reporting conditions stand.

- **P50-final recheck · APPROVE on `c9b0e492`.** The same reviewer on
  `bx_4dfgnnw5` compared 3.2 million translations over 400,000 frame
  trees. All matched, including signed zeros, aliased outputs, invalid
  inputs and cancellation. All 24 ancestry failures preserved the output.
  Three injected faults were detected. The 224 unit files passed, with
  2,177 tests run and two skipped. Complete transfer medians improved
  by 1.20×, 1.38×, 1.33× and 1.16× for Moon, Mars, Venus and the return
  to Earth. All 28 pairs improved. Restoring the prior frame routine
  reproduced the slowdown in all seven Moon pairs. Report whole browser
  routes because text polling can obscure individual steps. Check the
  order from the run log. The report alone does not prove alternation.
  The reviewer also clarified that the earlier startup model included
  the cloud and omitted the 870,840-byte spacecraft. The measured chase
  submission leaves 112,200 bytes under the cap.
- **G013 recheck · APPROVE for `26d26cc1`.** The independently rebuilt
  pair was byte-identical, with 255,936,980 archive bytes and the
  22,838-byte `3863bc3f` manifest. Only five pins changed in the
  `e3170dc4` controller. Both expansions, all twelve network-isolated
  checks and the refusals for both builds passed. A separate historical
  bake suite needed Git object `7086fd59`. Supplying that commit, its
  directory trees and the six original bake sources in an isolated Git
  object directory on Boat gave seven passes. No controller changed.
  The `6a5e1fbd` package was retired unused. The conditions remain a
  single attempt, prior settlement and live checks of prepaid funding,
  prices, Auto-Pay and shutdown. No release or native verdict.

## 19 December 2026 · Whole game follow-up

Independent Opus 5.5 High reviews, separate checkouts and finite
[review leases](../tasks/ops/whole-game.md). These are code verdicts
for the named areas. The timing results and remaining limits belong to
the [integration handoff](../tasks/ops/whole-game/HANDOFF.md).

- **W50-A approved `8a6f3cab`.** The fast numerical trial keeps the
  full force sequence, conservative travel and curvature bounds, and
  untouched input on fallback. The reviewer matched 207,680 advances,
  800,000 conic cases, 10,756 forecasts and 50 long sequences against
  the preceding code. All three deliberately broken variants were
  detected. The 249 focused tests passed. Parent links and relief
  bounds must remain fixed. Propulsion queries can repeat on retries.
- **W50-B requested changes to `03cfce53`.** The first timer could
  spend 815.8 kg during a 15-second display freeze. A mismatched clock
  after an interim step could also stop the loop. The reviewer cleared
  display queue recovery, replay, HUD and accessibility after 613
  tests and a model of 64 timing cases. Requested new screenshots
  from an integrated build and a rerun of the destination journeys.
- **W50-B2 approved `2af85fdd`.** Stops interim service one second
  after the last animation callback. Retains the last serviced
  timestamp even when browser clocks cease matching. The reviewer
  checked 18,000 randomized stalls, 464 unit tests and three
  deliberately broken versions. The lead's own 15-second browser
  check observed 17,997 kg at entry and 17,944 kg at both 1.5 and
  15 seconds. Thrust cut on recovery. No page errors. The limit
  addresses missing animation callbacks. A graphics failure that
  keeps delivering callbacks still depends on device-loss handling.
- **W50-C approved `98483c33` in `03cfce53`.** The fixed optical
  cache retains neither authority nor graphics state. Fresh data
  validation still rejects corrupt input. The reviewer passed 34
  owner and black-hole tests, 528 related tests and five lifecycle
  probes. Six states matched visually. The Node probe found about
  2.8 MB of bounded retained data until disposal.
- **W50-D approved `15aaad06`.** The reviewer found 360 identical
  mip levels and verified all 1,021 possible integer sums. The
  focused suite passed 369 tests. A first scope trace included
  unrelated work. Corrected traces confirmed a maximum Earth transfer
  of 983,040 bytes within 1,048,576. The settled-scope signal is now
  documented in INTERFACES.md. Physical iOS behaviour remains open.
- **W50-E approved `15aaad06`.** Inspected generated GLSL and WGSL,
  gradient placement, scissor restoration and multisample resolve.
  One cold Earth loan test exceeded five seconds. It passed alone and
  both full repeats passed 281 tests. Three seeded faults were caught.
  The maximum fixed-scene difference was one 8-bit level. The reviewer
  had isolated patch images. The lead then obtained stamped comparisons
  of the complete builds on desktop and phone.
- **W50-F requested changes to `8baeabf4`.** The reviewer found that
  relabelled run numbers obscured the actual order. The first summary
  also accepted inconsistent browser versions, incorrect steps, an
  invalid viewport, missing click instrumentation and unaccounted
  flight time in synthetic examples. Playwright can wait about 500 ms
  between observations. The revised summary requires source records
  and matching order logs, and reports omitted timings and run
  numbers. The report separates wall time from in-page clocks and
  marks the full-detail frame comparisons as unpaired.
- **W50-F2 approved `fb55741f` with two reporting corrections.**
  The reviewer checked 353 logged runs, recomputed every median in
  the four datasets, confirmed the matched orders and found the
  updated build ahead in all 30 ordinary blocks. Five valid synthetic
  datasets passed and 21 corrupted ones failed. The report now calls
  out slower individual controls, notably WebGL2 High resume, and
  fewer WebGPU Low submissions per burn. All six component reports
  are included in `b75eff35`. The summary also rejects a leftover
  corrected run labelled as a pre-limit trial. This review covered
  the pilot method, not its subsequent results. It did not validate
  the screenshots, memory checks, raw JSON or regression suites.

The W50-B2 and W50-D reviewers also reported automated browser probes
despite the lead assigning browser operation separately to Codex. The
lead repeated the display hang, production delivery and recovery, and
the Codex visual runs covered both screen sizes on the final revision.
Use these separately recorded results for the browser evidence.

## Orbital light · 19–20 December 2026

Claude Opus 5.5 High and Gemini Neon High reviewed the update in
separate checkouts. See the [task card](../tasks/ops/orbital-light.md)
for assignments and the [gallery](../docs/evidence/orbital-light/README.md)
for production views. Codex supplied the browser captures.

- **OL-0, OL-0N and OL-1.** Opus identified the flat Sun, terminator
  colour and small vehicle as priorities. An early revision made
  the cities look like embers and banded the limb. The team separated
  light from cloud cover, changed the optical fit and framed the ship
  more closely. Neon examined frame costs, shadow reuse and the option
  of packed scene colour under the existing memory limit. These were
  design reviews.
- **OL-1N.** The early Neon review of `495e159a` resumed after a
  quota interruption. It flagged the optional star request competing
  with terrain, out-of-date catalogue tests, exposure of faint stars,
  a pause cache that ignored exposure and ship visibility, glare at
  the horizon and inconsistent HDR readings on resize. The last two
  have dedicated horizon and resize tests. OL-3N checked all six.
- **OL-2.** Opus requested changes on `0eafeb81`. An observer inside
  the atmosphere could see a black sky at noon and bright stars
  through daylight. A close lunar view also lost surface detail.
  After the fixes Opus approved `f92ccd5c`, including the views from
  inside the air, the day and night sky, and the lunar close-up.
- **OL-G014.** Opus approved the controller and inputs separately
  for each proposed comparison. Only the second pair ran. The
  results reviewer reproduced the summary from the two sealed exports
  and requested changes to the conclusions at `96f8c0f4`. Separating
  streaming frames, timer variability and the two origins for input
  timing resolved these. The [hardware report](../tasks/ops/orbital-light/results/HARDWARE.md)
  and reducer received approval at `f2a7f3cb`. The review covers a
  single WebGL2 comparison against `f92ccd5c`.
- **OL-2A and OL-2N.** Opus approved `f2a7f3cb` and recommended
  restoring the primary in the chase view after loading or refuelling.
  A phone screenshot test reproduced the empty view despite correct
  instruments. It now passes on load and after using real fuel and
  requesting service. Neon requested changes because an Earth seen
  from the Moon could wait for a nonexistent optical fade. Cancelling
  a zoom also left the diagnostics pointing at the discarded globe.
  Both now follow the active map set.
- **OL-3 and OL-3N.** Both accepted the production changes on
  `43c5083d`. Opus checked 1,152 camera configurations, the restored
  framing, transfer evidence and photographs. Neon verified the
  earlier findings, cancellation and ownership. Both flagged a
  lint error in the new browser driver. `813873a0` qualified its
  browser observer with `globalThis`. Formatting and lint then passed.
- **OL-4 and OL-4N.** Opus noticed a wedge at the edge of a wide
  Moon photograph. The visibility aid for a distant planet stretched
  in perspective. At a 65° offset the regression test measured 12.32
  pixels across instead of 2.20. A screen-aligned marker now gives way
  to the physical disc as it resolves. Opus exercised the old and new
  projections across three fields of view, different rolls and ranges.
  Neon checked the transition, the photographs, the upload counters
  and the browser observer fix. Both approved `5deb2062` for the PR.

These reviews do not certify native Apple performance, the Chrome
ten-minute heap trend or a hardware speedup.

## Flight memory and Railway · 20 December 2026

- **ST-1.** Claude Opus 5.5 High approved `b2219e05` against `229ea1f6`
  subject to the stock and extended controls. The reviewer passed the
  type checks, lint, 2,263 default tests with two skips and five independent
  tests on Boat. Those covered record identity across index releases,
  navigation in all three modes, a stalled sample, abort and failed-load
  recovery. The reviewer reproduced the heap calculations from the raw
  data and inspected the desktop and phone images. The first incomplete
  control exposed a timing risk during Earth map replacement. Record the
  interrupted trials, recheck any renderer change and run the HTTPS
  probe on the deployment. This verdict excludes the later renderer
  and telemetry changes.
- **ST-2.** Claude Opus 5.5 High approved `8f224743` (game `d95ed379`)
  subject to recording the incomplete 20-minute flight, passing the
  remaining checks and probing the live deployment. The reviewer
  verified the first 25 trial rows, including all three release controls,
  build, types, format, lint and 2,264 default unit tests with two skips.
  The review covered hidden Earth, a failed promotion, a downgrade,
  renderer collection with a held handle, a failed start and loss of
  context. The paired desktop and phone views, zoom and Observatory
  looked correct. The reviewer identified two late readings and a
  2.3-second rise in dropped time in the later `closed20` receipt.
  The cause remains unknown. Repeat the extended run and retain the
  failure. A rear-facing camera check was missing from the tracked
  suite. The lead added it to the existing viewport test at `cda97749`.
- **ST-3.** Claude Opus 5.5 High approved `751f759e` for the scoped
  fixes. The reviewer rebuilt it, checked types, format and lint,
  passed both unit configurations and reproduced all 30 CSV rows
  from the original observations. Removing either the visibility guard
  or the compact-globe transfer path failed the new camera test.
  The two 20-minute repeats had no late readings or comparable stall.
  The reviewer inspected the paired desktop and phone images and
  the lead's browser logs. The deployment still requires the public
  HTTPS check on the revision Railway serves. Native M8 acceptance
  remains separate.
- **ST-4.** Claude Opus 5.5 High requested changes to `e96afb4c`.
  The path matcher selected all four workers and no unrelated files.
  The rule would also have kept a 404 for a year if a tab requested a
  worker from a previous release. Limit the rule to successful loads
  and revalidations. Check an absent worker on the public service as
  well as all four real URLs once the previous edge entries expire.
  Build, types, lint, formatting and 2,265 default tests passed with
  two optional tests skipped.
- **ST-5.** Claude Opus 5.5 High approved `a9e2ffda` for deployment.
  The response status filter resolves the missing-worker objection.
  The reviewer confirmed the four worker paths, passed four policy
  tests and the root type check, and checked the changed TypeScript
  files with ESLint and Prettier. The release check must confirm a
  clean Caddy start, then test all four original URLs on Railway for
  both encodings after stale cache entries expire. If the policy itself
  changes, give the workers fresh URLs so browsers receive it promptly.
- **ST-6.** Claude Opus 5.5 High approved `c404111b` (game `d1257462`).
  All 4,049 formation outcomes matched the previous build across an
  idle release. The reviewer also matched six fields, four cells and
  five lookups. Of 4,049 source rows, 655 remained with the field
  published through five more cycles, then zero after disposal.
  Copies and foreign stars failed. Cancellation, retries and shared
  reads worked. The reviewer passed 2,275 expanded tests and reproduced
  the five new windows and the previous hosted failure. Check a full
  window after the one-time release on Railway. Add coverage for a
  field retaining all source rows and for a disposed store keeping its
  compressed image. The public recheck remains the release condition.
- **ST-7.** Claude Opus 5.5 High approved `d6f9423b`. The new test
  detected both leaks from ST-6, a closure holding the decoded table,
  a surviving promise and missing primary evidence. The reviewer
  found three false failures in ten runs after shuffling tests with
  seed 1. The observation-only row disappeared on a later turn.
  Allowing up to five turns passed all 32 shuffled runs and eight
  normal runs in the reviewer's trial. Both original faults still
  failed every time. The lead adopted this change and a 20-second
  timeout for the lifetime test only. Flight sampling is unchanged.

## 20 December 2026 · Cloud save uploads

- CodeQL flagged the allocation based on `Content-Length` in `245d33b6`.
  The declared length was capped but could reserve a full archive while
  the request was still waiting for data. The correction streams the
  upload and measures the received bytes. See the [verification
  record](../tasks/ops/player-accounts/HANDOFF.md).

## 20 December 2026 · Account and save review

CodeRabbit raised four findings on `f56c5799`. The lead confirmed each in
the current code and exercised the fixes on Boat `bx_h2hd282a`.

- A pending response could hold a transfer slot indefinitely. The download
  deadline now closes the response and lets the handler release its slot.
- Key service failures looked like expired sessions. Only a rejected
  credential requires renewed sign-in. Temporary failures now retry.
- Refreshed history replaced the objects held by the restore menu. Restore
  now matches ID and digest and uses the current version's metadata.
- A previous local selection blocked sign-out from a different profile.
  Sign-out checks the user displayed by Clerk and still guards against a
  session switch after the page opened.

See the [test record](../tasks/ops/player-accounts/HANDOFF.md).

## 20 December 2026 · Homepage design proposal

Claude Fable 5.2 High reviewed all [four captures](../tasks/ops/player-accounts/homepage/HANDOFF.md)
at `f56c5799` in a read-only checkout. Boat confirmed deletion of the
review lease `bx_854r9u6b`. The opening shot and scene selector work.
The only tinted band gives storage instructions the last word and leaves
mobile visitors without another play action.

Fable proposed showing the flight instruments, atmospheric return,
exploration and Observatory before compact flight modes. End with a
second play action. Put detailed save instructions in account and flight
controls. Keeping the primary play action in one position would help
returning pilots. Making guest play primary would also change the
relative emphasis on signing in. The owner chose to retain sign-in as
the primary action and use the rest of the design direction.

## 20 December 2026 · Guest tutorial follow-up

CodeRabbit identified three issues in the first-flight changes. The
lead confirmed them at `c299d039` on Boat `bx_86hfpruz`.

- The new regression test returned **Replay lesson** immediately after
  an interrupted start. Only independent flight, skipping and completing
  the lesson now persist dismissal. Reloading after starting it offers
  **Start lesson**.
- The old fallback test blocked local storage in one document. The test
  now denies local storage, session storage and IndexedDB on both the
  account and flight pages and exercises the in-flight controls.
- The interface now qualifies the existing-archive check. A browser must
  allow enumeration for the game to detect that archive by name.

See the [first flight checks](../tasks/ops/player-accounts/HANDOFF.md#first-flight).

## 20 December 2026 · Earth Return links

CodeRabbit flagged a dropped query on the end screen. On Railway Dev
at `cc8c5120`, `/?sound=check&x=1` opened flight and **Abort → Restart**
opened the homepage. The exact `?sound=check` opens the audio check and
`?selftest` opens the device lab. Neither enters Earth Return.

Restart, Return to menu and Fresh orbit now use the same address as
transfer recovery. They preserve the query and replace only the fragment.
See the [route checks](../tasks/ops/player-accounts/HANDOFF.md#earth-return).

## 20 December 2026 · Flight input and sound routes

Claude Opus 5.5 High approved the change from `a60f7823` to `deccfb1c`
after checking the shared fixture, its callers and the evidence on Boat
`bx_w8dgx99r`. The tests now open the game at `/play`. The diagnostic
URLs still open their separate tools. The original assertions and
timeouts are unchanged. The [browser checks](../tasks/ops/player-accounts/HANDOFF.md#flight-input-and-sound-checks)
covered all 11 input failures, eight planner cases, 12 sound cases and
two Observatory cases. Railway Dev passed the release probe.

The local reproduction reached the homepage. Its failure report displays
the edited source because the fixture was updated after navigation and
before the timeout. Use the page snapshot and the fixture at `a60f7823`
to identify the original route.

## 20 December 2026 · Parallel checks

Claude Opus 5.5 High approved `deccfb1c..840b65a5` on `bx_s3vng622`.
The reviewer confirmed all 17 original verification steps, the 432
end-to-end cases, 12 input cases, eight planner cases and the five
dependencies of `verify`. All 265 CI and firewall tests passed in the
review checkout. The reviewer asked us to confirm job times on GitHub.

On [run 50684895105](https://github.com/BrendanH18/thegreatunknown/actions/runs/50684895105),
attempt 1, the Chrome and WebKit end-to-end jobs and the Chromium input
job exited 1 during Socket Firewall startup at about 21:54 UTC. The
launcher could not fetch the latest release and had no cached copy.
No package step ran in those jobs. At 21:55 UTC, a single release lookup
from Boat `bx_ptcmepx4` returned HTTP 200 and an unmodified launcher
with an empty cache passed the startup probe at version 1.16.1.
The failing runners' HTTP status is unknown.

## 20 December 2026 · Direct dependency installs

Claude Opus 5.5 High approved `840b65a5..d45b608c` on `bx_3xcw5e5u`.
The independent check passed all 21 CI cases, offline frozen install,
shell syntax, formatting and focused lint. The required result and the
five job groups remain intact. The owner retained Socket's GitHub checks.

On `bx_h6xjc8ha` the three optional suites passed 27 cases with disposable
PostgreSQL 16.16, the real Earth lookup table and the full correction
sweep. The database stopped cleanly. Railway Dev built `d45b608c` using
the direct frozen install. Its private test save was written, read and
removed. The hosted probe passed guest entry, lesson skip and replay,
isolated game and self-test workers, endpoint access and cache headers.

## 20 December 2026 · Landing checkpoint

Claude Opus 5.5 High requested changes on `ee964db0..989efc19`
on `bx_mufpg532`. Local migration and site rules passed. A v4 upload
failed with 422 at the cloud server, which still required v3. The fix
accepts just v3 and v4. It checks both, rejects 2, 5 and 34, and passes
a genuine landed archive through the compressor, byte comparison and
powered restore. Chromium carried a v4 backup across two account sessions
and recovered an earlier save. All 32 optional tests passed with a
disposable PostgreSQL 16.16 database, Earth data and the correction sweep.
The Earth dry test already includes a five-by-five cell mask around the
site. Dynamic pose verification and a quiet gear contact precede adoption.

Opus 5.5 High rechecked the integrated archive at `8432e0e1` on
`bx_zzjfwb2h` and approved it. 235 focused tests passed with the optional
database case skipped in that lease. TypeScript and ESLint passed.
The follow-up Moon test sends the landing through streamed reconstruction
and authority checks before launch. It passed. Relief scales at most to
one, so the 16,050 m record bound includes 16,000 m of terrain and the
8 m ship offset.

Opus 5.5 High on `bx_fua3g42n` requested a change on `8432e0e1`.
At 2.996 m of clearance a failed engine import incorrectly ended the
flight. The reviewer also flew the last eight metres of a lunar descent
from 104 km by hand, returned to a bound orbit and verified 30 simulated
minutes on the Moon and Earth with no fuel consumption at rest.
A second reviewer on `bx_v2hrk32r` approved the integrated game and
camera at `09028d7e`, including the six live flight captures, TypeScript,
lint, formatting and 2,169 unit tests. Their minor observations included
a stepped distant horizon on Low and the 6 km Earth material cutoff.

The recovery change starts fetching at 5 km. An unavailable runtime
leaves the orbital solver in charge, offers a retry and never pays twice
for a tick. Only assisted descent changes its target to zero vertical
speed. Manual pilots can still climb. Rejection and timeout tests passed
and Chromium climbed from below 3 m with the production module blocked.
Pace now stays off until there is actual gear load in the last metres.
The parked state names the Launch control. The Earth shader retains
its original binding through the cutoff, covered in the rendering tests.

Opus 5.5 High approved `8575a257` after 292 focused tests on
`bx_3zbe4ggk`. On the Moon and Mars the pilot retained control during
a 4 m/s descent after a rejected engine download. The lead separately
restored access to the engine below 3 m, selected **Retry gear** and
landed in Chromium and WebKit.

The next four review findings on PR #15 concern a late coast error
after changing worlds, cockpit work lights, deliberate framing near
the ground and a paused flight missing its second view request. Regression
coverage now includes a real aborted browser request after the paused
backdrop has settled. Before the fix Chromium made one request and
stayed without gear for the full 15-second observation. After the fix
it made a second request, drew the gear and stayed paused.

Opus 5.5 High approved `8575a257..5ebba14c` on `bx_wngqf4dv`.
810 flight, rendering and integration tests passed with two optional
cases skipped. The reviewer also verified the precision camera's
local frame, a hidden photo and a visible ship in an unknown frame.
The lead ran all 2,173 standard cases with three optional cases skipped.
On Railway Dev the cockpit kept its surface lighting and **Frame**
survived reopening the landing console. Cycling views restored the
ordinary chase camera.

Stable Chrome 151 on Dev revealed a further issue. The paused view
woke on time, but Chrome repeated the first import rejection without
requesting the file again. Chromium had issued a fresh request.
The build now records the emitted module paths without loading them
at startup. After a failure only, another request uses the same asset
with a fresh query. A repeat of the paused trial passed in both Chrome
and Chromium. The precision check is now permanent. Photo composition
also carries the selected bearing through eye clearance.

Opus 5.5 High approved `5ebba14c..3c35f6ba` on `bx_gmbtnq7w`.
They checked the emitted files, shared dependencies, URLs and host
paths. Build, lint, formatting and 2,179 tests passed. The existing
host inventory enforces eight-character asset hashes. The lead ran
all 32 fixture cases with PostgreSQL 16.16, the Earth detail data and
the full correction sweep. The packaged game passed loopback HTTPS
checks and cold delivery in five browsers.

The hosted paused test exposed an intermittent failure before the
download was interrupted. At 49 of 260 sampled ticks in lunar hover,
the camera alternated between two rounded orientations. The unchanged
backdrop could never be reused. Transporting the tangent only when
the ground normal changes let every sampled pause reuse the first
draw. The regression failed on `3c35f6ba` and passed with the fix.
It also verifies that explicit camera input immediately forces a draw.

Opus 5.5 High approved the final camera fix at `e0154b5d` on
`bx_fmrbakyv`. The new test failed on the old code. The reviewer ran
236 focused cases, 2,180 ordinary tests and all static checks. The lead
enabled PostgreSQL, Earth data and the extended correction sweep. All
2,190 cases passed, along with cold delivery in five browsers and four
landing journeys on Railway Dev. The interrupted view recovered with
the pilot still paused in stable Chrome. PR #15 merged after 18 checks.

## Surface expeditions · FE-1 · 21 December 2026

Opus 5.5 High approved the archive work at `630dd928` on `bx_xunhs9d6`.
The reviewer ran 448 game, flight and cloud tests and ten independent
checks. These covered sample timing, invalid bodies and coordinates,
duplicate sites across the date line, malformed streams, newer formats,
unmodified v3 bytes and preservation of samples in orbit. TypeScript
passed. The builder ran the PostgreSQL test in the wider 451-test run.
The reviewer used the memory fixture. The flight log now reports its
sample count for Sandbox service sizing. Full physical and browser
integration have separate checks.

## Surface expeditions · FE-2 · 21 December 2026

Opus 5.5 High approved the simulation at `5b57ff5c` on `bx_3zgcdndt`.
52 targeted and 490 wider tests passed. The wider run skipped one.
The reviewer generated 201 landings on the Moon, Mars, Deimos, Io,
Europa and Mercury and reached 804 sites at normal and brisk pace,
then returned to boarding range. A separate run saved at the gear
boundary and restored twice. A save made beside a collected sample
points back to the ship. The deck shows this selection explicitly.
The visit log records a new primary on the accepted step that changes
the frame or landed state, before the pilot can step outside.

## Surface expeditions · FE-3 · 21 December 2026

Opus 5.5 High approved `5b2166d3` on `bx_mkhv22b4`. The reviewer ran
45 targeted tests with one skip. The lead enabled temporary PostgreSQL,
the wider trajectory checks and Earth data and passed 2,284 tests.
Chrome desktop and phone-sized captures and the WebGPU fixtures showed
readable controls, an unobstructed pilot and a visible sampling target.
The solar panel above the suit can extend beyond the top edge at egress.
Opus checked interruption, held keys, gamepad interaction, pause,
disposal and return to the ship. The account and WebKit browser
journeys passed in the lead's separate run.

The follow-up moves two constant guidance strings out of the presentation
loop. It adds calendar time to the log and reconstructs the finding after
boarding, when the landing sites have already been released.

## Surface expeditions · FE-4 · 21 December 2026

Opus 5.5 High approved the final log change on `97a5a681` in
`bx_jpkygns7`. The reviewer ran 103 targeted tests, TypeScript and
focused lint. Reconstructing a finding from the seed and sample
coordinates leaves the archive unchanged and recovers the note in orbit.
TDB dates fall back to numeric time outside the calendar range.

The lead repeated all 2,284 tests in 247 files with PostgreSQL, the
correction sweep and Earth data, the 34 deck checks and the full
journey in stable Chrome, Chromium and WebKit. The locally signed test
account restored the same finding into a new browser. Five account and
landing regression cases passed, including conflict resolution and a
failed gear download. The build passed checks for third-party notices,
packaged assets, loopback HTTPS and cold delivery in five browsers.
On `bx_fypcwbtm`, Railway Dev deployment `3548239d` passed the guest
journey, including an interrupted on-foot restore and a retry. Captures
and tests used software graphics and simulated phone viewports.

## Surface expeditions · FE-5 · 21 December 2026

Opus 5.5 High approved `fdb05c09` on `bx_4s8p8rvs`. The reviewer
tested 81 relandings across flat and generated ground, three latitudes
and offsets of 3 to 160 m. Each eligible sample appeared once. Fresh
sites stayed more than 5 m from earlier collections. The reviewer also
passed 271 tests in 23 files and TypeScript. The next commit changed
only test formatting and the handoff.

On `bx_ve7ew7ta`, the lead passed all 2,287 tests with PostgreSQL,
the correction sweep and Earth data, plus type checking, lint, format
and a production build. On `bx_c646xhj2`, the deck passed 34 tests
in Chromium and WebKit. Railway Dev `a17d1711` served `45cbb710` and
passed its storage and interrupted restore checks. A separate hosted
flight marked the original landing, launched, stopped the climb,
translated west and settled 9.19 m from the mark. The walker could
see the first stake behind the next target. The deck had four fresh
sites, the field log still had one entry and the renderer reported one
additional stake. The capture is `artifacts/expansion/field/live/reland-shifted-stake.png`.

Pilots can read the earlier samples in the log. Only current route
sites have steering cues. Farther markers in a dense group can be
hidden by the twelve-stake display limit. A sample under the ship
becomes visible again after moving the ship clear of it.

The final browser run passed in Chromium with a synthetic signed
account, in stable Chrome with a forced download interruption, and
in WebKit as a guest. All three restored the surface walk in a
phone-sized browser, checked the note, boarded and lifted off.

## Orbital stations · OP-1 to OP-5 · 21 December 2026

Independent Opus 5.5 High passes, each in its own checkout and sandbox.

- **OP-1** reviewed the archive component at `44c383d9` on `bx_2k9fah6w`.
  Requested changes. The new codec and service checks passed, but four
  consumers still read a walker or samples only from a v5 record. That
  would drop the walk when loading the converted record. The integrated
  bridge and a regression that loads and saves an old walk landed in
  `c13b65d6`.
- **OP-2** reviewed `c13b65d6` on `bx_3j4sccd9`. The 24 journey tests
  passed. The reviewer reproduced an inappropriate fender response on
  release at Earth and Saturn, then a rear approach steering into the
  structure. Requested changes. In `8a11a25c` an outward crossing from
  the seat tolerates coordinate subtraction error. Guidance passes the
  nearer edge of the arrays. Abort behind the station retreats aft.
  The new tests measure fender contacts, clearance, the release notice
  and positive separation.
- **OP-3** approved data integrity at `c13b65d6` on `bx_whx4mejs` and
  closed OP-1. The focused integration run passed 53 with one skipped.
  A second run passed 530. A subsequent test takes a non-stock payload
  through a real jump and checks the resulting flight record.
- **OP-4** approved control handling, restore and disposal at `c13b65d6`
  on `bx_2t8xay39`. The reviewer ran 490 unit and integration tests
  and 24 station panel browser cases. The reviewer noted gamepad Start
  was missing. The fix in `8a11a25c` includes a full flight that
  pauses and resumes from a simulated standard controller.
- **OP-5** approved the live Chromium frames, five orbit views and
  graphics lifecycle at `fa32a528` on `bx_f2nb73hy`. All 32 focused
  tests passed. The review used browser emulation for phone views.
  Added a scroll cue for details below the viewport and a cold cockpit
  test for each payload beside Meridian. A small amount of fill light
  remains in eclipse to keep the port readable.

## Orbital stations · OP-6 · 21 December 2026

Opus 5.5 High approved `8a11a25c` on `bx_tef287er` and closed OP-2.
All 54 cases passed, including 19 independent journeys. The reviewer
released, immediately redocked and backed away at each port, then
approached and aborted from behind and beside the station. None of
those manoeuvres triggered a fender. When the reviewer deliberately
started inside braking distance at 3 m/s, the fender stopped the
collision and returned control to the pilot with a warning.

## Orbital stations · OP-7 · 21 December 2026

Opus 5.5 High approved the integrated release at `b7ba2db7`. All
67 tests across six files passed on `bx_wmap7vfh`. The review covered
the surface round trip, five moving stations, two-burn transfer, fittings,
old records, cloud versions and return to normal flight. Desktop and
phone images showed the berth, service controls and abort. Free-flight
protection runs at 1×. Older open clients must refresh to read a v6 save.

CodeRabbit identified one optional diagnostic improvement on PR #17.
At `d66c4ba0` the hull builder checks capacity before writing a vertex.
The boundary case fills all 40,000 slots, then confirms the next write
fails without changing the geometry. All 33 station, camera and vehicle
tests passed on `bx_v339c5f9`, along with build, lint and formatting.

## Flight assignments · MS-1 · 21 December 2026

Opus 5.5 High approved the storage portion of `3a003255` on
`bx_3as9jjte`. All 142 tests in eight files passed. A v6 fixture kept
its berth and expedition through migration and both encoders. Malformed
ledgers and a modified stream failed closed. Active missions count towards
the 1,024-row limit. The reviewer flagged the pending play bridge. In
`8eaabb80` it now reads field and station state by property presence and
installs the tracker before resuming a flight. Browser and PostgreSQL
verification belong to integration.

## Flight assignments · MS-2 and MS-3 · 21 December 2026

MS-2 requested changes to `3a003255`. Opus 5.5 High ran 62 tests on
`bx_wsyuqyke` and added a temporary step after taking a field sample.
Its sample was timestamped 21074275.466666665 s and observed one tick
later. The sample was missing from the mission, so verification rejected
the saved flight. The reviewer also confirmed a rounding discrepancy in
the duplicate scanner range formula.

The integrated path at `8eaabb80` observes a sample immediately.
`72767f52` uses the shared range function. The tracker also now processes
unseen entries in order using their original time, bounded by acceptance,
the last proof and current time. The delayed-step regression and cloud
round trip passed in the 39-test run on `bx_z9yff8yd`.

MS-3 approved the controls at `8eaabb80`. Opus 5.5 High ran 53 tests
on `bx_zkew5n3b` and inspected desktop, portrait and short landscape
captures. Follow-up work puts steps beside the mission on short screens
and aligns entry conditions with the actual office. `a83f64ab` exercises
both route buttons, including cancellation before the return flight.
A required reading gets first use of the Scan button. Collect returns
after the reading. The keyboard still accepts its own Collect binding.

## Flight assignments · MS-4 and MS-5 · 21 December 2026

MS-4 approved the integrated tracker and proof at `0b084847` on
`bx_dxrtuk2u`. Opus 5.5 High ran 63 tests covering both fixes, the
landing, station calls and return routes. A sample observed a tick late
now survives the cloud round trip. The reviewer raised the hypothetical
case of two sites at identical coordinates. Expedition admission rejects
duplicate sites for the same body before verifying the mission, including
at the poles and across the date line. No new save rule was needed.

MS-5 approved `2dc6f579` on `bx_j8qed7k9`. Opus 5.5 High ran 60
tests across the docking pilot and the two journey suites. The new
departure ended 125 m to the side at all five stations and used
49.7–49.9 kg from staging. A retrograde burn into Far Lantern stopped on
the first contact. The reviewer also confirmed the cloud round trip
with three lunar samples, two reports and nine merit. Follow-up tests
bound the jet cost below 300 kg. Chromium, WebKit and Chrome each
restored a berth on a phone viewport, fired Abort, selected Move clear,
reached matching speed and returned to 1× before leaving the controls.

## Flight assignments · MS-6 · 21 December 2026

Opus 5.5 High approved `575755f0` after 51 tests on `bx_akm9q3wk`.
The reviewer checked the departure manoeuvre, stock lunar route, return
links, board and fieldwork captures on desktop, portrait and short
landscape. Reports keep the body ID below a custom name for search.
The homepage capture used a local build. Sign-in precedence is part
of the hosted checks. Native Apple hardware remains unmeasured.

The reviewer asked whether a ship could leave Earth on a suborbital
path. A jump works in open space before orbit, but the 9,000 kg
Sandbox practice start ran dry below the atmosphere boundary in the
default descent and climb. The follow-up gives new Earth approaches
16,000 kg and exercises both jumps with two samples. Orbit credit waits
for the return. The ship, level assists and campaign fuel rules are unchanged.

## Flight assignments · MS-7 · 21 December 2026

Opus 5.5 High approved `959b8dbb` on `bx_hx6brfee`. The 71 focused
tests passed. The reviewer measured a 566 kg reserve at 120.5 km in
the Earth practice regression, with about 429 seconds before falling
back into air. Longer manual descents can use up that reserve. The
reviewer also checked campaign gating and existing fuel balances.

A subsequent browser flight showed that opening the landing panel
hid the HUD's assignment. The instruments now carry that instruction
while flying or parked. Warnings stay separate, with critical failures
taking priority. Running out of fuel below 120 km also changes the
hint. The walking controls keep their own range and steering advice.

MS-7 rechecked the landing panel at `b6064bd6` and approved it.
On `bx_k9x5uqfk` Opus 5.5 High ran the same 71 cases plus TypeScript
and focused lint. The phone capture showed the next step above the
controls. A critical fault or exhausted fuel takes priority on the
panel. The browser flight then found a distinct navigation issue at
Ran. A mission starting with an unscanned world had no route button
after leaving the system. The route lookup now includes the verified
mission world even if the pilot has only sampled it on foot.

MS-7 approved `a888120d` on `bx_ww93cwvd`. The 44 tests covered
the unscanned route, aliases, return surveys, paid jumps and landing.
TypeScript and focused lint passed. A route to a visited world gives
no survey credit without a discovery.

The lead's WebKit rerun then caught a shortcut arriving while Missions
still held focus after Back. The frame trace showed the dialog still
open. A check in the same browser task reproduced the missed handoff.
The panel now closes before focus returns to the flight canvas.

MS-7 approved `5d056130` on `bx_d44tqdds`. The reviewer checked the
dialog close, cancellation, target choice and pause restoration. The
44 focused tests, TypeScript and ESLint passed. The lead's immediate
focus check passed twice each on Chromium, Chrome and WebKit.

PR #18 raised four further cases. Scans advance during presentation
and the current host observes them immediately. A test that delayed
the observer by one fixed step showed that the tracker itself could
lose a discovery. It now preserves the original scan time. An interrupted
station strip also left indices pointing at nonexistent vertices.
The other two changes put the active instruction in the walking
navigator and check that free flight restores a nonempty instruction
after gear recovery.

MS-7 approved `c3fbfe49` on `bx_5e69j962`. The reviewer verified
scan time and cursor handling, triangle order, walking status priority
and recovery after a Galaxy download fails. TypeScript, focused lint
and 81 tests passed. On foot the active mission can direct the pilot
back to the ship even while a site remains selected. Choosing the
ship, receiving a field finding or encountering a hazard takes priority.

The full run then arrived over uneven lunar terrain during Special
delivery. The flight coasts between autopilot planning slices. Using a
repeatable half-millisecond clock for this integration test reproduces
the hover. The lead verified a sideways move and a second check for
safe footing before descent. The flight model and terrain limits remain
unchanged.

MS-7 approved `9d701508` on Boat `bx_x9xu4sq8`. The reviewer flew
both lunar trips three times and confirmed that the second approach
uses the game's actual rate controls and ground checks. All 38 focused
tests passed. The full Boat run passed all 2,533 tests. All 18 PR
checks passed on that exact revision. The merged tree is `4b9b4c82`.

## 21 December 2026 · Launch page and instruments

Two independent Claude Opus 5.5 High reviews approved the changes from
`4b9b4c82` to `bb77f3e3`.

- LP-R1 on Boat `bx_x85f26b3` checked mode selection, the guest and
  account paths, interrupted startup, saved revisions, the hosted image
  list and keyboard access. Type checks, scoped lint, 27 host tests and
  12 Chromium checks passed. The reviewer noted an isolated cloud icon
  when the note wrapped on phones. It now flows with the label.
- LP-R2 on Boat `bx_2rre7w3w` checked the cockpit invitation, sound
  controls, warnings, status lines and gameplay captures. Types, scoped
  lint and formatting, build, six sound checks, 18 instrument checks and
  eight planner checks passed. Two Chromium-only cases skipped on WebKit.
  The smallest screens retain the compact sound button and wrap the
  vacuum readout. The reviewer flagged a stretched Earth in a phone
  capture. On the same Railway Dev build, the lead found the initial
  canvas still resizing. Its dimensions matched the chart after layout,
  including after a burn edit and two changes of orientation.

LP-R3 approved `debf4116` in a separate Opus 5.5 High review of the
follow-up. The reviewer checked the stylesheet, the phone and desktop
captures, the settled planner view and the release notes. The lead
ran the final Boat and Railway checks. See the [flight views and
results](../tasks/expansion/launch/HANDOFF.md#captures-from-railway-dev).

LP-R4 approved the installation and sharing changes at `70cb3aab`.
On Boat `bx_cz72yunn`, Opus 5.5 High checked the canonical Earth
card, manifest identity, start URL, icons and the production host.
The build, types, lint, formatting, host tests, four Chromium cases
and eight HTTP cases passed. The reviewer checked the headers on the
split server and confirmed that unknown icon and manifest paths return
404. No new code can access saved flights through the manifest.

The reviewer flagged possible status bar overlap on the introductory
page when opened inside the app. With a simulated 59 px top inset,
the lead measured all three visible header link centres at y = 34 px.
The flight HUD already respected the inset. The homepage now uses
the safe area on all four sides. Native Apple device checks remain
with the owner.

LP-R5 approved the safe area fix at `9429818c`. On Boat
`bx_edt6cxx7`, Opus 5.5 High reviewed the before and after geometry,
checked both phone orientations and ran the install and sharing tests
twice each in Chromium, Chrome and WebKit. All 12 runs passed. Only
the two Chromium projects simulate cutouts. The lead also checked
the bottom inset on Railway Dev and restored an installed guest
flight after closing its window. No material findings remain.

LP-R6 approved the Rates display correction at `68de5f4f`. The
regression failed on `597d0cb5` before the fix. Opus 5.5 High reviewed
the temperature threshold in both directions, unchanged readings and
warning recovery, then passed 12 Chromium and WebKit checks on Boat
`bx_x4ywkhn9`. The lead passed 18 cases including Chrome and checked
the Rates toggle with touch and keyboard on Railway Dev `b5c0c67d` at
390 × 844 and 1280 × 800. No review issues remain from that pass.

## 2026-12-21 · Shared locations

SP-R1 approved `668780d5` against `7bd0cfba`. On Boat `bx_zyetgx58`,
Opus 5.5 High passed 40 link and host tests, 409 game and universe
tests, the main type check and focused lint. The reviewer inspected
the URL path and rejection cases, assisted home verification, campaign
isolation, browser journeys and supplied phone and desktop captures.
No material defects. The signed-in journey uses a synthetic pilot.

The reviewer noted a possible second graphics startup after a valid
location and a silent fallback for bad locations. Keep the normal
startup for rejected locations. The lead separated location preparation
from graphics failures and exercised an explicit retry. The lead also
moved URL construction into the click handler after the full test run
exposed ten failures in a menu fixture without a browser address.

SP-R2 approved `53a36964` after checking the delta from SP-R1 on
Boat `bx_ukjkbgnj`. Opus 5.5 High passed 55 focused tests, type checks,
lint, the release build and 15 sharing journeys in Chromium, Chrome
and WebKit. On a sloping site, the surrounding gear footprints must
also clear the terrain. Both sharing and opening an approach use that
rule. The correction leaves ordinary flight physics unchanged. Invalid
links go to the normal start and stay there after reload. The lead
confirmed native clipboard, landing and save restoration on Railway Dev
`2e090fc5`. No material findings remain.

## 2026-12-21 · Optional error reporting

CR-R1 approved `886ed9ff` against `e633e2bf`. Opus 5.5 High inspected
the two transports, no-DSN path, headers, device and transfer exemptions,
fatal process handling, production chunks and script-free notice. All
42 focused host and error tests passed on Boat `bx_tqu9teya`. The
360 px and 1200 px captures were readable. No material defects.

The lead checked the provider retention references and verified the
Dev Clerk library with a stale local pilot selection. A local browser
override simulated the configured DSN and strict embedding policy on
the Dev document. Both policies loaded Clerk, passed the worker memory
check and made no requests for pilot data. Normal signed-in cloud saves
were tested with an isolated signed identity. Browser resource timings
can expire during a long flight. When the game cannot verify a script,
it drops that frame from the report.

CR-R2 approved `9e53b0ee` on Boat `bx_96qh867p`. The reviewer traced
the SDK's mechanism through event preparation and verified only
recoverable startup failures use the handled label. Opus 5.5 High
confirmed the updated provider notice, five focused tests and all
12 browser reporting cases, including the assertion against IP inference.
No material findings remain.

CR-R3 approved `0791d3f7` against `dc18ac06`. Opus 5.5 High passed 30
cloud and reporting tests on Boat `bx_653p2bw9`. The database case was
skipped there and passed on the lead's PostgreSQL 16 instance. The
reviewer confirmed that cancelling a partial upload or an 8 MiB download
does not report a server fault. The lead independently verified that
both a history lookup and a completed upload can report a later storage
failure after the client disconnects.

The browser now observes matching game scripts as they load, including
dynamic imports and retries. The reviewer agreed that Node's built-in
`fetch` provides the required HTTPS delivery and bounded shutdown.
No material findings remain.

## 2026-12-21 · Flight camera and Settings

CAM-R1 approved `c06b5531` against `e6e2fc35`. Claude Opus 5.5 High
passed 51 tests, TypeScript and focused lint on Boat `bx_d9h3bytz`.
The reviewer checked held thrust, target framing, saved bindings, the
shared Settings icon and the desktop, phone, countdown and approach
captures. The lead ran the browser checks. No material findings remain.

The lead then corrected the standalone input probe to check both
commands issued by Cut thrust. The probe passed in Chromium, Chrome
and WebKit. This follow-up changed no game code.

## 2026-12-21 · Galaxy Atlas and jump readiness

AJ-R1 approved `5df40891`. Claude Opus 5.5 High ran 70 tests, TypeScript
and focused lint on Boat `bx_n5qkx6bt` and checked eight desktop and phone
captures. The reviewer noted that pausing just after leaving high warp
could still require a trip back to flight, and suggested clarifying when
a pilot must leave the atlas to let the flight advance. The Jump badge
describes a playable destination even while the drive is locked.

After approval the lead reproduced a separate case on `bx_gvncgmt5`.
Manual thrust left a 6,117 m/s plan with 6,111.5 m/s available. Review
resumed flight before confirmation failed. The atlas now checks the
burn plan before changing the clock and directs the pilot to Orbit.

AJ-R2 approved `d615971f`. Claude Opus 5.5 High checked the plan refusal,
the pause immediately after high warp, the revised frame-change message
and the full catalogue test. All 356 focused tests, TypeScript and lint
passed on `bx_zxxgy7a2`. The reviewer checked captures of the refusal,
Sirius and the Orbit planner. The reviewer raised a possible burn during
confirmation. The flight actions test advances 120 frames with the atlas
open and verifies that simulation time and fuel stay fixed until exit.

## 2026-12-21 · Homepage and pilot registration

HA-R1 requested changes to `69a86b9a`. Claude Opus 5.5 High passed
38 host tests and TypeScript on Boat `bx_hs5tvw58` and checked the
desktop and phone captures. The reviewer found that Clerk can send
an existing social account from registration to sign-in before it
exposes the session. Our router could mistake that redirect for a
request to switch forms.

The lead reproduced the missing **Continue to flight** action on
`bx_7evcgtzu`. In `ef85100c`, only activating the other form's link
switches forms in place. Clerk handles all completed sessions. The
regression test verifies a new document loads before the pilot can
select cloud saves. It passed in Chromium, Chrome and WebKit.

HA-R2 approved `ef85100c` with the test-only correction in `17ecbb66`.
Claude Opus 5.5 High verified the redirect and link handling, TypeScript,
focused lint and Vite on `bx_yv8ryd6x`. The first pass exposed an old
assertion missing the fixture's new Google button. One WebKit process
also exited before opening its test context. With the assertion updated,
all 18 repeated cases passed across the three browsers. The lead's
72-case run passed. No material findings remain.

## 2026-12-21 · Flight sound, missions and refits

FL-UI-R1 approved `9ca82703` against `e5f96ded`. Claude Opus 5.5 High
passed 70 focused tests, type checks and focused lint on Boat
`bx_5sxvtct5`. The reviewer inspected the desktop, tablet, phone,
Moon walk, station and Return mission captures. No material issues
remained with consent, held controls, keyboard access, saved settings,
catalogue search or opening Flights at the berth.

The lead clarified the two steps for enabling sound at zero volume.
While a remote system name is unavailable, the mission keeps its
destination visible and the system ID searchable.

## 2026-12-21 · Flight controls and recovery

FL-UX-R1 approved `5c94b342` against `d9d58aaa`. Claude Opus 5.5 High
checked the desktop and phone captures, recovery choices, input and
warp behaviour, and the Moon quote. On Boat `bx_58nv3vrf` the type,
lint and formatting checks passed, along with 2,554 tests. Three
opt-in tests were skipped.

The reviewer raised a possible loss of paused camera input on short
screens. On Boat `bx_kxysda5k` a drag at 844 × 390 confirmed that the
overlay intercepted the pointer. Restricting the swipe area to the
instruments let the canvas capture the same drag.

FL-UX-R2 approved `8183d7b1`. A second independent Claude Opus 5.5 High
review checked the adjustment and the orbit recovery tests. On Boat
`bx_37vng43a`, the seven journey and payload tests, focused lint and
formatting passed.

## Returning pilots and local recovery

SR-R1 approved `75913c40`. Claude Opus 5.5 High reviewed the device and
cloud choices, archive compatibility, tab and graphics interruptions,
account changes and phone and desktop captures. On Boat `bx_adk2ysy5`
the reviewer passed 42 focused unit tests, TypeScript, focused lint, the
build and all five Chromium resume journeys. The reviewer suggested
making replacement of the single recovery copy clearer and preserving
the explicit Sol mode after a failed cold start.

SR-R2 requested changes to `2d0f42bf`. The reviewer verified the
recovery protection, tab checks and explicit Sol retry on Boat
`bx_32brv7ge`. All 11 Chromium cases, the build and focused lint passed.
Both the lead and reviewer found that the station test's stand-in player
lacked the new recovery check. All six station cases passed after the
fixture was updated. The full run then passed 2,559 tests with three
skips. The rebase onto `706e0605` retained the fix in `7858c045`.

The recovery screen now warns about the next checkpoint above all the
choices. Flights distinguishes unavailable storage from a previous
checkpoint protected by a mode or briefing link.

SR-R3 approved `5d0a2c66` on `706e0605`. Claude Opus 5.5 High ran the
full suite on Boat `bx_8h2bn5dz`. All 266 files passed with 2,560 tests
passing and three skipped. The build, focused lint, formatting and all
13 Chromium launch and recovery checks passed. The reviewer verified
the corrected station fixture, phone captures, storage messages and
replacement warning. This closes SR-R2.

SR-R4 approved `060f9dec` on `be93c55c`. Claude Opus 5.5 High checked
missing dates, copying a guest save, failed replacements, delayed writes
across tabs and shared flight recovery. The reviewer also checked the
post-impact desktop and phone captures and restarting at the recovered
body. Boat `bx_rzkbnx4z` passed 41 focused unit tests and 38 Chromium,
Chrome and WebKit cases with four skips.

The reviewer asked for a passing shared approach test before accepting
the hover guard. The lead reproduced the initial steering and fuel
changes in Chromium. The first guard ignored only fuel, so the URL still
changed. With both effects covered in `549f4915`, the Moon approach
kept its URL, showed no reload warning and left the saved campaign alone.

## 2026-12-22 · Pre-launch checks

PL-R1 approved `4abad3a5` for Earth Return, the home and welcome screens,
the Flights menu and cache headers. Claude Opus 5.5 High checked the
captures, built the release and verified 66 unit tests, 24 header probes
and ten browser cases on Boat. The reviewer found the scroll shadow hard
to see. The menu now says **More ↓** until the last choice comes into
view. The lead verified its appearance and removal in Chromium, Chrome
and WebKit. The handoff records how to replace digest-checked assets.

PL-R2 approved `4abad3a5` for guest switching, expired sessions, recovery
and retry. Claude Opus 5.5 High ran 101 unit tests, type checks and scoped
lint on Boat. The reviewer requested coverage of the crash card. The
two-crash journey is in `landing-flight.spec.ts`. Further tests exercise
an immediate retry and a changed or removed checkpoint. The lead also
reproduced the reviewer's empty guest archive case. Entry now checks the
manual and recovery keys before skipping the briefing.

PL-R3 approved the integrated changes in `2e96a703`. Claude Opus 5.5 High
reviewed the ten fixes and the captures, checked the save ownership and
guest lookup paths, and ran the full unit suite, type checks, scoped lint
and formatting on Boat. The reviewer confirmed all 14 landing controls
were visible on each requested screen. The lead also corrected the
existing Canadian spelling of the licence labels and accessible names.

## 2026-12-22 · Faster Checks

CI-R1 approved `c531e2d3`. Claude Opus 5.5 High matched all 683 Playwright
cases across the matrix and checked the failure gate. The reviewer ran
the save and archive tests on PostgreSQL 16, repeated the transaction
checks, inspected the screen-fit captures and verified the Firefox input
and landing cases on Boat. The review flagged runner variability and the
need to confirm PostgreSQL availability on GitHub. The follow-up adds
an explicit two-upload barrier for an empty slot as well.

CI-R2 approved `115ec5a0`. Claude Opus 5.5 High passed all 30 CI tests,
the expanded unit run and 37 PostgreSQL cases. Removing the second
history comparison made the new race tests fail. Removing the row lock
alone could still pass because one client could commit while the other
opened its connection. The follow-up holds the existing slot until both
database clients are waiting.

CI-R3 approved `7847f9b7`. Claude Opus 5.5 High verified the full workflow,
all 30 CI tests and all 37 PostgreSQL cases on Boat. Both save races passed
five times. With the production lock removed, both devices succeeded in
the occupied slot and the test failed on the duplicate publication. The
reviewer confirmed a running Firefox audio context with a measured signal
on the virtual output. The review singled out the third Chrome group for
timing checks and asked that the cancelled baseline be reported separately.

CI-R4 approved `2abf741b`. Claude Opus 5.5 High verified that the four
groups contain 61, 70, 40 and 54 distinct cases apiece for each browser
and exactly match its unsharded list. Removing a weight failed both
Playwright and the CI test. The reviewer confirmed the failure trace path
and zero retries, and flagged the need to check Firefox startup and the
slowest job across all engines on GitHub.

CI-R5 approved `be1341b7`. Claude Opus 5.5 High verified the recovery
case with a real audio signal in Chromium, Firefox and WebKit. Creating an
audio context during failure or making Restart do nothing each failed the
test independently. The reviewer confirmed that the recovery screen fails
ordinary launches and that the test reads the underlying browser error.
The new case covers a restart from ordinary entry. It does not exercise
the separate mode-link restart path.

CI-R6 approved `16509c6a`. Claude Opus 5.5 High checked the failed
WebKit measurement, confirmed the release budget and rejection rules
were unchanged, and verified the worker offset and pending-response
tests. All 14 release tests and five cold browser probes passed on
Boat. WebKit reported a navigation start of zero.

CI-R7 approved `a2dc2ea0`. Claude Opus 5.5 High confirmed the hosted
Firefox WebGL2 refusal in the trace, reproduced it with a fresh profile
and read back a rendered pixel with the input preference enabled.
Disabling WebGL entirely still prevented a context. The Firefox input
suite passed seven cases with the expected Chromium-only skip. All 30
CI tests passed. Device and release probes keep Firefox's defaults.

The CI-R7 follow-up approved `70ab581e`. Claude Opus 5.5 High ran all
37 PostgreSQL cases and the 36 in-memory cases. Both tests of concurrent
saves passed five times. Injecting an upload failure in either slot
reported the original error with no unhandled rejection. Removing the
test transaction's row lock still failed the wait for two writers.

## FO-R1 · Search and the first orbit

Claude Opus 5.5 High approved `3a6a8240` after reviewing the full diff
and the briefing, planner, abort and result screenshots. The build,
11 lesson tests, 22 Chromium entry, indexing and recovery checks and a
WebKit touch abort and retry passed. Two Chromium cases required isolated
reruns after concurrent test runs shared a results directory.

## FO-R2 · Cold restart and concurrent saves

Claude Opus 5.5 High requested changes on `61e78809`. Build, lint,
formatting, six Chromium and five WebKit checks passed. The returning
guest test missed the intended network failure in WebKit three times.
The reviewer confirmed zero intercepted boot requests and a successful
Sandbox resume. Leaving the flight document before intercepting the
request exercised Restart successfully with the original save intact.

## FO-R3 · Verified cold restart

Claude Opus 5.5 approved `d7b8029d` on 24 December. The reviewer verified
three WebKit repeats of the failed download and 56 Chromium and WebKit
checks of entry, indexing, installation and launch choices. The reviewed
tree `0b32444e` matches the merge at `7b29d3fb`.

## PRR-R1 · Guest switching and Earth Return

Claude Opus 5.5 High approved `9bd2f9ac` against `4ece3832` on 26 December
in an isolated checkout. The reviewer checked the history changes, the
desktop and phone captures and both recovery controls in Chromium and
WebKit. Two overlapping test runs lost their trace files on
`bx_hahgvw9q`. Clean Chromium and Firefox runs passed the two-device
journey and autosave-only guest recovery. The lead separately flew the
[full return and restart](../tasks/ops/public-release/HANDOFF.md).
Approval covers the patch. Native M8 evidence remains open.

## AS-R1 · Autosave controller

On 26 December, Gemini Neon High requested changes to the early controller
at `b2923875` against `678e2be5`. The reviewer ran checks and focused
probes in `bx_dwc3bkrb`. They found that a new scene could replace progress
before input, that interruption could skip a backup or lose elapsed warp
time, and that a hidden checkpoint could compete with its parent. Other
findings concerned paused retries, rapid uploads, lost receipts, the
archive lock, menu cancellation and warming and rearming the interruption
slot. The draft still had the old flight menu and stale message assertions.
The reviewer confirmed sandbox shutdown.

## AS-R2 · Browser transfer

On 26 December, Gemini Neon High requested changes to `2560bf7e` against
`678e2be5`. The reviewer found a test helper name mismatch, a risk of
promoting an older guest backup above a newer cloud flight, and a missing
check for an interrupted account flight. They also flagged non-atomic
transfer receipts, duplicate copies with different local revisions and
missing guidance after transferring in flight. The reviewer confirmed
session isolation and the three-version warning. The helper mismatch
was corrected while the review was running.

## AS-R3 · Gameplay recheck

On 26 December, Gemini Neon High rechecked the integrated gameplay
changes at `80706312` in `bx_gxfatuzv`. The reviewer accepted the
preview, backup, warp, clock, upload receipt, paused retry and cancellation
fixes. They reproduced a new edit colliding with the interruption copy
being retired and identified routine uploads bypassing the interval
when another mode needed attention. A separate observation concerned
shutdown with a pending write. The lead reproduced that before receiving
the report and kept the connection open for queued transactions.
The reviewer confirmed shutdown.

## AS-R4 · Transfer and history recheck

Gemini Neon High approved `a7ae6b30` against `678e2be5` on 26 December.
On `bx_z3aujbea` the reviewer verified the history endpoint and lock,
cloud ordering, account checkpoints and transfer receipts, then reviewed
the six integration captures. Type checks, scoped lint and formatting
and 150 unit tests passed. One PostgreSQL test ran separately with the
lead. The reviewer confirmed shutdown. The lead clarified how to resume
an interrupted flight and deferred the transfer count until the destination
passes its checks.

## AS-R5 · Recovery and upload recheck

Gemini Neon High approved `b172c1f6` against `80706312` on 26 December.
The reviewer confirmed the three AS-R3 fixes. A new write survives
retirement of the old checkpoint, shutdown defers the database close
for queued writes and a warning in another mode preserves the routine
upload interval. All TypeScript targets, scoped lint and formatting and
99 tests passed on `bx_8b7av8x3`. The lead ran the PostgreSQL case
separately. The reviewer confirmed shutdown.

## AS-R6 · Integrated review

Claude Opus 5.5 High approved `b172c1f6` against `678e2be5` on
26 December. The reviewer checked autosaves, account and scene changes,
resume, conflicts, receipts, cloud history and six desktop and phone
captures. The main TypeScript check and 78 tests passed on `bx_7sgtfzf6`
with the same database case run separately by the lead. The reviewer
confirmed shutdown. After review the lead refreshed the game and menu
captures, clarified the single previous flight per mode and replaced
export advice with the name of the menu that restores that flight.
The production planner and a separate orbit probe passed after the lead
kept the draft time visible as Moon course advice reappeared.

## AS-R7 · Retry order and overlapping uploads

Gemini Neon High requested changes on `7a644fe3` on 26 December.
The reviewer confirmed the retry order, slow-upload timing and hover
fixes. The build, lint, formatting, 150 unit tests and the Chromium
retry journey passed on `bx_8b7av8x3`. The reviewer confirmed shutdown.
The lead ran the database case separately.

The reviewer found that restoring an undated backup put a new date on
the queued copy, and a clock correction during storage could invalidate
the receipt. Both failed in regression tests before the correction.
The queue now preserves an unknown date. The server caps device dates
at the same instant used for the receipt. Tests also check ties, invalid
metadata and retrying the original request.

## AS-R8 · Restoring an undated backup

Gemini Neon High approved `22ffb31d` on 26 December. Restoring an
undated backup preserves its unknown date on the device and in the
cloud. If another flight has a known date, a new device offers both
flights. A change to the server clock during upload can no longer put
the flight date after its receipt.

All three TypeScript targets, lint, formatting, the production bundle
and 153 tests passed on `bx_8b7av8x3`. The reviewer confirmed shutdown.
The lead ran the PostgreSQL case separately and verified the choice
between dated and undated flights in two Chromium sessions.

## V-R1 to V-R3 · Interrupted coast saves

On 27 December 2026 UTC, Claude Opus 5.5 High confirmed the single-tab
conflict on `565a4a67`. Choosing the unnecessary recovery option also
rotated the previous flight. The first change covered an exit while the
slot transaction was in progress. V-R2 found that a page hidden just
before the transaction began could still reproduce the conflict.

V-R3 approved the revised reservation, which ties a checkpoint to both
the edit and its observed parent. The lead also tested an interrupted
signed-in write while offline and a background refresh racing another
tab. The independent recheck included a browser run outside its assigned
scope. Browser results in the handoff come from the Codex Astra passes.

## V-R4 · Restoration after transfer

Gemini Neon High found that the walker check used the filed site while
live flight used the ship position. On the v5 lunar fixture both files
placed the walker 5.15 m from the filed site. Their distances to the
actual ship were 4.907 m and 5.393 m. The first file passed the old
import check and failed to open. The lead reproduced the missing refusal,
shared the ship-derived site calculation with live flight and checked
downward gravity during static support verification. Both Chromium and
WebKit refused the first file without changing either slot and opened
the second twice. All 27 practice worlds still passed.

## V-R5 and V-R6 · Gameplay and integration

Claude Opus 5.5 High approved the short landscape HUD, coast notice,
location handling, representative flight captures and journey tests.
V-R5 independently checked the coverage data and ran 319 tests. V-R6
approved recovery and physical admission on the same pre-correction
candidate after all 269 unit files, type checks, lint and bundling.
Both reviewers noted that checking the displaced flight adds work to
the first replacement write when a backup already exists. Neither
review included the subsequent V-R4 correction.

## V-R7 · Start checks without a connection

Claude Opus 5.5 High approved the ship-derived walk origin and the
downward-gravity check after reviewing the integrated changes and
running 583 tests. The reviewer flagged a network dependency when a
new flight replaces a landed save and there is already a backup.

The lead disconnected Chromium before the first new edit. The old
Moon landing needed a module that was missing from the cache. The
game reported a storage failure and never saved Mars. The new code
keeps that earlier flight separate if the optional start check fails.
Chromium, Chrome and WebKit saved Mars offline, retained the docked
backup and reimported the exported Moon file after reconnecting.

## V-R8 · Preserved flights

Claude Opus 5.5 High approved the offline correction and ran 80 tests.
The reviewer flagged a stalled download using the whole save deadline,
and the difficulty of finding the kept flight. The lead reproduced a
stalled module request in Chromium. The new slot was still unchanged
after 15 seconds. The optional start check now has four seconds. The
Flights menu identifies **Preserved copies** after the write succeeds.
The owner of the write can still cancel it.

Chromium, Chrome and WebKit passed both network failures. The lead also
held the actual Earth coastline request open in Chromium and WebKit.
Both saved, retained the backup, exported the previous flight and
restored the exact landing site and fuel. Preserved originals remain
device-local and outside the bulk guest transfer.

The original reviewer approved the revised integration after a separate
type check, 80 passing tests in four suites and inspection of all five
screenshots. A slow check can put a healthy flight in **Preserved copies**.
In that case restoring the backup still loads the older flight. Exporting
and reimporting the preserved copy recovers the more recent one. Each
separate copy uses local storage. The review covered code and the supplied
captures. It did not assess physical devices or endurance.

The same reviewer approved the test-only correction after Firefox
reached the Moon surface before the test read the orbital selector.
The reviewer checked the new panel and storage assertions against the
game and retained the implementation approval. The lead compared the
two full patches. Only `tests/e2e/browser-transfer.spec.ts` changed
between `7cb64593` and `38d370e8` (SHA-256 prefixes of the source and
test patches). Both recovery cases passed on all five browsers.

The lead then found a separate way to lose the backup. Importing
a valid landing over an old damaged berth put the berth in the
backup slot and removed a playable walk. Chromium, Chrome and WebKit
all reproduced this. The corrected transfer now checks the previous
flight before allowing it to replace a backup, including after a cached
read. The originating device keeps the exact file separately when that
check fails. The cloud receipt and any existing preserved file are
compared inside the same transaction as the replacement.

The original reviewer approved this revision (`87706a73`, source and
test patch). All 82 selected tests and the app type check passed.
The reviewer examined the WebKit import and Firefox account captures.
The reviewer did not drive a browser or sign off on timing or devices.
The notice belongs to the returned header and may disappear on a new
inspection. The file remains available under **Preserved copies**.
The backup existence check precedes the transaction. A competing
in-game replacement also changes the observed slot and revision,
which the transaction compares before writing.

The [task card](../tasks/ops/game-verification.md) identifies the
independent environments and the [handoff](../tasks/ops/game-verification/HANDOFF.md)
records the integration results and limits.

## F-R1 · Flight controls, targets and station timing

Opus 5.5 High approved these changes on the source and test patch
`285df0b6`. The reviewer checked the Firefox capture, the test driver
and the shared layout measurement. Chromium still drives simultaneous
touch contacts. The Firefox held mouse and touch path cannot establish
how two fingers behave on a phone. The check still reports a deliberate
overlap of 0.125 CSS pixels.

The reviewer passed type, style and lint checks, 490 flight, interface
and core tests, and nine targeted tests. Two negative checks confirmed
that the station tests detect reuse on the wrong world and repeated
sampling at the same instant. The mission and visit log can use the
same committed reading because recording a visit leaves that state
unchanged. The first Firefox report predated the target-list changes.
The lead then checked the revised list on all five engines and repeated
the Firefox journeys on `659876db`. The optional full Firefox and Edge
command is in the [development instructions](../README.md#local-development).

## F-R2 · Visibility and the Observatory

Opus 5.5 High approved the graphics portion of `659876db` after reviewing
the source and the desktop, phone, WebKit and recovery captures. The
reviewer passed 360 tests across 51 files, all three type checks and
lint and formatting on the six files. A separate comparison of 16,384
stars covered the poles, seam, band boundaries, skipped entries and
overlapping stars. Both texture tiers matched byte for byte. Four
cancellations produced no texture. The reviewer confirmed that the
Earth draw ranges and admission charges retained their semantics.

The [assignments](../tasks/ops/game-recheck.md) identify the separate
environments. The [recheck](../tasks/ops/game-recheck/HANDOFF.md)
records the longer measurements. Neither approval certifies device
performance or heap stability.

## F-R3 · Timed flights and browser coverage

Opus 5.5 High independently scored the raw Chrome samples with a separate
implementation of the calculation. The two 600-second flights and both
halves of one 1,200-second flight on `659876db` passed. Every reading fell
in its own second, the minima varied and the live resource counts held.
The reviewer reproduced the two earlier failing windows on `87706a73`.
The narrowest margin was in minutes 11–20 of the new continuous flight.
These measurements cover software graphics on Linux for the stated
durations.

The reviewer flagged the new requirement to wait for the full Earth map
relative to `main`. The lead compared the endurance changes in the five
saved patches. The same map checks were already in both earlier failing
flights and all three new flights. The SHA-256 for the endurance portion
was `85453a86286aba4edb9527d1d7f1695aba528944227ce32889de2f9f80bde449`
in all five. No score threshold, sampling interval or flight action changed
between those runs.

All 20 browser groups exited successfully. The reviewer counted 1,373
passes and 37 exclusions and kept the 33 supplemental passes separate.
The lead matched every title to the fresh list, confirmed the extra cases
each correspond to one exclusion, and checked the multiline guard for
the contact-engine failure in [landing-flight.spec.ts](../tests/e2e/landing-flight.spec.ts).
It runs on the Chromium engine except the Chrome project.

The review predates the stress test that exposed an early simulated
page close in the new two-tab test. See the [recheck](../tasks/ops/game-recheck/HANDOFF.md)
for that change and the separate reruns on `793ec705`.

## EX-R1 · Exploration and Sandbox

Claude Fable 5.2 High approved `dd2383c5` on 27 December. The reviewer
confirmed the three original archive and cloud keys, a seeded guest
retry, a pilot's first upload to the correct slot and the transfer
path back to normal resume. Screens at 320, 390 and 1260 CSS pixels
showed no clipped or overlapping controls.

All three TypeScript targets, two seed tests and 27 Chromium checks
passed independently on `bx_vkyqwp9a`. The reviewer flagged a possible
expectation of a random start on every visit. The homepage now describes
the distant world's first objective. The briefing explains how to reroll.

Custom account launches require the exact mode and galaxy query pair.
Reloading before the first autosave can still return a pilot to the
previous flight or the Earth default, as it could before the change.

## PR 41 · Recovery and shared locations

CodeRabbit flagged a clock rollback, a mixed launch link and the
verification command. Both save cases failed in Chromium on `e82b299a`.
The [recheck](../tasks/ops/game-recheck/HANDOFF.md#pr-41-review) records
the corrections and the separate runs. The patch command now compares
with the recorded base and reproduces the earlier result after a commit.

## FA · Game fundamentals · 27 December 2026

**Changes requested on `925069d1`.** Claude Opus 5.6 High and Codex
GPT-6.3 Astra reviewed the game independently. The lead confirmed the
crash and retry losses in Chromium, reproduced the stale burn plan on
Chromium and WebKit, and compared the impact display with and without
a mission. First purchases in The Great Unknown and Saturn’s dust step
also need a viable path forward. The [six findings](../tasks/ops/game-fundamentals/HANDOFF.md)
include the controls, limits and acceptance checks. The 438 selected
existing tests passed.

## FG · Game fundamentals recheck · 27 December 2026

**Changes requested on `afa84fd5`.** Claude Opus 5.6 High approved the
checkpoint, burn draft, warning, drive and Saturn fixes. The original
landing survived two retries, but the second attempt erased a survey
flown on the first. The lead reproduced the loss in Chromium. The
revised save path protects both flights. The crash card also warns
that flying from the earlier checkpoint discards subsequent progress.
See the [verification record](../tasks/ops/game-fundamentals/HANDOFF.md#implementation-and-verification).

**Changes requested on `df1545df`.** Opus confirmed the original cases
and found two more after a restore and another crash. Restoring the
original could put a surveyed retry at risk in the backup. Restoring
the retry afterwards could put the original at risk instead. The lead
reproduced all four failures with the reviewer's guest and pilot probes
and all twelve browser cases across three restore orders. The corrected
archive passed the 16 probes and 56 Chromium and WebKit cases.

**Approved on `54fe948c`.** Claude Opus 5.6 High confirmed all six fixes.
In 1,040 sequences of 14 steps each, guest and pilot archives retained
every original and surveyed flight, its paired checkpoint and the correct
upload revision. The same probe on `df1545df` lost flights in 33 of 60
sequences for each profile. The review also passed 416 related tests,
five archive formats and the earlier 16 probes. Its storage tests used
an in-memory substitute. The lead used real browser storage.

The reviewer flagged a damaged previous backup as a separate limitation.
Chromium and WebKit reproduced the blocked retry. Both passed after
preserving the damaged original, including rollback when an unrelated
file occupied the destination.

**Approved on `4772edca`.** Claude Opus 5.6 High independently rechecked
all six fixes. The reviewer tested 12 forms of damaged backup in guest
and pilot archives, each through **Try again** and **Restore saved retry**.
All 48 cases failed on `54fe948c` and passed on the corrected archive.
Another 240 mixed sequences preserved every protected flight and damaged
original. The reviewer checked rollback on interrupted writes and reran
the 16 earlier probes. The related unit run had 833 passes and one skip.
The lead's full run with PostgreSQL passed all 2,626 cases.

The [final verification](../tasks/ops/game-fundamentals/HANDOFF.md#final-verification)
records the real browser tests and storage limits. In particular a
conflicting checkpoint or an original that cannot be encoded safely
still stops the retry save. No blocking findings remain on the six issues.

**Combined menu and launch retry approved.** Claude Opus 5.6 High verified
`f27dcb64` and the two production files changed in `6b53097a`. Of 228
startup simulations, 48 failed on `c5523f08` and all passed after the fix.
The reviewer ran 132 focused tests and 480 first-purchase journeys across
117 seeds. Each pilot could buy a jump drive or exchange for one and
leave for Sol. The reviewer checked the lead's phone and desktop captures
for the longer Exploration label. Browser runs are the lead's evidence.

**Uncertain coasts approved on `06080f6c`.** Claude Opus 5.6 High replayed
the 29.3-day Earth return. The forecast changed from uncertain to hazardous
around day 27.6. The old code treated the first part of the flight as clear.
An independent calculation agreed on about 5,800 paths around eight bodies.
The reviewer ran 202 tests and 140 sequences of 14 save operations, split
between guest and pilot archives. All 441 simulated write failures left
the in-memory store unchanged. These probes did not simulate failure at
the final database commit or competition between tabs.

On a trip from Earth to Mars the last confirmed clear orbit can still
be at Earth. The latest save remains available. Flying from the earlier
position replaces progress made on the way. A checkpoint already erased
by an older build cannot be recovered. An older tab may reject a new
interruption record marked `unchecked`.

**Clear orbits between moons approved on `d893aacc`.** Claude Opus 5.6
High compared 64,000 paths. Of these, 9,204 changed from uncertain to
clear. The reviewer sampled each changed path at 400 points and found
no entry into a moon's sphere of influence or exit from the parent's.
The reviewer also flew all four presets and ran 29 focused tests.

The lead separately reproduced two [Phobos impacts](../tasks/ops/game-fundamentals/HANDOFF.md#sandbox-orbits-between-moons)
outside its sphere of influence. This exposed a limit of the review's
gravity check. The follow-up checks the physical envelope on both
sides of the orbit as well.

**Surface and gravity checks approved on `8d07361a`.** Claude Opus 5.6
High checked about 322,000 orbits in Sol and six generated home systems.
All 237,015 orbits classified as clear stayed within the parent sphere,
above the parent's hazard envelope and outside the moons' orbital bands.
The independent calculation used the game's orbital elements. It checked
the forecast classification, leaving the ephemeris itself out of scope.

The reviewer also flew separate passes on both sides of the Phobos
orbit. Both forecasts retained checkpoint protection before surface
impact. The Earth return through the Moon's orbit remained uncertain.
All 83 focused tests passed. A planned burn near Phobos can now trigger
the existing encounter caution about 3.9 km earlier.

## Flight polish · 27 December 2026

Claude Fable 5.2 High reviewed individual parts of the integrated game.
The base was `5066be86`. Each verdict applies to the code and scope
listed below. The [flight checks](../tasks/ops/flight-polish/HANDOFF.md)
cover the later combined build.

| Pass | Reviewed | Verdict | Findings and follow-up |
| --- | --- | --- | --- |
| R1 | `3282ea52` | Changes requested | Stale tabs could fail to load. Importing a save could displace an earned backup. Several tests expected older controls and preserved files lacked useful names. See R8. |
| R2 | `3282ea52` | Changes requested | Late abort could leave the lesson stuck. A desktop action was invisible. Review could wrap and completion could be missed on reload. See R7. |
| R3 | `65b2299b` | Pass | Shared previews and occupied starts protected the original. Later changes name the fallback, distinguish recovery from cloud access and preserve a pending choice in the same tab. |
| R4 | `3cf4fb7e` | Changes requested | A paused hover check expected sound controls to be expanded. The ship and speaker needed more space at narrow widths. See R9. |
| R5 | `e5d85cdc` | Approved | Atlas, names, framing and Autopilot. Follow-ups aligned alias wording and partial ID lookup and kept Disengage on one line. |
| R6 | `e5d85cdc` | Approved | Earth Return, instruments and Observatory. Repeated Escape could cancel a prepared return. Fixed in `b278771a`. |
| R7 | `4dfe7152` | Approved | Both R2 blockers resolved. Backing out of a retry before executing could still lose credit. Fixed in `f27a7f72` and replayed via the button and shortcut. |
| R8a | `dc7f5bd2` | Approved | Paid jumps and multi-tab recovery. Recommended bounding a long startup. The third-tab trace located the delay after verification, during graphics startup. See R10. |
| R8 | `9d1052f2` | Approved | Backup retention, imports, cloud restores, stale tabs and copy identification. Guest copy export after signup is explained in `43760fba`. Local preserved copies can accumulate. |
| R9 | `aa85b48e` | Approved | Compact cockpit, sound controls, paused landing and hover. The signed-in test now reaches the account from Flights at 320 × 480. |
| R10 | `e76fb79a` | Approved | Graphics fallback, recovery and account copy. Separated the loading action from the terminal failure signal in `d2bebd31` and verified a real reload and slow Earth imagery. |
| R11 | `8d60924a` | Approved | Return to flight gives focus back on the closing event. The reviewer flagged other exits. The lead reproduced the gap after Execute and Engage in Chromium, Chrome and WebKit, and after Done in Settings in Chromium and WebKit. See R12. |
| R12 | `835d708a` | Approved | Accepted actions dispose of the panel before focusing the canvas. Rejected requests stay open. Reviewed held keys, gamepad, lesson, modal cleanup and the test deadline for two guest launches. Type checks, scoped lint and 389 flight and UI tests passed. |
| R13 | `3bdb4a49` | Approved | Reviewed original game frames, occupancy counts and the two test changes after R12. All five original findings were resolved in the supplied evidence. The reviewer flagged how a pilot might interpret switching slots, the timing of the cancellation check and the small amount of space left in the shortest cockpit. |
| R14 | `7e390bbd` | Approved | Checked the messages against active and destination revisions, checkpoint selection, invalidation and the supplied desktop and phone captures. The switch prompt makes no claim that a failed save succeeded. A flight that could not save resumes at its last good save. |

The lead repeated six control and recovery paths in each of Chromium,
Chrome and WebKit. All 18 passed. Keyboard control returns on the
activating event. The touch deck is drawn with the next frame. The
separate two-launch guest recovery test passed nine times with the
same per-save deadlines and a longer total test budget.

The eight onboarding cases also passed independently in fresh WebKit
processes. In `7e390bbd` the switch prompt names the active flight and
explains that the two save slots are separate. A checkpoint warning
names the affected slot. The cancellation test now compares the slots
again after returning to flight and reloading.

The lead checked both dialogs on a short screen. The additional
[crash card test](../tests/e2e/save-safety.spec.ts) in `4563c026` selects
Sandbox, switches to a slot without a checkpoint and then selects
Sandbox again. The note follows the choice and only the final selection
gets a rewind request. Chromium, Chrome and WebKit passed all 12 checks
in that file. This test was added after R14.

The lead also repeated the revised cancellation check in three layouts,
including [landscape in Linux WebKit](../tasks/ops/flight-polish/evidence/switch-wide.png).
The full three-browser run passed the recovery and practice landing
cases. After that run, a midnight rollover exposed a date assumption in
the test. A [next-day flight](../tasks/ops/flight-polish/evidence/next-day.png)
checked the stored date, a second launch and the original survey. After a
separate timeout on a busy Chrome worker, all six focused repeats of the
three-layout hover passed with the additional Manual check. These later
changes affect the tests alone.

## Basic gameplay review · 28 December 2026 UTC

**Changes requested before promotion.** Twenty Claude Fable 5.2 High
assignments compared `af13e740` with `5066be86`. The [task cards](../tasks/ops/basic-play.md)
identify the scopes and Boat leases. Codex GPT-6.3 Astra drove the game.
Claude reviewed code, ran selected simulations and inspected supplied
frames. BA20 also reviewed fresh evidence from these flights.

The earlier R1–R14 verdicts applied to individual scopes and revisions.
The runtime did not change after R14 at `7e390bbd`. BA10 examined the
nine later test changes. The two earlier Earth Return journeys exercised
the separate re-entry experience. They did not establish that the ordinary
Moon round trip left a usable ship.

The [file index](../tasks/ops/basic-play/coverage.csv) maps each of the 190
changed paths to a reviewer who reported reading the relevant changes
or inspecting that evidence. It records the late tests separately.
Several reviewers omitted parts of their initial brief. Later assignments
covered gaps in the diff. A row records review coverage only. The reviewers'
test runs overlap. No individual ran every path or read the whole project.

| Review | Main evidence and disposition |
| --- | --- |
| BA1 | Distant armed burns block warp. The lead also confirmed loss of progress earned during the countdown. |
| BA2 | The flight computer can fly a valid burn after the tutorial stops recognizing it. An attempted backwards burn met a station in the browser. |
| BA3 | An unclaimed interruption copy can keep the chooser coming back. Reproduced through three new device revisions. |
| BA4 | A lapsed session silently uses the older device save. Reproduced with a simulated provider and two profiles. |
| BA5 | Touch and standard pads lack keyboard attitude holds. The desktop tray leaves focus on its toggle. |
| BA6 | The starter return and some interplanetary trips leave too little fuel for service. The lead reproduced the Moon return, Mars arrival and an unaffordable Meridian transfer after jumping back to Sol. |
| BA7 | Landing and station probes handled bad approaches and departures. Ascent help still teaches landing. |
| BA8 | Refresh can change the selected mode. No new blocker identified in camera, sound or rendering lifecycle. |
| BA9 | HUD and capture review confirmed the three-Escape path. On touch the lead reproduced Frame closing the tray while Recenter keeps it open. Contrast over a lit station hull deserves a device check. |
| BA10 | All nine late test edits examined. Date comparisons can share assumptions with the implementation. The crash-card test substitutes a slot predicate. |
| BA11 | Preserved copies and stale-writer checks held in probes. Restoring an active slot can leave the old flight playable without saving. |
| BA12 | A prompt retry can earn lesson credit. The unexecuted node can expire. A delayed, executed burn exposes the failure. |
| BA13 | Station and landing panels checked against captures. The foot shortcut and ascent text need corrections. The lead confirmed the Earth Return change of mode in Sandbox and verified that the original Earth flight went to backup. |
| BA14 | Launch and cloud claims reviewed. On a new device skipping a slow check can create an unrelated flight. |
| BA15 | Six save and account journey diffs and the archive lifecycle tests examined. The mode test expects the newest saved slot on reload. |
| BA16 | Twenty-two other browser journey diffs examined. The tray test restores focus itself. Opening flight decks from Pause intentionally resumes play. |
| BA17 | Remaining menu styles, milestone tests and control evidence reviewed. A tagged location can lose the clean-link option. |
| BA18 | A second simulation found no workable refuel or jump from the depleted return orbit. The lead flew via Far Lantern, serviced the ship, made the return on the second attempt and completed a jump. |
| BA19 | Three layout diffs and all 16 changed source test files examined. The 251 tests in those files passed. No material correction to the lesson finding. |
| BA20 | Reviewed prior claims and new gameplay captures. Recommended holding promotion. The lead verified that 45 minutes was a chosen lead time and repeated the save failure at the default 60 seconds. |

See the [reproductions and proposed checks](../tasks/ops/basic-play/HANDOFF.md).

## Gameplay repairs · 28 December 2026 UTC

The [basic gameplay review](../tasks/ops/basic-play/HANDOFF.md) identified
the failures. The [assignments](../tasks/ops/gameplay-repair.md) name the
isolated Boat leases. Each row records a fresh Claude Fable 5.2 High
review of the integrated tree against `28e6e9c2` within the stated scope.
A verdict applies to that scope and revision. Subsequent changes and
tests are called out separately. Live accounts and native Apple hardware
are outside these results.

| Pass | Revision | Verdict | Finding and follow-up |
| --- | --- | --- | --- |
| RA1 | b1c81901 | Approved | Countdown records load disarmed. Protected restore and interruption copies survive. Simplify offline resume when the flight is unambiguous. |
| RA2 | b1c81901 | Changes requested | A clock correction could put an interrupted guest flight behind its parent on transfer. G34 checks lineage. G35 carries an explicit start through sign-in. |
| RA3 | b1c81901 | Changes requested | A lesson at warp could report a successful burn as missed. A late attempt needed a direct replacement. Fixed in 42556261. |
| RA4 | 86bb6225 | Changes requested | A standard pad hold could cut landing power. G32 guards heading changes in the dispatcher. |
| RA5 | 64dd6712 | Changes requested | The starter return worked. After a reload the Mars approach could demand stranding consent despite retaining a fare. G33 repriced capture and the lead added arrival help. |
| RA6 | 64dd6712 | Approved | Station service, emergency assistance and jump arrival. Checked 1,392 dry orbital quotes and varied the arrival geometry. |
| RA7 | 64dd6712 | Approved | Stormwatch lift, report filing and transfer. Checked a saved berth through the trip to Shepherd. |
| RA8 | afbf9c07 | Approved | Earth Return and the held decision. The explicit Earth request still needed to survive restart and refresh. G38 changed this. |
| RA9 | afbf9c07 | Approved | Fast repeated the ordinary solver steps and yielded at events. The lead made the cancel command work during a burn too. |
| RA10 | 6c5877f4 | Approved | Both RA3 cases passed. An unfired abort followed by a replacement still needed work. See 0f857e0d and RA17. |
| RA11 | a0358438 | Changes requested | Startup distinguished similar saves. Signup still hid which version was incoming. G36 and G37 extended the comparison to transfer, retry and restore. |
| RA12 | 57a99e25 | Changes requested | The phone decision was usable. Short laptop layouts still clipped the leg table. The lead removed a second scroll area in a50a9f56. |
| RA13 | 58fd8451 | Approved | Mission guidance, docking estimates and paid high orbit. G39 later checked long-range capture uncertainty. The lead clarified tow pricing in fef0ac83. |
| RA14 | 563700e0 | Changes requested | A reward could still look saved during 311 seconds of departure guidance or in a stale tab. G42 ties the warning and receipt to the local writer. |
| RA15 | aaf76405 | Approved | G32 fixed the conflicting pad commands. G41 then took up the manual handoff from hover. |
| RA16 | ff25ef94 | Approved | Mars reload and capture quotes passed. In 963 checks no quoted reserve exceeded actual fuel. G44 and G45 address the completion message and real reload evidence. |
| RA17 | 3e6ce2e0 | Changes requested | Review saved burn followed by a time edit still lost lesson credit. The lead fixed the retry in 2c6d3da0. |
| RA18 | a5e817d4 | Approved | Clock correction and competing saves through signup and account transfer passed. G49 addresses misleading recovery advice for a blocked guest flight. |
| RA19 | fef0ac83 | Changes requested | A tow assertion was stale. The Earth restart contract needed an update. G46 addresses an immediate second refresh after Continue. |
| RA20 | 4ec20fc0 | Changes requested | Same tow assertion, corrected in 6103ac54. Of 63 long routes checked, four warned of capture risk. Two of those missed Mars. The model gives estimates. |
| RA21 | eca26a69 | Approved | Rechecked the four short laptop cases, phone layouts, visible legs and consent. |
| RA22 | eca26a69 | Approved | Verified the retimed burn earns credit once and Fast cancels during a burn. The lead followed up on Reset, custom thrust and editing an armed countdown in 86ae3e28 and 97ddae1c. |
| RA23 | bc1abb77 | Changes requested | The competing-writer race was fixed. An old exit receipt could survive a confirmed Earth restart and silently restore the old flight. The lead reproduced this and a stale offline test, then fixed both in 84aa231b. |
| RA24 | b1e72ae2 | Changes requested | Hover worked. A stick nudge in Settle, climb or terminal Approach still cut power. G47 and G48 address steering and damping with trim. |
| RA25 | 61aa2b8c | Approved | Confirmed the verified reward receipt, full departure and stale writer handling. The unrelated tow failure is covered by 6103ac54. |
| RA26 | 65680e16 | Changes requested | Steering after a paid lift could immediately bring back a fuel stop suggestion. The lead reproduced that in simulation and WebKit. 9f57f1be used the existing approach allowance. RA32 rechecked it. |
| RA27 | 7543bebc | Changes requested | A stale test offered a time-only repair after adding a Normal burn. d63c6434 checked both reset and correct timing. G51 followed up on custom edits in an unfired lesson. |
| RA28 | db2892ad | Approved | Continue revalidates the chosen slot through repeated reloads. A confirmed Earth restart retires the old receipt. |
| RA29 | a52ce870 | Changes requested | Level, Manual or a small stick input could still drop the ship while Approach settled or Rate coasted after Launch. 02b95962 covered both intervals on the Moon and Mars. |
| RA30 | a52ce870 | Changes requested | The survey result and fuel hint coexist. G45 expected superseded messages. a921c714 updated them. The review also reproduced a 503 kg change after reloading an arrival. G52 reconsidered the capture budget in both flights. 9d04003c checked the revised warnings. |
| RA31 | f3a57b04 | Approved | G49 points to the correct archive when a guest interruption blocks transfer. Both signup and account previews were inspected. |
| RA32 | 01646a80 | Approved | After service, Depart and Move clear spent about 47 kg across all five stations. A lifted ship spending normal steering fuel no longer suggests the stop it just made. |
| RA33 | 6b4bb12d | Changes requested | Reopening Orbit with M could miss a correctly revised burn after its delay shortened. G53 now checks the unfired node and its forecast again. RA41 has the combined lesson. |
| RA34 | 2c946afa | Changes requested | The 1 m/s boundary still cut thrust in a braking Approach. 0b97f9ff maintains hover trim while upright through both coasting and braking. Rate can arrest a continuing descent. |
| RA35 | 6b4bb12d | Approved | Manual Moon course through an orbital sample and guest export. The lead repeated the four burns on 9d04003c in Linux WebKit. A surface landing is a separate check. |
| RA36 | 2c946afa | Changes requested | The G52 capture budgets held across 235 comparisons. Reloading a depleted ship during the earlier solar coast could refuse a viable route. G54 tested Mars and Venus in both directions of the comparison. |
| RA37 | 9d04003c | Approved | Archive, interruption, repeated refresh and pending rewards. Probed the real storage code over an IndexedDB substitute, plus 93 focused unit cases. Native exit timing is unverified. |
| RA38 | 9d04003c | Approved | Accounts, guest recovery, clock corrections and launch choices. No live Clerk session. Follow-ups include Flights menu refresh, common link tags and an explicit transfer consequence. |
| RA39 | 9d04003c | Approved | Earth Return, mode boundaries and controls. The reviewer read the integrated tests and captures and ran 132 unit cases. G56 follows up on gamepad and brisk-walk collection. |
| RA40 | 40653c43 | Changes requested | On phones a second tap on Quote could accept a tow or spend fuel. The lead reproduced the defect and guarded Confirm in 95548871. RA47 approved. |
| RA41 | 40653c43 | Changes requested | G53 worked. Correcting an incorrect first Add such as 20 m/s or T+65 could still leave a successfully executed burn without credit. G60 restored the link to the lesson draft. |
| RA42 | 42d9bb2b | Approved | Verified the warning states and timing of earned rewards, stale writers, Fast and the narrow instrument captures. The lead checked both Moon reload paths and the Mars arrivals independently. |
| RA43 | 42d9bb2b | Changes requested | Hover trim was correct. At Mars a cue below 40 m could come after the last braking opportunity. The lead reproduced this, advanced the warning and allowed time to take over in d81ae2ce. |
| RA44 | 42d9bb2b | Approved | All 36 marginal Mars and Venus journeys captured when flown through or reopened on either solar coast. Further fuel reductions caused real misses on trips marked at risk. G59 flew the saved Mars case through service. |
| RA45 | cc6c6f88 | Changes requested | Unfinished survey advice pointed straight to Earth even when a full tank could not cover the trip. G61 and G62 check routes away from the Moon. |
| RA46 | 7f6728eb | Approved | Browser transfer ownership, replacement selection and shared locations. A transfer into an empty account slot could skip the active-flight warning. G63 checks this case. |
| RA47 | 4dfc9b06 | Approved | Paid and free confirmations, fuel checks, focus, touch and pad paths. The lead tested the double tap and a deliberate confirmation on two phone layouts. |
| RA48 | 4dfc9b06 | Approved | Loaded flights, refresh and protection of occupied slots. A simulated write from a disposed scene could clear another scene’s choice. The normal switch drains outstanding writes. The lead is guarding both cases. |
| RA49 | 9c108d45 | Approved | Walking, brisk movement and controller collection. Input probes included standard pad mappings and changed keyboard bindings. Physical hardware still needs a pilot. |
| RA50 | afeb16f6 | Approved | Replayed simulated solar and inbound Mars departures and reviewed the campaign, Stormwatch, manual lunar flights and reload tests. The stored 14,400 kg run has a small timing difference from a fresh one. Repeat all browser journeys together after integration. |
| RA51 | daa816c8 | Approved | Inspected G01–19, including the seven Stormwatch records. Some captures show older language and the field mission pointed to a panel already open. |
| RA52 | daa816c8 | Approved | G20–39 and the shared flight captures. Noted old Earth Return and capture evidence, the need for a program list cue, and a possible second tap on high orbit. G66 reproduced the tap. |
| RA53 | daa816c8 | Changes requested | G40–59 and the lead captures. Identify old states and distinguish stranding from missing orbit. Also check critical warnings, compact environment text and the phone sound prompt. |
| RA54 | 0820f335 | Changes requested | The revised takeover allowed time to brake, but the site warning could suppress the cue. The lead reproduced this in three engines, fixed it in 97dad7a6 and reran all 39 landing panel cases. |
| RA55 | 0820f335 | Approved | The first Add corrections, coasting into the window, comparison, manual changes, abort, custom plans, skip and retry. |
| RA57 | 8dde8e00 | Cancelled | Transfer decisions and the G63 regression move to OP02. |
| RA58 | c3849368 | Historical | Reviewed manual course timing and instruments before the reviewer change. Superseded by the Opus pass. |
| RA59 | 5dae4374 | Cancelled | The late writer guard and entry checks move to OP01 and OP03. |

## Integrated gameplay reviews · Opus 5.6 High

The owner specified Opus 5.6 High for all reviews. The earlier RA notes
are investigation history. Two running assignments were stopped and
their Boat leases deleted. RA56 was never assigned. Independent Opus
reviews start with the full changes since `28e6e9c2`, including the
behaviour covered by earlier passes. The [assignments](../tasks/ops/gameplay-repair.md)
include test and evidence review. Codex GPT-6.3 Astra runs the browsers
and provides captures. Some earlier reviewers ran headless browser tests
on isolated Boat sandboxes despite the Astra computer-use rule. The
integrated browser checks are repeated by Astra.

| Pass | Candidate | Decision | Scope and follow-up |
| --- | --- | --- | --- |
| OP01 | `812d1d82` | Changes | Earned rewards, checkpoints, interruption and late writes passed. Four station tests expected the old objective. `3e5e2024` checks the new text and all other journal fields. |
| OP02 | `812d1d82` | Approved in scope | Transfer selection, pilot ownership, preservation of the active flight and G63. `2c678cfb` later retained the slot for sign-in from custom seeds. Simulated accounts only. |
| OP03 | `812d1d82` | Changes | A refreshed shared or rejected link could hide the flight chosen in Flights. `63071ba9` covers both valid and rejected previews. Also flagged the four station assertions. |
| OP04 | `812d1d82` | Changes | An armed wrong plan cancelled before ignition could prevent credit even after correction. `6c8d1c4d` tracks the unfired attempt. |
| OP05 | `812d1d82` | Changes | Burn timing, cancellation and warp passed. The heading menu marked Face target while guidance steered. `4e0d959f` explains takeover. Four station assertions also failed. |
| OP06 | `31e0c340` | Changes | Completed surveys suppressed fare advice, and an onward jump could leave no way home without warning. `80202758` and `aa2f4d75` address the guide and confirmation. Also flagged the four station assertions. |
| OP07 | `31e0c340` | Changes | Landing, takeover and braking passed. The same four station assertions blocked approval. Additional observations concerned transient manual thrust and the free-fall warning time. |
| OP08 | `77602ff7` | Approved in scope | Transfer solver, price, revised risk text and solar return. Of 119 simulated journeys 118 reached orbit. The remaining Saturn attempt warned of a possible miss. Follow-ups cover priced refusals and a bound Titan arrival. |
| OP09 | `ee8859c2` | Gameplay approved, tests pending | Station transfers, service, departure and the tow economics passed. Recheck the four station assertions. Noted negative closing speed on distant approaches. |
| OP10 | `ee8859c2` | Changes | A closed landing deck still let Face target appear selected during surface assist. `4e0d959f` shows the assist instead. `e44f52ca` also handles brisk-walk Pause and unused pad buttons. |
| OP11 | `ee8859c2` | Changes | Confirmed Earth Return from a tagged URL reopened the preview. `63071ba9` handles those exits. `71f61d6d` corrects the Railway instructions and conditional messaging. |
| OP12 | `ab002b92` | Changes | Recounted G64, G68 and G75 masks. The G75 frames passed, but later lesson stages lacked measurements. Flagged a likely collision between cockpit tips and feedback and proved a standing landing reminder could suppress impact warnings. G79–81 follow up. |
| OP13 | `71f61d6d` | Approved in scope | All G01–19 handoffs and images. Rechecked seven G16 records and recomputed the lift and Saturn prices. 2,904 unit tests passed, three skipped. Followed up on older captions and the heading dialog. |
| OP14 | `ef9bebf6` | Approved in scope | G20–39 and the shared evidence, including all 56 index entries then present. Rechecked the Saturn and Mars cases. Corrected the earlier tow and Lalande captions. |
| OP15 | `6fa68725` | Approved in scope | G40–59 and the lead evidence. All three saved Mars flights reached the reported orbits. 2,911 unit tests passed, three skipped. The lead clarified earlier steering labels and the two captions. |
| OP16 | `3efcaa4b` | Approved in scope | G60–76 and lead additions. Rechecked all 62 indexed stills, 28 retained masks, 36 G75 records, Titan and Jupiter costs and all handoff links. Flagged an old tap highlight, two contract omissions and unclear provenance on the engine trade. |
| OP17 | `e44f52ca` | Approved in scope | Rechecked OP04, OP05 and OP10. Of 90 lesson sequences the 75 corrected burns earned credit once each. No invalid award. Checked 3,000 two-pad cases and eight regressions against the old code. G75 added a pointer back to Orbit. `3fe54453` clears the heading menu overlap. |
| OP18 | `76ae598a` | Approved in scope | Rechecked OP03 and OP11, including tagged links, older checkpoints, interrupted recovery, seed handling and Earth Return. A follow-up concerns refreshing during a jump or service before the first write when a different interruption is reserved. |
| OP19 | `ef9bebf6` | Approved in scope | Rechecked OP06. About 110 combinations of fitted fares, survey state and location. Confirmed the last fare warning, Sol advice and attainable local funding. G78 follows up on advice in transit and after arrival. |
| OP20 | `ab002b92` | Changes | Rechecked OP01, OP02 and OP09. Autosaves, device and session ownership, loss warnings, date handling, transfer costs and all four station assertions passed. The station range display used the rate of approach to the collar even behind the station. |
| OP21 | `76ae598a` | Changes | The Titan route, fuel flag and 366 simulated resumed transfers passed. Refuelling advice could suggest a station for a journey beyond a full tank, or omit Refuel at 11,000 kg in Sandbox. G82 addresses the advice. |
| OP22 | `3efcaa4b` | Approved in scope | Checked range against 20,000 simulated states across five stations. Collar motion and capture remain separate. Replayed control transitions, compared braking cues against simulated descents, checked four corrected station assertions and inspected the four heading views. Spin can still reduce recovery time. The lead removed a native tap highlight from the heading popup. |
| OP23 | `9b3b5335` | Approved in scope | Verified flight adoption, interrupted service and paid jumps, survey and fare guidance, including 12,600 combinations with journal validation stubbed. A reserved recovery can keep the last verified flight and lose only the unsaved change. The lead followed up on coasting advice and the lunar receipt. |
| OP24 | `01ba0ac8` | Changes | Recounted G79 and G80 masks. Level preserved the warning, but repeated refused heading holds could still hide it until a hard landing. The lead added input tests, a limit on far-future hover alerts and the combined lesson counts. Additional cockpit feedback is under test. |
| OP25 | `9b3b5335` | Changes | Confirmed the G82 departure and refuelling corrections. Reproduced 46 lost Saturn choices in 137 Phoebe departures. The lead corrected the climb window in `8177aaba`. G83 and G84 cover a missed pass, fuel on a finite braking burn and travel beyond Jupiter. |
| OP26 | `8177aaba` | Approved in scope | Verified the Phoebe correction and 150 flights from 181 moon departures. All eight interrupted climbs were recognised. Confirmed survey and sample recovery at touchdown and checked 240 cases of trading during flight. A high manual lunar flyby still suggested a trade. The lead reproduced it and added a passing regression in `289d5cf4`. |
| OP28 | `da04634a` | Changes | Verified G85 and the refused-hold correction. Simulation exposed two warning gaps after releasing assist and during atmospheric descent. G88 reproduced the lunar failures. G89 showed six atmospheric impacts with only drag text in Chromium and WebKit. All six now warn. G90 checks the missing cockpit result. A script installed Pillow against the review brief on the disposable Boat. The reviewer removed it, repeated the mask count with the standard library and deleted that sandbox. |
| OP29 | `62b951a4` | Approved in scope | Verified G83 and G84, including 20 arrivals with both fares, the updated guide and the older journey tests. A spent target could still hide the better survey. A useful refuel hint was missing late in a 953 kg Jupiter approach. `4ad5dde4` and G87 address these cases. The two guide captures are indexed in `da04634a`. |
| OP30 | `583a53b4` | Approved in scope | Confirmed the lunar fix, alias test and opening Observatory check. On distant seeds 1, 7 and 42 the guide still suggested a trade during transfer. Also flagged weak capture and a missing sky worker test. `e2e8fc8f` checks both starts against the flight computer limit. G86 added retarget and disposal tests. |
| OP31 | `f5a1067b` | Changes | Confirmed G86, high passes and interrupted journeys. The course check hid a useful scan during a low flyby. At a settled high point of a returning orbit the journal could still suggest selling the engine. `d635ef7c` checks current range on a flyby and keeps a reachable survey on a settled orbit. |
| OP32 | `1a61323d` | Approved in scope | Checked OP29 and OP31 against the ship. Compared 1,728 passes with actual full-tank alternatives. Flew interrupted Mars and Venus arrivals and 12 distant passes. G96 follows up on a deliberately reselected spent Moon and a distant shield trade. After a missed pass a refill is deliberately withheld by `24ca2ef3`. |
| OP33 | `9688e054` | Changes | All OP28 cases and 100 varied descents confirmed real danger remains visible near the ground. A fall from 60 km over Mars crashed at 239 m/s despite braking on first alert. A healthy lunar Approach displayed over three minutes of red guidance. G94 and G95 address these distinct failures. |
| OP34 | `982dc2b7` | Changes | Recounted 60 masks. The burn, its result and the Moon coast now clear the physical cockpit display. Predicted the panel could still cover the readings on collection, abort and Finish. The lead reproduced all three in Chromium and added a flight through these stages. G98 covers the intermediate sizes. |
| OP35 | `47db2704` | Changes | Verified a page exit during replacement. A competing tab could win the recovery key and leave this tab asking for a choice after the device save had succeeded. An offline pilot could get a repeat choice too. No overwrite found. G93 addressed both. |
| OP36 | `336c2d11` | Changes | Verified eight closed-panel Mars recoveries and eleven lunar approaches. Opening the landing panel could hide the braking cue until 5 km. A refused Approach or To orbit also cut thrust. G99 and G100 take those cases. |
| OP37 | `336c2d11` and `6d53c325` | Approved in scope | Verified G93, including a competing insert, offline reload, stale and changed pilots, missing IDs and a failed recovery. A key reserved before launch could still cause an extra choice while saving. Browser and live account timing were outside the review. |
| OP38 | `982dc2b7` | Changes | Verified Jupiter advice, trade eligibility and 48 descents to dust range. At about 475 kg the next scan could close the trade that funds a 250 kg jump. G101 checks drive level before the scan. |
| OP39 | `b568a403` | Approved in scope | Confirmed the late Mars capture and the later miss in G97. Compared 23,999 local quotes and flew 85 changed cases after refuelling. All reached orbit. The quote explains an immediate option, which can expire during a delay. |
| OP40 | `dbb91aee` | Changes | The initial fix helped an immediate Earth Return on slow graphics. Six separate stalls could force a lower resolution even on a 59 or 118 fps display. Added a regression and let overlapping prompt frames repay the count in `da4ad8fb`. |
| OP41 | `c2b646b7` | Changes | All 44 Mars falls recovered. The panel retained lunar and Mercury forecasts. Refusing Approach or To orbit preserved position, throttle and fuel. On three generated worlds too heavy for hover the open panel still hid the forecast. On a fourth, Rate could cut thrust. G105 covers both. |
| OP42 | `6944b2d8` | Approved in scope | Replayed 192 exit and relaunch combinations with simulated storage. Confirmed the exact edit requirement in `515d3608`, preservation of an existing Continue choice, the offline warning and refusal to touch another flight's interruption. A newer unsaved edit can still need a choice or be lost if recovery is already occupied. Requested a browser check as the write lands. |
| OP43 | `737e9286` | Changes | Confirmed the two original Unknown seeds and 1,224 additional states. On four later Venus departures the first recommended scan still closed the only trade that funded both jumps. A separate elongated orbit needed only a change to the low point. Assigned G103 and G104. |
| OP44 | `737e9286` | Changes | Verified zero covered instrument pixels in all 36 supplied follow-up frames for OP34. Identified untested changes of layout on warp or a missed burn, plus a potential collision with Inspect at Finish. The lead reproduced both, and a second collision between the completion buttons and the physical console at 390 × 560. |
| OP45 | `e37d1cb4` | Approved | The complete arrival rehearsal removed all 583 false refill offers in two independent samples. All 35,749 accepted low-tank quotes stayed identical. Some viable offers still had no hint. A separate solar route could bypass the check, and two extreme estimates missed in flight. One probe had a suspect epoch. G107 and G108 check these separately. |
| OP46 | `9234e672` | Approved | On the same renderer at `5167c0f1`, all 19 pacing tests passed. Across WebGL and WebGPU simulations, brief stalls caused 169 unnecessary resolution reductions before the correction and none afterwards. Persistently slow frames still triggered the fallback. |
| OP47 | `48b8890e` and `b2b1cc04` | Approved | Both open and closed controls warned on the same tick on 12 deorbits. Refusing Rate retained all braking and the reason cleared when hover became feasible. No previous warning disappeared across 21,991 lighter ship checks. Verified the held input test still detects sustained power. The lead integrated the required companion as `720599d6`. |
| OP48 | `b302bd85` | Approved | All four OP43 Venus departures made both paid jumps and reached Meridian service. All 103 recommended low passes in six synthetic seeds reached a viable Sol quote. A smaller eccentricity of 0.09 still got a cautious Change altitude estimate beyond its fuel budget. The adviser explicitly says to decline that estimate. |
| OP49 | `188d7c91` | Changes | Confirmed the OP44 fixes in the captures. At 471 × 511 the CSS assigned the same row to the lesson and active guidance for a pilot's own burn. The overlap could block Abort, even though the guided burn was clear. Assigned G111. Also reported the same formatting failure as OP50. |
| OP50 | `188d7c91` | Format correction | Approved the behaviour after OP42. The new browser tests intercept the real IndexedDB completion before the game callback. The signed-in test now verifies the exact saved edit before checking ordinary reload. The reviewer reproduced the interruption window with simulated storage. Required only Prettier wrapping in the test, applied in `cde595e8`. |
| OP51 | `a2c7b77e` | Approved | No failed refuel offers remained among 1,500 refusals. None of 3,769 accepted simulated flights missed orbit without a warning. A few extreme arrivals could still spend a quoted fare to achieve capture. Assigned G112 to check the remaining fuel and consent. |
| OP52 | `aaae236b` | Approved | Confirmed the seed 47 brake, the Venus routes and long ellipses. All 13 recommended burns on constructed starts reached Sol. Three continued to Meridian and refuelled. The guide still declines to recommend some manually possible passes in circular or short-period orbits. Nine ordinary completed transfers arrived on long ellipses. |
| OP53 | `3a70c852` | Approved | Across 7,632 interrupted and synthetic moon approaches, 3,367 accepted quotes stayed unchanged. All 83 new refill offers reached orbit after refuelling. G115 checks four ambiguous early correction costs. G116 checks the directions out of low Jupiter orbit. |
| OP54 | `6375c1ab` | Changes | Confirmed the split-screen Abort tap and original OP44 repairs. Deliberately hiding tips could put the log across the target. The lead also reproduced the suspected overlap on phones, tablets and laptops. Assigned G113, G114 and `942ee209`. |
| OP55 | `bccf2eca` | Approved | Five additional synthetic Jupiter arrivals had promised at least one fare but left only 30–33 kg. G112 added consent on all five. No successful capture in 230 simulated approaches fell below the new quote. One miss had a warning. The estimate can ask for consent even when a flight will keep a fare. |
| OP56 | `bccf2eca` | Approved | OP50 formatting fixed. Confirmed interruption before the game callback and the ordinary and replacement backups. Of 3,155 simulated reloads without pausing, 342 needed recovery. All retained Mars. All 605 paused reloads resumed normally. The reviewer used Playwright test discovery once despite the narrower brief. It launched no browser. |
| OP57 | `9360c979` | Changes | Verified OP54 near Earth and flagged the missing lesson outside Earth orbit. The lead reproduced guidance covering the instruments on the distant start with both a custom burn and Autopilot. |
| OP58 | `0a721f16` | Approved | Matched the correction, approach and capture charges. All 160 synthetic orbits allowed a tow, lift and two outer moon quotes. All 40 lifted Europa checks failed. The higher orbit refill exception prompted `e07fc99b` and the estimate display check in `1c87b138`. |
| OP59 | `6a85853e` | Approved with follow-up | Ran 318 checks and 240 Jupiter starts. All 33 inner moon refusals solvable by an in-place refill warned about the berth. Both outer moons were ready on all 24 lifted quotes. Flagged older Hyperion advice and a missing lift option near Io, addressed by G118. |
| OP60 | `528def5b` | Approved | Verified G117. The coast callback reversed the intended save order in 33 of 358 visible simulations. All 358 paused cases preserved the slot. A later Earth save preserved the Sandbox interruption in all 716 trials. |
| OP61 | `8fc2cabb` | Approved with follow-up | Confirmed the G118 correction and four captures. In 450 Jupiter starts all 309 suggested lifts led to a ready estimate after simulated service. All 76 Saturn warnings and 50 refill suggestions were justified. Found 16 other viable departures via Shepherd and some missing hints in Io's band. G119 addresses the first group. |
| OP62 | `69b0a047` | Approved with follow-up | Rechecked OP54 and OP57 on the closed cockpit. Compared 108 warp states and all supplied captures. Calculated a potential obstruction with Controls open and two short portrait exceptions. The lead reproduced the open tray obstruction and assigned the phone checks to G120–122. |
| OP63 | `7b64fc0b` | Approved with follow-up | Verified 142 checks, four station visits and 65 Shepherd hints. In 18 of 160 priced Jupiter refusals with no lift suggestion the ship was approaching a moon. Confirmed the conservative guard. At Saturn, 16 of 25 refusals in a wider sample could send a pilot straight back to the station. |
| OP64 | `897ba271` | Changes requested | Approved the steering fixes in the supplied frames and checked 195 UI and audio tests. Predicted collisions between the enabled sound strip and Abort at 471 × 511 or the log at 1280 × 720. The lead reproduced both and found a related portrait obstruction. |
| OP65 | `897ba271` | Changes requested | Rechecked G120–122 and the touch hover correction with 263 tests and 17 captures. Flagged periapsis behind the open tray and predicted Disengage covering Pause during an unfinished tutorial on short phones. G123 covers that state. |
| OP66 | `1955e5af` | Approved with follow-up | Both near-Shepherd regressions failed with the old code. 144 checks passed on the fix. The reviewer coasted both departures at rest relative to the station. Quotes were ready at the 1-day and 2½-day checks. Skipping Move clear can carry a ship beyond the 30 km station reading and bring the detour advice back. |
| OP67 | `37a87d8d` | Approved | Rechecked OP64, the phone fixes, all sound phases and the actual Mute test. Passed 644 UI, audio, game and onboarding tests plus the production build and static checks. Recommended checking an active guided lesson on a wide display and the edge of the physical display with safe insets. |
| OP68 | `5bc1f5f4` | Changes requested | Rechecked G123 and the home indicator adjustment. Verified six masks, 644 tests, typechecks, lint, formatting and the bundle. Predicted a remaining hit conflict when the landing deck hides the lesson. The lead reproduced it on the Moon transfer. |
| OP69 | `4d748557` | Approved | Rechecked OP68 at 24 sizes from 320 × 480 to 470 × 900 against the code and eight captures. Verified 644 UI, audio and game tests, all three typechecks, ESLint, Prettier and a fresh bundle. Suggested checking powered guidance with both panels open on a tall phone. The lead ran the browser checks. |
| OP70 | `7ffe0b14` | Approved with follow-up | G124. At 14 starts no flight tested just below the new fuel threshold could hover. All three eccentric flights just over the full quote succeeded. 739 checks in the wider run. Requested a longer-lived late refusal and noted that marginal trips, especially a ship already falling, can spend fuel getting back to orbit. |
| OP71 | `2ad6582e` | Approved with follow-up | Verified the powered panel and sound change against 56 projected instrument faces, 662 tests, three typechecks, lint, formatting and a fresh bundle. Predicted a remaining obstruction with an unanswered invitation and both panels open. The lead reproduced it on a 390 × 844 cockpit and added Pause to the tall burn test. |
| OP72 | `ce1a0891` | Changes requested | The 537 tests, project checks, touch menu and first lunar replay held up. Over water at 400 km a site warning can push the actual reason for a refusal below the keys. The reviewer sampled the opening Earth orbit and found the competing warning at 295 of 370 points. G130 covers this conflict. |
| OP73 | `669ebb25` | Changes requested | The invitation and Manual takeover held up. Across 1,031 tests plus six probes the reviewer found that the deck could say thrust was off during powered flight after reaching orbit or when paused during a guided descent. Also flagged stale engagement and awkward cancellation messages. See `1db11345` and [G129](../tasks/ops/gameplay-repair/G129/HANDOFF.md). |
| OP74 | `020735ab` | Changes requested | Independently flew from Far Lantern to a supported landing and back to orbit. All 35 hard blocks intercepted burns that would hit and 1,232 tests passed. At 2.5–3.75 m/s opening speed or 0.8–1.0 m/s sideways the burn still reached the station with no caution. G133 checks the time of crossing. |
| OP75 | `13867033` | Changes requested | Verified OP70 and OP73. Found a refusal that still quoted the old fuel after full service. The lead added the station trip to the regression tests. A paused local assist could still show an amber impact warning during an intentional coast. G131 checks the braking margin. |
| OP76 | `adcfdf75` | Changes requested | G128 preserved the reserve at 7,900 kg, and 514 tests passed. With Damp and 10× warp the same good orbit failed on every request. A second Approach could report failure over a good first order. G132 covers those cases. |
| OP77 | `5de67386` | Approved with follow-ups | Verified the delayed refusal clears after a transfer, survives cancelled quotes and stays readable over water. 1,009 tests passed. The lead reproduced three further issues with a rapid third tap, the left edge of Modes and a two-line refusal at 390 × 700. |
| OP78 | `d800ac55` | Changes requested | G131 covered the healthy Moon and Mercury coasts, but could suppress the paused warning when a small amount of fuel was left. It also flagged a powered Mars ascent above the atmosphere. Assigned G134. |
| OP79 | `fb2c6787` | Approved with follow-ups | Verified G128 and G132 at both planning speeds. All 14 accepted approaches in the sweep hovered, all four refusals preserved the tank, and 494 repeated requests flew a single burn. Night or a mark could halt a pending check. A request just after the dialog's 250 m descent could report a false change of control. Assigned G135. |
| OP80 | `92316c26` | Changes requested | All OP74 reproductions passed. Two further departures met the station during alignment or after drifting back from outside the lane. The lead reproduced both and required a real fender contact when proceeding through the caution. |
| OP81 | `74e2de62` | Approved with follow-up | The revised crossing check fixed both OP80 misses. Of 115 departures, four with two manual moves back towards the station still grazed the side before ignition. The lead reproduced these. In `ab6c36d1` the estimate matched fender contact or clearance in 24 diagonal approaches. |
| OP82 | `e00264b6` | Changes requested | Verified the 390 × 700 refusal and the supplied landing views. Repetition after a slow fuel check could take control back by accident. An apparently clear slope could destroy a settling ship. The reviewer also lost the step above 10 m and encountered rising ground. Assigned G138, G139 and the lead. |
| OP83 | `a046054b` | Changes requested | G134 warned on low fuel with Approach and cleared the healthy Mars ascent. Rate at 3,500 m with 100 kg still lacked a warning while paused, and Settle showed one on a safe touchdown. Assigned G137. |
| OP84 | `461042e0` | Changes requested | Verified G135 but found X losing its effect during the fuel check and the wrong prompt while already descending. A selected pace could disagree with the actual pace. The lead reproduced both missed stops on a 375 × 553 layout. G136 and the lead fixed all three issues. |
| OP85 | `a046054b` | Changes requested | Verified the OP81 fixes. The warning could disappear as the pilot passed the front face and could miss a graze after ignition. Three new journey checks failed before the integrated fix. |
| OP86 | `35123162` | Approved | Verified all OP85 reproductions. In 649 further flights, all 139 contacts had a warning or block. The old close-in check gave 56 extra cautions, all optional. The 25 trips following Move clear made a safe departure. Flagged the wording if the fender interrupted that manoeuvre. |
| OP87 | `44354bb5` | Approved | Verified the OP84 cases including an abort on each side of handover, trim while paused, the 250 m descent and pace. All 437 related tests passed. Reviewed the short phone captures. The lead added an explicit final fuel assertion for both inputs. |
| OP88 | `54f1e965` | Changes requested | Verified Settle, powered liftoff and the OP86 recovery prompt. A trimmed hover drifted up enough to erase a low fuel warning. Pilots following the first warning could already be too late to land. G140 handles the warning and G141 tests actual recovery. |
| OP89 | `1d994bc8` | Approved | The OP82 hover, falling and rising terrain cases passed, including an uphill collision outside gear control. A pilot following the deck controls on a simulated display landed in 463 of 470 flights. Seven were still searching at the time limit. No crashes. All 60 powered launches reached free flight. Changing direction still matters. |
| OP90 | `a7176788` | Approved | All 24 sequences of repeated taps after normal or delayed handover failed with the old deck and passed with G139. Other taps, Enter, Cut, X and deliberate overrides still worked. Inspected the paired captures. All 239 related tests passed. |
| OP91 | `30931e98` | Changes requested | Verified 466 recoveries after an early Approach. At 40 m six descents lost their fuel warning, slowing to the suggested speed exhausted the tank, and trim or a pause at low hover could hide the risk. G144 and G145 price and fly the slow finish. The lead keeps the warning and controls visible on short phones. |
| OP92 | `6453f03b` | Changes requested | Verified all OP91 cases. The low fuel line could still hide the stop instruction during a sideways move or replace the next step over rough ground. A hover at 3 m could lack the landing step with gear down, and Settle could show a false impact warning. G149 flew the cases. The lead changed the panel and tested the controls. |
| OP93 | `de2d02a3` | Approved | Reproduced the lost paid jump and refit on the old build and verified the recovery copy at reveal, ownership, cancellation, offline retry and sound checks. Flagged a second slow storage open without a warning and a stale offline notice during upload. G148 takes the former. The lead now ends the offline notice when the save service responds. |
| OP94 | `6aab1e80` | Changes requested | The original OP92 cases passed. Stopping a slow traverse instead of settling when the fuel margin ran out still cost the ship. Some safe corrections also triggered a false impact alert. The lead and G150 repeated the late moves on the controller and gear. |
| OP95 | `12829456` | Changes requested | Confirmed the 13 kg Moon survey. A stock Mars pilot was still advised to climb without fuel for orbit. A low lunar valley or a Sandbox refuel could also allow a pilot to finish after the strip suggested a saved flight. G151 and G152 check the available actions and fuel. |
| OP96 | `8f7cd2a5` | Approved | Both OP93 cases fixed. A 3.5 s archive open queued the paid arrival copy at reveal. A hung open ended the wait and allowed a retry. Conflicts, cancellations and account checks held. The cloud notice stayed pending through an eight second upload and showed success only with a receipt. Checked the code, simulated stores and clocks, full unit suite and G148 still. |
| OP97 | `3cafb311` | Approved with follow-ups | Fixed the three OP94 cases. All 384 clear Moon and Mercury approaches with prompt reactions landed. No comparison lost a previously successful landing. The delayed trial covered 188 of 288 planned starts. On Io a 3 m hover could hide a needed warning. Braking also caused some false alarms on low gravity worlds. G153 and G154 address these cases. |
| OP98 | `f1fb6edd` | Changes requested | All OP95 reproductions passed. A pilot with the resources to buy a jump drive on the ground could still see Check saved flights. Small moons with no room for orbit also lost the next step. Closing the panel during a coast could suggest To orbit. G155 covers the advice. G156 tests the real route. |
| OP99 | `11f16748` | Changes requested | Verified the dry scan and sample after reload, flight advice, paired controls and eight new stills. The dry landing deck could still hide File report or the next step on foot. In the valley four starts from 280 to 500 kg landed intact even with a delay to file while hovering. |
| OP100 | `92612bcc` | Changes requested | Verified the four G153 Io recoveries and the G154 braking and turning corrections. On rough ground a Mars pilot could still lose the fuel warning. In an 8 m hover in air the warning could leave less time than needed for Settle. G157 covers both. Retain Zero rates at high drift after a late response. |
| OP101 | `5c8d9234` | Changes requested | Confirmed upgrade costs, fares, the trade and service. After a first reading the instructions still sent four small moons’ pilots into the ground. An installed drive could divert a pilot before the first scan. At the minimum fuel for a drive offer, three seconds to Cut could cost the return fare. |
| OP102 | `63fd5721` | Changes requested | Both original hover cases passed. Near 4–5 m on rough ground the climb tip still used the fuel needed to land. A slow sidestep worked in 18 of 18 static trials on Mars and the Moon. The blank-page control also supports treating the WebKit process failure separately. |
| OP103 | `b4ba3fce` | Approved | Checked 14,784 dry landed states, controls on foot, warning priority and File report after reload. The receipt amounts, trade, steps and 13 stills agreed. No browser or device run by this reviewer. |
| OP105 | `cd3daf8d` | Changes requested | G161 covered the delayed Cut on Mars, the Moon and Io, including the trade. On Triton, a drive 1 pilot could lose the Galaxy instruction as the ship coasted clear, despite having fuel for both jumps. G165 follows that climb. |
| OP106 | `54b94b77` | Changes requested | G162 kept the wins on the original two sites. With three seconds per control and a blind choice of direction at 4.5 m, only 67 of 160 rough-ground trials landed. The warning left little time for the crossing and braking. G166 and G167 check earlier cues and several directions. |
| OP104 | `db3af988` | Approved with follow-ups | All four second readings filed after a restore and the ships survived another revolution. On the lightest Mimas and Miranda launches a three-second delay could leave the ship escaping while the brief assumed a descent. The landing panel could also suggest Approach again after reaching hover. |
| OP107 | `c0a839b8` | Changes requested | The planned course worked in 16 altered or late flights. With the planner closed, a generic impact warning hid both the advice to review the burn and the recovery step after missing it. |
| OP108 | `49b2ec73` | Changes requested | The Triton coast now leads to Galaxy at all three sites. During a separate automatic climb with a drive fitted, the strip could tell the pilot to interrupt To orbit or check saved flights. Without intervention the same ships reached orbit. |
| OP109 | `84d5abb0` | Changes requested | Earlier warnings improved stationary landings. On 22 of 399 moving starts the deck offered Settle while braking and then suggested a climb over uneven ground. Three of the 22 landed. Keep the fuel allowance while braking and descending. |
| OP110 | `6e333fce` | Changes requested | Confirmed the missed-turn warning, first reading, 1× final approach and four recoveries after a late Cut. A deliberate departure with one reading could hold a pilot at 1× for 24 minutes and an accidental escape for 26. The mission also suggested landing on a clear outbound burn and climbing during gear contact. |
| OP111 | `5ae5ea13` | Approved | Six assisted ascents kept the correct cue. Nine takeovers and three Triton departures worked. A restored manual flight can still have a valid Scan objective alongside an impact warning. The checks ended at Galaxy. |
| OP112 | `c79ed165` | Approved | All nine planned departures on Enceladus, Mimas and Miranda accepted 100× immediately and left in 5–15 seconds. The 22 late Cut checks needed at most two presses. All three missed burns slowed for Approach and landed intact, and two below-mean sites kept the landing cues. Flagged a possible missing warning on a second takeoff for recheck. |
| OP113 | `db3dd124` | Changes requested | The drift case landed, but a late switch to Zero rates put the ship just below the 3.5 m threshold. It lost the fuel warning and got a climb instruction in 27 of 481 difficult approaches. Separately, a Mars landing stalled on two pads for more than two minutes. |
| OP114 | `7c205b06` | Changes requested | Confirmed that the prompt clears on confirmation and a fresh launch gets its own warning. With Rate or Level active behind a closed panel, pressing warp could sound an alert without leaving a readable explanation. Holding a steering input also swallowed the instruction. |
| OP115 | `ee5c177b` | Approved | Opus replayed the Deimos climb, Rate, Level, throttle, six held axes, pause and fast coasts. The earlier objections cleared. 1,141 tests passed. A successful retry could still leave a refusal visible for four seconds. The lead addressed this in `3de44878` for OP118. |
| OP116 | `662751eb` | Approved | Opus restored and launched all 598 old-mesh landings. None of 1,363 paired hazard cases changed result. Rare diagonal poses can take longer to settle. The original Mars site now parks, saves and launches. |
| OP117 | `c085d560` | Changes requested | The original Io case now lands. Three seconds of extra hover fuel could switch the stop to a fatal climb. Tapping late could also withdraw a usable sidestep at a powered hover below 3.2 m. G174–176 cover the two cases. |
| OP118 | `5f8fa6fc` | Approved | The pause, atmospheric and landing assist refusals cleared on acceptance. Hull damage, burn completion and hold-release notices survived. The Deimos escape still took a second press. 596 tests passed. The reviewer examined relevant excerpts of the project notes and omitted the plan. |
| OP119 | `1cebd6e5` | Approved with follow-ups | The steering keys kept their size and the horizon stayed lit. Opus verified the five stills, state transitions, readings, typechecks and a 1,175-test run. The reviewer flagged the missing pause view and automated check for restoring the panel. The lead reproduced the covered readings on Pause. |
| OP120 | `615e60dd` | Approved with follow-ups | Both Io regressions cleared in simulation. All 103 tests in seven suites passed. A 3.4 s late stop went from no successful heading to all four. Tapping after 3.7 s could still leave the ship too low for a sidestep. The pilot still chooses a direction. The reviewer used four G176 stills, read excerpts of the project notes and omitted PLAN. |
| OP121 | `cb14f8c2` | Changes requested | The cockpit timer and takeover message were clear. The default chase summary and disabled keys could still cover them. The reviewer checked the stills and CSS, ran 51 tests and read selected sections of the project notes. The lead reproduced both overlaps at 320 × 568 and 375 × 553. See [the chase comparison](../tasks/ops/gameplay-repair/EVIDENCE.md#the-default-camera-during-pause). |
| OP122 | `3214c49c` | Changes requested | Verified the chase and cockpit repairs from OP121. The full suite exposed two failures in the flight test double after the HUD method changed. A scratch repair passed all six tests in that file. The reviewer requested a passing full suite and suggested checking the log at 375 × 667. The lead [checked the log](../tasks/ops/gameplay-repair/EVIDENCE.md#pause-on-a-taller-phone) and typed the test double against the HUD. |
| OP123 | `12f61cc5` | Approved with follow-up | Across 276 matched flights the earlier stop cue retained every previous success for a pilot waiting until clear. Five failed on both builds. A pilot following the text literally could stop too soon and lose the ship. Both the prompt Settle and −0.2 m/s cases fell from 24 to 17 successes in 24. Seven suites passed 104 tests. The reviewer used simulations and read selected project notes. G178–180 and the lead [checked the crossing](../tasks/ops/gameplay-repair/EVIDENCE.md#when-to-stop-moving-sideways). |
| OP124 | `290e5227` | Approved with notes | The guest and account launch prompts matched selection, expiry and changes between tabs. Opus used a small model of the page and storage, inspected eight stills and passed 41 tests, lint, formatting and three type checks. The lead added the [Linux WebKit return](../tasks/ops/gameplay-repair/EVIDENCE.md#a-fresh-guest-on-a-phone) and verified the deployment smoke check tests visibility. The reviewer read excerpts of the docs and suggested naming the other device first in the lower cloud note. No live account test. |
| OP125 | `c0a65fdf` | Changes requested | The 1 m/s cue and phone layout were readable. On steep ground, a low fuel warning told pilots to stop before the footprint cleared. 31 of 373 matched steep flights lost a landing. The 10° cut-off also interrupted an ordinary Rate turn on Mimas. A test had asserted the wrong advice. Opus ran 107 tests, types, scoped lint and formatting, reviewed four stills and modelled the panel text with the flight controller. No browser, device or distant-start run. G181–G185 rechecked the failures, including the real panel and the return to hover. |
| OP126 | `1df9da9f` | Approved with follow-ups | Both OP125 reproductions landed. Opus followed the deck with the real simulation and supplied DOM, recovering Io with 103.17 kg and Mimas with 13.10 kg. On additional steep 8 m starts 72 of 144 landed, up from 18 of 144 on `c0a65fdf`. Long slopes and patches too brief to stop on can still cost a landing. Passed 125 tests, three type checks and scoped lint. The reviewer read excerpts of the docs, viewed three G184 stills and ran no browser. Follow-ups covered formatting, the explicit climb speed, the row after Zero rates, the rules in the docs and a late tap on the Moon. |
| OP127 | `d907d751` | Approved with follow-ups | Confirmed reward capture precedes the archive read and that the legacy ownership guard prevented competing tabs from overwriting a copy in 150 of 150 simulated attempts. Ran 131 targeted tests twice, 519 wider tests, three type checks, lint and formatting. In the storage model some immediate exits during a prior save missed the sample and injected quota failures sometimes left a stale interruption. G189 and G190 investigate both. Selected docs only, no browser or live account. |
| OP129 | `bba6f9e2` | Approved with follow-up | Replayed 64 approaches with sliders and repeated taps. Confirmed +1, Zero rates at 7 m and the next controls. Inspected the axes and ten guest frames. Found that the target could disappear at +0.1 m/s, costing 3 of 64 landings. Confirmed the narrow Moon patch can still pass while braking. Passed lint, format, three type checks and 3,387 unit tests with three skips. Selected documents, stubbed elements, no browser or live account. |
| OP128 | `198e7375` | Approved | Replayed 624 matched approaches. Holding an existing stop keeps the control stable as fuel falls. It does not raise the general landing rate. Reproduced two narrow-patch losses. At Io k1001 a low reserve could leave only a hazard, with no affordable manoeuvre shown. Checked Settle, the new guest journey and landing stills. Passed 3,387 unit tests with three skips, three type checks and scoped lint and formatting. No live browser, save code or full project documents in this pass. |
| OP130 | `676a324f` | Approved | The +1 m/s cue stayed through partial taps. In 256 selected pairs on Io, the Moon, Mercury and Mars, eleven gained a landing and none lost one. At one low-fuel Io site, a three-second response still ran out of fuel. The check found no consistently safe move to recommend once the reserve ran low. Checked the 320 × 480 still, 130 unit tests, types, lint and formatting. No browser or live service. |
| OP131 | `0e7baf96` | Approved with follow-ups | The ordered store model kept 300/300 samples at the current receipt. Recovery after failed and overlapping writes used the right owner. A newer edit during verification, a failed delete or an earlier message still leaves a brief interval before a new capture commits. A slow delete can delay a notification. A later Chromium run lost the sample. G191 reproduced two possible orderings. The original failure did not identify which occurred. See `0ede9a43` and `df9bfe0a`. |
| OP132 | `5128b3ff` | Changes requested | Checked cancellation, loading unarmed, warp, the second reading and recovery across three moons. Confirmed that an interrupted turn can leave 80–131 m/s of drift. On Enceladus and Mimas, the named Approach refused, then Descend also refused. Rate and Zero rates restored eligibility. The probe ended 60 seconds after acceptance. See G193 for the later touchdown check. Passed 856 scoped tests, main and worker types and scoped lint. No browser. |
| OP133 | `bcbbaf12` | Approved with follow-up | Checked landing, input and homepage changes plus the related tests. Confirmed the expected choices and both cloud messages using a stand-in page. Checked the two phone captures, simulated held thrust and verified that restoring old behaviour failed the tests. Passed 272 focused checks, type checks, scoped lint and formatting. The takeover test checked the text without proving it was visible. The lead added the assertion in `314243cd`. Partial full suite, no browser or live account. |
| OP134 | `41d0ef0a` | Approved with follow-ups | Verified control edits, save ownership, visibility assertion and 3,394 unit passes with three skips. In 1,500 mixed orderings the model no longer lost samples at the receipt with no competing copy. Another tab can still own the interruption. A targeted probe also found two variants after resuming or a failed refresh. The lead reproduced both and changed the comparison in `b4eb3044`. No browser or live accounts. |
| OP135 | `2f026ad0` | Approved with follow-ups | Replayed ten aborts on Enceladus, Mimas and Miranda. Seven reached hover, three were intact at the time limit. No refusal loop or crash. Three completed turns stayed free of braking advice. Checked G194 stills, 375 focused tests, all three type checks, lint and formatting. Recommended fixing early Rate advice above 4.5 km, the inaccurate promise of slowing near orbital speed and the unexpectedly long wait. The lead addressed these in `bd80b36d` and the panel-to-scan transition in `bcf27882`. No browser. |
| OP136 | `a17d5b9e` | Approved | Verified that an earlier or resumed interruption can retire at the receipt, leaving newer progress dirty. Passed 140 targeted and 1,070 broader checks, three type checks, lint and formatting. Five negative controls each failed tests. Across 3,000 artificial orderings per build, no stale guarded read remained for a claimed copy, a legacy claim or a failed refresh without a newer copy. Failed cleanup, competing progress or a fresh quota failure during cleanup can still need a read. No browser or live accounts. The reviewer reported one `npx --no-install` command and an npm update notice. No package installation was observed. |
| OP137 | `9129dfa4` | Approved with follow-ups | Reviewed the two engine captures, pending and verified HUD counts, accessibility, collection range and the restoration of secondary readings. No material issue in the active lesson. Requested evidence for the earlier failure and suggested measuring invitations, Height, target changes and receipt expiry. The lead reproduced excess coverage in the invitation and on changing warp, then retested both. No browser or device run by the reviewer. |
| OP138 | `a9da6aea` | Approved with follow-ups | Replayed 15 interrupted survey turns on three moons, checked seven deck views and passed 243 tests. Approach accepted all four handovers. Flagged a high Rate hold with the panel closed and a Mimas reading that opened before a long stop. The lead reproduced both. See [the recovery flights](../tasks/ops/gameplay-repair/EVIDENCE.md#the-landing-panel-and-the-second-reading). |
| OP139 | `c86a9d29` | Approved with follow-ups | Confirmed the invitation and survey fixes against both engines, 11 stills and 284 tests. Asked for an earlier target change, sound controls during the Moon coast and the longer return-to-Earth prompt. The lead found the latter above budget in chase view and [replayed the change](../tasks/ops/gameplay-repair/EVIDENCE.md#moon-coast-after-collecting-dust). |
| OP140 | `cd32343e` | Changes requested | The new Cut warning lost to the routine landing reminder in five early holds. All 86 focused and 237 adjacent tests passed but the Enceladus assertion inspected only the warning. Verified both Mimas paces through Scan, Approach and full-integrity touchdown, the Moon invitation counts, retargeting and supplied sound stills. Requested a check of the displayed text, corrected evidence and a phone replay. |
| OP141 | `97768532` | Approved | Compared 612 paused flights to uninterrupted twins on the Moon, Mars and Enceladus. No incorrect power, advice or warnings and no control bleed. Reproduced a false Thrust off warning on the old build. All 517 selected tests passed, plus five lunar crossings including two longer than 45 seconds. Lead supplied phone stills. A newly chosen Rate speed can show zero until its first tick, including without Pause. |
| OP142 | `758b3592` | Approved | Rechecked OP140. Across five holds the Cut cue was visible every tick for 40 seconds. Found no changes to warning text, urgency or thrust across 294,912 synthetic states. All 316 focused and adjacent tests passed. Reviewed both phone captures. Flagged the heading hold refusal and the later Scan cue as nonblocking follow-ups. |
| OP143 | `680f01fb` | Approved with follow-ups | Replayed five holds against the previous alerts. Stop rotation displayed the refusal for four seconds and Cut returned. A 75% stop showed Scan at 45°. Checked all 12 stills, 558 tests, dry fuel, cockpit glyphs and 614,400 priority comparisons. The panel reminder still covered keep-orbit and drift advice in two other holds. Cooling and gear messages could cover Cut in synthetic cases. No browser run. The reviewer reported one `npx --no-install true` invocation outside the brief. |
| OP144 | `0f345d0e` | Changes requested | Verified the clear orbit, drift, retarget and landing paths. Both Approach runs landed intact, 783 tests passed. On a climb Rate can coast at 0%. The closed view then read “Thrust off” for a full minute instead of showing Approach. With no matching step a bare forecast displaced the reminder. Checked 14 stills and real controllers. Mars, Io and the Moon valley were outside this replay. |
| OP145 | `60e8143f` | Approved | Replayed OP144 on Enceladus and Mimas. The 0% coast kept the applicable Approach or drift instruction and the no-step case retained the controls reminder. Checked three phone stills, 787 tests and 2,027,520 synthetic warning states. No urgency, throttle, refusal or receipt regression. The Moon run was equatorial. Low flights at Io and Mars did not enter a held survey. |
| OP148 | `ae791aba` | Approved | Rechecked OP44, OP65, OP73, OP121, OP122 and OP140. Compared 25 supplied stills and the projected instrument face. All seven deliberately broken behaviours failed tests. Four temporary input checks passed, including mixed keys and touch. Confirmed the landing journey test is needed for a quick thrust tap. Passed 3,409 tests with three skipped on the ordinary run. No browsers or physical devices. |
| OP146 | `ae791aba` | Approved | Rechecked OP20 and OP35, transfer guards, sign-in, history and the saved countdown. All four device flights survived transfer, retries, simulated faults and competing saves. Ordinary run after restoring source passed 3,409 tests with three skipped. No real IndexedDB or Clerk. The lead confirmed that archiveLifecycle.test.ts also checks protectRecovery on the account write. The reviewer briefly placed temporary probe files on the Pi outside the assigned location, removed them and ran the checks on Boat. |
| OP147 | `ae791aba` | Changes requested | All ten allowed ascents and 207 station departure probes supported the corrections. Six constructed slow flights on Mars and Io ran dry before a pilot could land on the first warning. The atmospheric check began only at 40 m. Simply turning it on at low speeds saved all six on the reviewer’s trial. Asked for manual, level and fast flight checks too. The original run passed 202 targeted tests. |
| OP149 | `ae791aba` | Changes requested | OP31, OP107, OP140 and OP144 held. Mimas lost the next scan cue in a terrain forecast after 2.8 real seconds at 100×. Three later interrupted turns on Enceladus and Mimas accepted Scan at 1× while the strip showed only an impact forecast. Asked to keep the warning prefix and show Scan or the retarget step when it is available, with checks on the actual strip. |
| OP151 | `5bf911f4` | Approved | Reverted the coasting fix on Boat and reproduced all four failures. 249 survey and UI tests and 658 related tests passed with the fix. Nine Enceladus and Mimas turns kept the next step, with braking ahead of scanning. Checked G198 stills. Flagged a separate loss of automatic slowdown after the second reading. At 100× two filed flights hit the ground. Dry tanks, pending burns and a closed Level hold can take priority over Scan. No live browser or atmospheric survey. |
| OP150 | `ffc6c864` | Approved with follow-up | Opus 5.6 High landed all 135 Rate flights on five worlds in air, including 104 on the Approach cue. No flicker in 184 descents. Five focused files passed 145 tests and a broader run passed 822. The station and ascent probes from OP147 still apply. Level can climb through the 5 km limit while the player reacts. Recheck rising trim and advice there. The reviewer read the relevant handoffs, logs and progress, skipped three project references and used tests and supplied stills only. |
| OP152 | `9b334d62` | Approved with follow-ups | Reproduced three crashes after the second Scan by reverting the warp change, and the missing dry Scan cue by reverting the HUD. All 30 survey and 273 related checks passed on the correction. Filing, accepting Ground truth and an empty tank kept the slowdown. A clear Mimas orbit and an escape both allowed 1,000×. Confirmed Abandon still removes the mission guard. Zero rates can take minutes. Read two G200 phone captures. No browser run or full landing. Boat deleted. |
| OP153 | `c2f0ad66` | Approved with follow-ups | Reproduced the nine failed recoveries with the old warnings. All 83 landing reserve and 346 related tests, type checking, lint and formatting passed. In 189 simulated climbs, all 131 that followed the first action landed, including 35 beginning with Cut. The other 58 either received no action or deliberately ignored prompts. Drift above 0.5 m/s, heavy climbs beyond 10 km and late returns can lose guidance. Requested updated interface notes. Read G195, G196 and G199. No screen or touch test. Boat deleted. |
| OP154 | `8975de62` | Approved with follow-ups | Confirmed the missing orbit was test-only. All four guidance owners worked with the supplied orbit. On the Moon with 300 kg, three seconds at full power took the ship to a 5,828 m peak and a crash, while 13% led to a 1,677 m peak and a landing. A 900 kg control landed. Manual Cut after 1.5 s worked, after two seconds failed. The independent Mercury replay matched the 4,955 m Cut and return, and the six supplied captures fit. It also identified the wait at hover missing from the written recipe. The lead recorded that wait, the results for the three browsers and the distinction between trim and full thrust, and added a check for the actual instruction. Opus ran 83 reserve and 161 related tests, main types, lint and format. Only the separate reruns count after an interrupted check. Manual only in the Moon replay, no browser use. |
| OP155 | `3884dec5` | Approved with evidence corrections | Replayed the Moon Cut instruction in Level and Manual, checked the quiet climbs, three Mercury stills and the intentional hover wait. Passed 83 reserve tests, five risk tests and 190 related tests. Found no material launch regression in source. All six slow launches were the first pass on a sandbox, a distinction hidden in pooled medians. Asked to separate them, include prior timings and alternate build order. No browser run or native performance claim. |
| OP27 | `a6812a95` | Approved the integrated repairs | No material regression or unresolved serious finding from the original five. Verified the 109-file build, the 269 matching files in focused review builds and the lead's reported results. See the [flight checks and limits](#final-gameplay-review--29-december-2026-utc). |

### Final gameplay review · 29 December 2026 UTC

Claude Opus 5.6 High approved the repairs from `28e6e9c2` through
`a6812a95` for observed playtesting. The reviewer confirmed the
[build and test records](../tasks/ops/gameplay-repair/HANDOFF.md#what-was-checked-on-the-combined-build).
The production files came from `c2f0ad66`. Only documentation and a
landing panel test had changed since that build.

- All eight simulated stock Earth–Moon–Earth trips returned with
  about 1,138 kg despite different departure waits. All eight could
  reach Meridian by tow. All 300 sampled low or empty orbits around
  the five station worlds offered a tow. In 20 complete trials a dry
  ship took a tow, docked and filled the tank.
- A saved countdown retained the sample, four data, two resources
  and a 10 m/s plan. The engine stayed disarmed for the next 90
  seconds after reload. The ship used no fuel.
- Across nine reading delays, including attempts that began with the
  wrong burn direction, each qualifying burn that fired earned credit
  once. Reverting the countdown, tow, reserve and lesson timing fixes
  separately made the corresponding tests fail.
- The reviewer inspected the save, start, tutorial, guide, transfer and
  station paths. Controls and landing assessment also drew on the
  focused reviews, tests and five supplied stills. The reviewer sampled
  the project documents and code. There was no independent browser,
  live service or device run in this pass.

Three type checks and lint passed. The reviewer discarded a timed-out
unit run. The repeat reported 3,442 passes and three skips. A temporary
diagnostic in the Boat copy of `journeyRecord.ts` overlapped the run.
After restoring the file, all 574 dependent tests passed again. The
separate optional sweeps passed 20 of 20. These numbers overlap the
lead's results. Only the reviewer's scratch files drew formatting
warnings.

**Hold public promotion.** Check Dev sign-in, expiry and two-device
sync, native Apple startup, touch and sound, a physical controller,
and new and returning pilots without coaching. See the
[remaining limits](../tasks/ops/gameplay-repair/HANDOFF.md#limits-before-promotion).

## Registration follow-up · 29 December 2026 UTC

Claude Opus 5.6 High approved the change from `96140d68` to `0839df1d`
subject to the [browser checks](../tasks/ops/gameplay-repair/HANDOFF.md#registration-follow-up).
The reviewer traced all three Clerk redirect settings, public seed
validation, the Earth tutorial and resume after a transfer. Eight unit
tests, TypeScript and lint passed on `bx_ckr8gk8e`. This separate review
covered the correction only. Live identity providers remain untested.

## Browser checks · 29 December 2026 UTC

Claude Opus 5.6 High approved `8ca7aaf0` to `1877755c` subject to the
[browser reruns](../tasks/ops/gameplay-repair/HANDOFF.md#browser-checks-after-registration)
and CI. The reviewer confirmed that opening Saved flights waits for
the last write and pauses the coast before the test reads Sandbox.
On `bx_975bndsm` the reviewer reproduced the five group lists and
passed all 13 workflow tests. The first and last groups still have
the same workload. Slow runners could still hit a time limit.

## Shared flight checks · 29 December 2026 UTC

Claude Opus 5.6 High approved `6945caac` subject to the
[Chromium replays](../tasks/ops/gameplay-repair/HANDOFF.md#shared-flights-on-two-devices)
and static checks. The reviewer traced the cloud status across all
three modes and confirmed that the homepage does not open the flight
archive. A write already in progress could still finish late. The
test continues to check the specific Sandbox conflict and the full
cloud record after recovery.

A second Opus 5.6 High review approved `3726750b` to `901cb776`.
On `bx_dwm8e9gy` the reviewer matched both sets of group weights
to the full list of 484 cases per browser. The reviewer confirmed
that the link and save assertions were intact and flagged the short
time left to upload traces and the old four-group contributor command.

An independent Opus 5.6 High source review approved the correction
in `d5135ef7`. Only the end-to-end jobs gained time. A cancelled or
timed-out job still fails verification and could still lose its trace.

## Three-model pass · 31 December 2026 UTC

Claude Opus 5.6 High, Codex GPT-6.3 Astra xhigh and Gemini Neon medium each
reviewed four areas of `891ea1cc`. [Twelve reports](../tasks/ops/multi-model.md)
became nine repairs. A different model reviewed each one.

| Repair | Built by | Reviewed by | Approved at |
| --- | --- | --- | --- |
| R01 Phone and layout | Neon, then Opus | Astra | `14536837` |
| R02 Steering, Cut and quick taps | Opus | Astra | `1a58800e` |
| R03 Surface missions | Opus | Astra | `2ff00c17` |
| R04 Warp, planner and landing warnings | Opus | Astra | `86a91c15` |
| R05 Account and resume | Astra | Opus | `6d355750` |
| R06 Switching flights and settings | Astra | Opus | `21fd89f1` |
| R07 Wording and text size | Neon, then Opus | Opus, then Neon | `2ece7fec` |
| R08 Landing view | Astra | Opus | `1fe2788a` |
| R09 Slow connections | Opus | Neon | `a1f425f0` |

Neon reviewed the lead's integration changes and the fuel advice (V10). Opus
gave the combined sign-off in two halves: S2 approved saves, menus and phones
at `e26ce923`, and S1 approved flight,
controls and the whole pass at `1a58800e`.

The combined build brought out faults that no single repair had shown.
Advice to cut or disengage near the ground was the most serious, and took
four rounds between S1 and V02. The [triage](../tasks/ops/multi-model/TRIAGE.md)
has every finding, decision and test failure.

## 2026-12-31 · Player-experience review

Recommendations only, on combined build `1a58800e`. Claude Opus 5.6 High wrote
every review. A panel of five challenged the draft and changed its verdict,
order and several overstated claims. The
[report](../tasks/ops/multi-model/experience/REPORT.md) links each one. This is
not a sign-off of a build.

## 2026-12-31 · Seven fixes before promotion

Codex GPT-6.3 Astra built them and Claude Opus 5.6 High reviewed each against
`9280d61d`. All seven were approved with small corrections, which the lead made
and tested.

| Fix | Commit | Review | Main correction |
| --- | --- | --- | --- |
| F1 Moon landing link | `e44f8c01` | [V1](../tasks/ops/multi-model/fixes/F1/REVIEW.md) | **Try again** lost its gold and place when pressed |
| F2 Manual Moon course | `63b14b85` | [V2](../tasks/ops/multi-model/fixes/F2/REVIEW.md) | One false reason, and tests for the Autopilot hint |
| F3 Turn check | `107bf050` | [V3](../tasks/ops/multi-model/fixes/F3/REVIEW.md) | A fast spin looped on "increase T+" |
| F4 Saving words | `2d5dc1b7` | [V4](../tasks/ops/multi-model/fixes/F4/REVIEW.md) | Three sentences promised a save that wasn't next |
| F5 Fuel warnings | `2c2913e7` | [V5](../tasks/ops/multi-model/fixes/F5/REVIEW.md) | No escape warning with the Moon as target |
| F6 Trip minutes | `042251a3` | [V6](../tasks/ops/multi-model/fixes/F6/REVIEW.md) | Range too narrow between moons |
| F7 Links with tags | `600b86cb` | [V7](../tasks/ops/multi-model/fixes/F7/REVIEW.md) | beehiiv's tag. The lead also dropped a needless length limit |

The combined build, checked against `9280d61d` and then correction by correction:

| Check | Source | Result |
| --- | --- | --- |
| [S1](../tasks/ops/multi-model/fixes/S1/REVIEW.md) Opus, whole build | `16a8e978` | Approve with small corrections, two sentences |
| [S2](../tasks/ops/multi-model/fixes/S2/REVIEW.md) Opus, lost progress | `16a8e978` | Approve with small corrections. No stored save lost |
| [P1](../tasks/ops/multi-model/fixes/P1/PLAY.md) Astra, new guest | `16a8e978` | One fault, a false impact warning |
| [P2](../tasks/ops/multi-model/fixes/P2/PLAY.md) Astra, phone | `16a8e978` | Three faults, corrected |
| [P3](../tasks/ops/multi-model/fixes/P3/PLAY.md) Astra, by hand | `16a8e978` | Two corrected, one older fault left open |
| [S3](../tasks/ops/multi-model/fixes/S3/REVIEW.md) Opus, corrections | `6fc8d5c3` | Approve with small corrections, applied in `59fd9c12` and `5f1eaa16` |

## 2027-01-01 · Landing form and cloud save limit

Codex GPT-6.3 Astra and Gemini Neon checked whether the live build `a2312e7e`
was ready for a wide launch. Two of their findings are fixed here.

- **Mark** covered the landing controls, so a pilot who pressed **Cut** with the
  form open fell without seeing **Rate**. Astra crashed this way twice in two tries.
- The server took four save transfers at a time for all players together. Neon
  sent 20 saves at once and 16 were refused.

Claude Opus 5.6 High requested changes to the first version. One impact warning
left the form open, a tap could reach the throttle as the form closed, and
uploads were charged for their declared size before any bytes arrived. The
corrected version was approved with minor notes.

Left open from that review: resuming within half a second of the form closing
ends its tap guard early, and only Enter is held back, so Space pressed at that
moment reaches thrust.

Five WebKit cases of "above the Moon, every Cut stops" in `cut-thrust.spec.ts`
can fail with fuel 1 kg off. They fail the same way on `a2312e7e`, in 7 of 12 runs.
