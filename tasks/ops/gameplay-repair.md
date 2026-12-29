# Gameplay repairs · 28 December 2026 UTC

Start at `28e6e9c2`. Fix the failures in the [combined review](basic-play/HANDOFF.md).
Test what a pilot can see and what survives relaunch. Preserve old saves,
explicit choices, manual flight, independent modes and real fuel costs.
The stopped dependency snapshot for this pass is `bx_ezaxeurz`.
Each assignment has an isolated checkout, a finite Boat lease and a
handoff under `tasks/ops/gameplay-repair`. The lead integrates shared
files and sends each change through independent Claude review.

## Behaviour to verify

* Fly a stock Moon survey, return, buy the drive and jump. Show the
  true cost of a transfer and a way forward even for a depleted save.
* Save a survey and sample during a countdown. Load the plan disarmed.
  Never resume ignition, override stale saves or discard a conflicting copy.
* Credit a successful lesson burn after a reading delay. Show how to
  correct the wrong sign, missed time and an interrupted attempt.
* Respect an explicit flight choice on first launch and refresh. Explain
  local-only resume and preserve other devices' saves.
* Help the pilot stop a rotation by touch and pad. Recover keyboard
  focus, collect on foot and offer the right advice during ascent.
* Inspect representative desktop and touch views, the earlier edge
  cases and the complete diff including tests on the integrated build.

## Implementation and playthroughs

| Assignment | Boat | Focus |
| --- | --- | --- |
| G01 | `bx_bps3ugwk` | Tutorial timing, feedback and recovery |
| G02 | `bx_k34ss6pr` | Autosave while aligning or waiting |
| G03 | `bx_cys6hwx3` | Meridian rendezvous after a paid jump |
| G04 | `bx_2tfta57p` | Accessible heading holds and focus |
| G05 | `bx_zyhhqzaf` | Explicit launches and refresh |
| G06 | `bx_4sxhfd69` | Manual burn coast, braking and takeover |
| G07 | `bx_pjnzev8g` | Local and cloud status at startup |
| G08 | `bx_y8g9sp8z` | Interruption copy retention and retirement |
| G09 | `bx_z7mbwgby` | On-foot collection and Rate ascent |
| G10 | `bx_v5zh76fy` | Safe exit after replacing a live flight |
| G11 | `bx_bn8x7962` | Station assistance for stranded saves |
| G12 | `bx_vhkgeawj` | Transfer estimates and low fuel decisions |
| Lead | `bx_827yugx4` | Capture budgets and guidance through the opening route |
| G13 | `bx_javpxub3` | Station directions before return and after depletion |
| G14 | `bx_q33kmmhz` | Earth Return mode change and decision window |
| G15 | `bx_ce6tnfry` | Clean shared links with campaign tags |
| G16 | `bx_h9y6f984` | Jupiter to Saturn mission feasibility |
| G17 | `bx_zfvsupd2` | Duplicate imports and damaged backup preservation |
| G18 | `bx_z9emv2xb` | Select which browser flights to transfer |
| G19 | `bx_hs28t3t7` | Ask the pilot when a device clock makes the latest save ambiguous |
| G20 | `bx_764596zu` | New pilot from Earth to the Moon, through a jump, back to Meridian and service |
| G21 | `bx_k6rw3tfa` | Recovery if the ship runs dry on final approach |
| Lead | `bx_rr25h25u` | Combined chooser, settings and save guards |
| G22 | `bx_yaq8tgxg` | Tug trajectory, clearance and release at high orbit |
| G23 | `bx_fgy4epw8` | Stormwatch quote, revalidation, departure and recovery |
| G24 | `bx_s6nwgevm` | Stormwatch review and confirmation on phones and desktop |

## Independent reviews

| Assignment | Boat | Focus |
| --- | --- | --- |
| RA1 | `bx_rbnk2exm` | Save safety, replacements, conflicting interruption and countdown records |
| RA2 | `bx_2gwnjygt` | Launch selection, cloud and local recovery, browser transfer and clean links |
| RA3 | `bx_9j7nqebu` | Lesson, countdown and manual coast |
| RA4 | `bx_a8myaqha` | Controls, walking, landing and thrust |
| RA5 | `bx_d3ws3tre` | Transfer estimates, reserves, station advice and full guest campaign |
| RA6 | `bx_ypw6v9pk` | Station service, paid transfers, emergency recovery and jump geometry |
| RA7 | `bx_kbkv4th4` | Stormwatch high orbit, outward mission and service |

## Follow-up playthroughs and integration

| Assignment | Boat | Focus |
| --- | --- | --- |
| G25 | `bx_aphe52bs` | Autopilot route review on small phones |
| G26 | `bx_f3pjx43d` | Fly the outward mission in the game with real controls |
| Lead | `bx_xvcvvugn` | Optional fast-forward on extended unpowered transfer coasts |
| G27 | `bx_rv75up3j` | Review and file a completed docking mission from the berth |
| Lead | `bx_wwn3enwq` | Unit and lunar route checks before final integration |
| G28 | `bx_gdfy3spz` | Distinguish competing autosaves and cloud copies with known dates and seeds |
| G29 | `bx_se4meep9` | Play from Start tutorial through Preview Moon trip and the return leg |
| G30 | `bx_yn2syueh` | Check a new Mars flight through paid service or emergency recovery |
| RA8 | `bx_yvyed33h` | Earth Return transition, clock and game integration |
| Lead | `bx_nsszm53b` | Verify release feedback and station actions in play |
| RA9 | `bx_mghx3hjk` | Transfer fast-forward, pause, braking and pilot control |
| Lead | `bx_rhd5qfm3` | Paused forecast and successful retry after a missed burn |
| G31 | `bx_7ybdvz6u` | Keep survey rewards dependable during long Autopilot burns |
| RA10 | `bx_gqtb2cn9` | Recheck an Orbit lesson opened at 2×, missed-node recovery and manual burns |
| G32 | `bx_mqtkx9u2` | Keep landing assist and trim intact when a pad or keyboard hold arrives, including Pause |
| RA11 | `bx_25pundh4` | Compare saves at signup and resume, conflict choices, seconds and seeds |
| G33 | `bx_6vwjhz9x` | Reconcile resumed capture fuel estimates with reserves and consent |
| Lead | `bx_aq5kd3cx` | Earth and Mars service directions and Stormwatch access after a refused route |
| RA12 | `bx_6j9v94rh` | Autopilot leg, risk and engagement review on small screens |
| G34 | `bx_bhv8apcf` | Correct the order of a slot and its interruption after a clock correction on transfer |
| G35 | `bx_a9w6tmvw` | Preserve a valid explicit launch through a sign-in detour |
| RA13 | `bx_az6rs6ah` | Verify the real Stormwatch mission, post-service reporting and station quote layout |
| G36 | `bx_ftu9khgf` | Identify competing guest and account saves in browser-transfer confirmations |
| G37 | `bx_sr7h8ckc` | Show distinguishing seconds and seeds in cloud history and on-device restore decisions |
| RA14 | `bx_76ef8u95` | Review when survey actions can save and the accuracy of the guidance warning |
| RA15 | `bx_be4qpa9e` | Recheck landing power, pause and heading holds with G32 |
| Lead | `bx_ged3myc7` | Recover from a pre-ignition abort without an extra button and clear stale countdowns |
| Lead | `bx_nxrcrsyb` | Resume the latest eligible offline flight and accurately label account and storage issues |
| G38 | `bx_68qfvn97` | Preserve the chosen Earth Return mode through a reload or clearly distinguish Restart |
| RA16 | `bx_q8hw38xe` | Recheck resumed arrivals, fuel reserves and low-fuel guidance from Mars and Earth |
| RA17 | `bx_cq5amsk7` | Recheck lesson retries, timing, missed ignition, custom burns and earned credit |
| G39 | `bx_nwt88tz6` | Honest far-side estimates on long planetary captures without making flown routes unaffordable |
| G40 | `bx_8prhtz5e` | Test competing exit checkpoints on an explicit launch and preserve a safe recovery if needed |
| G41 | `bx_ygraapsy` | Preserve an already flying Rate hover during a steer-only takeover and clearly show who controls the engines |
| RA18 | `bx_vqzzery5` | Review integrated transfer selection, clock ordering and identity at registration and during play |
| Lead | `bx_xr625acp` | Keep flight legs and fuel totals in one scrolling view on short laptop windows |
| RA19 | `bx_76fvp8rf` | Recheck Earth Return restart, expired pilot handoff, offline resume and read errors |
| Lead | `bx_mdwv4dhy` | Recheck edited lesson burns after Review saved burn and correct Fast cancellation during burns |
| G42 | `bx_zg5ud7tb` | Carry actual writer state through survey and collection, including interruption risks and stale tabs |
| RA20 | `bx_cwz2xgru` | Review revised planetary capture estimates, marginal departures, station assistance and full approach |
| RA21 | `bx_uhrv45nj` | Verify G25 and the corrected desktop transfer estimates, scrolling and consent on short laptops and phones |
| RA22 | `bx_56ac6w9c` | Verify retimed tutorial updates from Review saved burn and Fast cancellation during burns |
| RA23 | `bx_mnz8dn6c` | Check explicit starts through first-edit interruption races, account recovery and offline mode |
| G43 | `bx_eq4yj2qs` | Make elapsed time in the lesson readable without rounding away precise pilot or computer burns |
| RA24 | `bx_b5v2ex5k` | Check Rate/Level steering handoff, direct thrust, Cut, paused control and landing deck instructions |
| G44 | `bx_hr4jawfq` | Show earned survey completion alongside low fuel station guidance on desktop and touch |
| G45 | `bx_wp7nk9a8` | Check a real saved transfer reload within an arrival sphere and verify the fuel quote through capture |
| Lead | `bx_v6hn35uu` | Match refuelling suggestions to refused transfer reasons and clarify what an estimate means |
| Lead | `bx_bu7srez2` | Test edits during a paused countdown and ensure the next flight message describes the actual outcome |
| G46 | `bx_uqp57nnu` | Keep the explicitly continued flight on immediate refresh without changing ordinary latest-save entry |
| G47 | `bx_6mp8fh5e` | Hand off a sensible throttle from landing Rate and Approach without latching a braking burn |
| G48 | `bx_59yy53ff` | Ensure Stop rotation can steady a trimmed manual landing without cutting main thrust |
| G49 | `bx_xtvxhb5m` | Identify whether a blocked transfer needs the guest or account save and avoid duplicate preview warnings |
| RA25 | `bx_hdwefren` | Verify the local reward warnings through busy manoeuvres, exit, stale ownership and storage failures |
| Lead | `bx_vm2by8hb` | Repeat the first burn tutorial and both Moon drafts with exact times, dirty edits and unambiguous consent |
| G50 | `bx_72sfnfxt` | Fly the manual Moon route with real clocks from first departure to saved dust and verify exact epochs |
| RA26 | `bx_w9xn9pbv` | Verify risk, capture and refuelling decisions, long route limits and corrected tow shortfall test |
| RA27 | `bx_9zrbgk7h` | Recheck legible time edits, exact committed epochs and tutorial credit after changing a paused plan |
| RA29 | `bx_gugaeyyd` | Recheck powered landing takeover and Stop rotation after G47 and G48 with G42 |
| RA30 | `bx_j8k9z7zs` | Review the combined survey result, on-screen reward risk and real arrival autosave test |
| Lead | `bx_4b6xh6hk` | Prepare an isolated, pinned production build and stopped snapshot for the combined regression pass |
| RA31 | `bx_msz8pdpt` | Check guest and account recovery directions, transfer consent and duplicate evidence |
| RA28 | `bx_t56pxpfj` | Verify repeated refresh after Continue, Earth Return restart and stale recovery receipts on the same build |
| G51 | `bx_vnx9ndzk` | Recognise an unfired lesson plan corrected after an intervening custom edit and preserve rejection of custom thrust |
| Lead | `bx_tn7b9ab3` | Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_7wkbh9ya` | Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_xfn7gbv2` | WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_esuh2nhj` | Earth Return full flight, landing, takeoff and recovery on desktop |
| Lead | `bx_7vyustak` | Earth Return full flight, landing, takeoff and recovery on phone |
| Lead | `bx_2jhcktpa` | WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_kz7baffw` | Chromium · Survey before and after a verified Moon departure save |
| Lead | `bx_6jakgp3a` | Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_evpej26v` | WebKit · Survey before and after a verified Moon departure save |
| Lead | `bx_gxjvpp6b` | WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_7s38gpn4` | Verify and correct Rate coasting and the final metres of Approach before the hover prompt |
| RA32 | `bx_3am9eua5` | Recheck Stormwatch and Earth fuel directions, and updated Mars re-entry assertions after RA26 and RA30 |
| G52 | `bx_nuzpy83b` | Reconcile inbound catch and braking after an actual resume in the 14,400 kg Mars journey and check estimates |
| RA33 | `bx_4euyvf38` | Recheck G43 and G51 plan corrections from abort and paused edit through real first burn and reload |
| RA35 | `bx_sxzzdc4k` | Review G50 full manual Moon flight from planning through paid sampling and guest export |
| Lead | `bx_xekwx38w` | Full Earth Return on desktop with Mesa, unchanged clocks and deadlines |
| Lead | `bx_5axnvayk` | Distinguish a pause before scanning from an earned reward at risk and recheck the capture advice |
| RA34 | `bx_6whfmg9a` | Recheck landing takeover before hover confirmation and while coasting after liftoff |
| RA36 | `bx_5auzyah3` | Recheck capture reserves on either side of a jump fare with a saved flight and no reload |
| Lead | `bx_t9ygkr3r` | Production build with the revised arrival reserve, landing controls and autosave status |
| Lead | `bx_z4ebx3ts` | chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_gcq9gnx8` | chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_h5k45wcm` | chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_45pd5qhh` | chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_2rsaag2m` | Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_j95ahfu9` | Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_j8xrwmrh` | Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_d9rqq2fr` | Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_9235wfhq` | chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_227mq3a7` | chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_k88qdgg6` | chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_7jxyrhst` | chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_rc96dqx2` | Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_xjac5mu8` | chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_dndp9wcx` | firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_tt88jg53` | webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_neyh9u69` | webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_hnx6395f` | webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_geu2dtp4` | webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_8keqjfdf` | webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_sx36xa5k` | Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_8g6kwguu` | Chromium · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| Lead | `bx_c6ftrapg` | WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_ncqcsnwz` | WebKit · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| Lead | `bx_gp66mhvf` | Chromium · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_m9hzjra9` | Chromium · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_vgqse58b` | WebKit · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_s5szjx59` | WebKit · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_zwrqzhvb` | Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_be2pjycb` | WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_gfsa5qyk` | First burn, elapsed time and Moon course |
| Lead | `bx_dc6fv95p` | WebKit · Teaching and flying freely across screen sizes |
| RA37 | `bx_y54fuypm` | Combined checkpoint, history, transfer ownership, restore, repeated refresh and archive protection review |
| RA38 | `bx_7wuv2yed` | Integrated cloud and guest identity, sharing, transfer dialog, homepage and menu review |
| RA39 | `bx_n7spxac9` | Earth Return, independent mode choice, launching from the menu, desktop and phone flight controls review |
| Lead | `bx_ghjfzgy2` | Both independent Exploration flights and saves |
| Lead | `bx_ga764m92` | Flight controls, survey coverage and sound capacity |
| Lead | `bx_kry2djw8` | Observatory return and opening guidance |
| G53 | `bx_upydjr3h` | Recognise an unfired revised lesson node once its remaining time becomes valid via the Orbit shortcut, without credit for custom thrust |
| Lead | `bx_wy9pbdq3` | Compare narrow instruments and touch controls with new autosave warnings and Flights enabled |
| Lead | `bx_7jn28zft` | Prevent an engine cut throughout the upright local approach and offer a visible descent recovery control |
| RA40 | `bx_87kmmmwz` | Combined station physics, emergency recovery, paid actions and Stormwatch service recheck |
| RA41 | `bx_ubvhesag` | First flight, Orbit lesson credit, chart edits, burn execution, timing and recovery including G53 |
| G54 | `bx_b2p6rcfg` | Restore a marginal Mars or Venus transfer in solar orbit without double charging the correction reserve or concealing capture risk |
| G55 | `bx_ks5bhrba` | Reproduce and protect a deliberate flight switch through a refresh before the first local write |
| G56 | `bx_wf754sme` | Reach Collect on a standard gamepad and while walking briskly without firing flight commands on foot |
| G57 | `bx_gpje5dx5` | Make a browser transfer's effect on the open flight clear at the point of choice |
| G58 | `bx_w92q2sfq` | Offer a clean shared destination for common tagged promotion links while retaining exact save and launch separation |
| RA42 | `bx_pje6ff8k` | Inspect the integrated flight displays, surveys, deferred writing, flight warnings, timing and narrow views |
| RA43 | `bx_h6xkzskk` | Check upright landing handoff, safety guards, deck and throttle cues, dry ship and pad controls |
| RA44 | `bx_dh8t4d66` | Review planetary transfer routes and reloaded fuel budgets through the new marginal solar path |
| G59 | `bx_qafrxpmg` | Confirm a low-fuel solar coast guest save, consent, correction, Mars capture and recovery through real controls |
| Lead | `bx_824cqabt` | Reproduce and prevent an unintended transfer on a second tap while the station displays a new price |
| RA45 | `bx_9x9kx46h` | Integrated campaign advice, lessons in context, paid jumps and mission evidence across the complete opening and outward journeys |
| Lead | `bx_36afs9mc` | Check the storage message and stop writes for an already unreadable device slot after refocusing |
| G60 | `bx_vx2ya54q` | Follow a mistaken first Add through correction and execution, including oversize prograde and late time |
| RA46 | `bx_gnz3mj2d` | Review the combined browser transfer and shared location changes including G57 and G58 |
| RA47 | `bx_qv7uvavd` | Recheck the paid transfer and tow confirmation, including controls and both phone orientations |
| RA48 | `bx_cww9ub3p` | Recheck opening choices, Flights refresh and the archive, protected writes and conflicting or unreadable slots |
| Lead | `bx_u2zgqret` | Measure the high-speed descent after taking over from Approach and show braking advice before the stopping distance |
| RA49 | `bx_v3v8duy2` | Recheck walking and flight commands, keyboard and gamepad authority, trim and collection |
| G61 | `bx_mjhh2ezp` | Direct the unfinished Sol survey to a feasible way back when the Earth flight would be refused |
| G62 | `bx_5rswbmy5` | Exercise an early Venus trip in a stock ship, including earning and using a drive at a world without a station |
| RA50 | `bx_tnmjebvy` | Recheck the solar coast fixture, remaining campaign tests and combined high-cost flight evidence |
| Lead | `bx_355k4shp` | Reconcile the repair assignments, evidence links, independent reviews and remaining gaps with the changed paths |
| G63 | `bx_y2anrz4r` | Test a browser transfer into an empty account slot while a flight of the same mode is running and require a clear choice before ending play |
| RA51 | `bx_tm527mgt` | Inspect all G01–G19 evidence, individual writeups, task artifacts and G16 fixture provenance |
| RA52 | `bx_pb2d9qqn` | Inspect all G20–G39 evidence and writeups with the integrated leg table, risk and transfer review screens |
| RA53 | `bx_wd37pxdb` | Inspect all G40–G59 evidence and writeups, superseded claims and usability of late captures |
| RA54 | `bx_eztu6gz8` | Flight through a high local Approach and a late takeover, including the warning, response time, field mission and surface tests |
| RA55 | `bx_zyggz2ta` | Correcting a mistaken initial lesson burn and reviewing all active lesson, manual thrust, orbit and planner changes |
| Lead | `bx_wzc9zb4c` | A delayed save after a flight switch and the on-screen guidance on a resumed solar coast |
| RA58 | `bx_6gpju8bv` | Orbit and elapsed-time entry, Fast, manual takeover, instruments and integrated control displays |
| RA59 | `bx_e7qt9jcw` | Verify the active writer, save and refresh across ownership changes and check the late completion guard |
| Lead | `bx_8x8c3ggt` | Check flight after a first purchase and the return from Venus with jump drive, scanner and fuel constraints |
| G64 | `bx_7xvg29bf` | Distinguish imminent danger on the instruments and prevent orphaned separators in the compact environment reading |
| G65 | `bx_5yftze9f` | Keep the sound choice from covering the ship with Controls or Landing open on a phone |
| G66 | `bx_8rrudp4d` | Check accidental high-orbit departure, give consistent number grouping in station fuel and flight costs, and test paid actions |
| RA57 | `bx_ujwdgr9h` | Combined device transfer, active flight, signup or account, selection, import conflict, identity and G63 recheck |

## Opus 5.6 High review and integrated verification

The owner requires Claude Opus 5.6 at high effort. Review the whole
change since `28e6e9c2` by player journey. Treat earlier RA notes as
leads. Make independent decisions and record the revision and limits.
Astra runs the browser work. Reviewers inspect the supplied captures
and run non-browser checks on their respective Boats.

| Assignment | Boat | Focus |
| --- | --- | --- |
| OP01 | `bx_gkz3csg9` | Earned progress, safe checkpointing, archive recovery and delayed writes across ownership changes |
| OP02 | `bx_ph4bub3g` | Sign-in, browser transfer selection and open-flight loss, cloud ownership and account UI |
| OP03 | `bx_mpq79tpc` | Launch and refresh, guest or account choices, shared links, device and backup decisions |
| OP04 | `bx_uaregqm3` | Tutorial, first flight, lesson timing and recovery, corrected burns and chart interactions |
| OP05 | `bx_69utmj2r` | Manual flight, forecast, Fast, countdown, elapsed time, pilot takeover and execution |
| OP06 | `bx_j57x4znr` | Exploration, objectives, voyage guide and upgrade recovery including G61 and G62 |
| OP07 | `bx_gnrxwn6u` | Surface, landing control and braking, trim, touchdown, Engine, ascent and recovery |
| Lead | `bx_662arh4w` | Missed orbit confirmation, route cues, production solar return and phone transfer tests |
| G67 | `bx_8x8c3ggt` | Correct a tracked tutorial burn after arming, abort, steering and countdown edits, preserve partial and custom safeguards |
| G68 | `bx_86sr5423` | Screen coverage and legible controls at 320 × 480 during guided flight, including critical feedback and autosave |
| G69 | `bx_jtjs2c7d` | Refresh after switching from a shared or rejected preview to a live flight and confirming Earth Return |
| OP09 | `bx_wpj73c2w` | Stations, high orbit, tow and approach confirmation, station journey evidence and fuel economics |
| OP10 | `bx_vxuh5f9b` | Input, keyboard, touch, gamepad, on-foot and field collection across session changes |
| OP11 | `bx_aqwvn6ur` | Earth Return challenge, introduction, settings, design and instrumentation |
| G70 | `bx_ugqhkkk7` | HUD and guide for the last return fare after survey completion, preserve the journal marker |
| G71 | `bx_jv64upa4` | Jump review warns of non-Sol travel on the last fare with the real fitted cost |
| OP08 | `bx_scwxn94h` | Combined planetary transfer and capture solver, route advice, resumption, high-risk consent, failures and margins |
| G72 | `bx_67bh39ba` | Brisk walk and pause, field and station pad masks and release on context change |
| G73 | `bx_8mxyhfq5` | Identify genuine fuel refusals and point Sandbox pilots at refuelling |
| G74 | `bx_s2m8k48s` | Reproduce Titan to Saturn reload and provide an achievable manual or guided continuation for a bound arrival |
| G75 | `bx_fhkac5kc` | First flight invitation and guided lesson on short phones, preserve controls, contrast and active flight visibility |
| G76 | `bx_ggbzfmxh` | Recover a prior checkpoint from Flights and refresh while the verified replacement is still pending |
| OP13 | `bx_4s64k8ye` | All G01–19 handoffs, retained captures, data and changed expectations |
| OP17 | `bx_pecpbump` | Recheck first flight learning and correction, guidance and saved holds, landing Rate and Level, mission deck and control recovery |
| OP14 | `bx_75y38xq3` | G20–39 and shared evidence, decisions, journey checks and historic route results |
| OP15 | `bx_776b8cuj` | G40–59 and lead evidence, integration, visual coverage and superseded findings |
| OP19 | `bx_5untvmnt` | G70 and G71, last fare consent, completed surveys, reachable trade alternatives and campaign guidance |
| OP18 | `bx_hevdu6um` | Launch, recovery and refresh across ready and stale guest and account flights after G69, G76, tagged links and sign-in fixes |
| OP21 | `bx_runufs7y` | G73 and G74, fuel refusal guidance, Titan and Saturn capture after reload and solar transfer integration |
| OP12 | `bx_7gaabzua` | All first approach and instrument changes, compact invitations and tutorial, legibility and focus, critical warnings, sound and screen budgets after G64 G65 G68 G75 |
| OP20 | `bx_q3wz7mtc` | Recheck integrated autosave and cloud, active transfer warning, future dates, station assertions, regression safety and stale writes |
| G77 | `bx_hpdrhahw` | Preserve a deliberate older flight on refresh after jump and service, before the first safe verified write (OP18) |
| G78 | `bx_6f5x2sag` | Align the Survey guide with available actions in transit, after arrival and below one fare, without hiding the selected survey or easier return (OP19) |
| G79 | `bx_v7m9xkw6` | OP12 cockpit offer and help, warp messages and critical warnings during guidance with active feedback |
| G80 | `bx_ufuczr7b` | OP12 remaining short portrait lesson after Collect, through countdown, correction, firing and comparison including 390 × 844 |
| G81 | `bx_8ug4465f` | OP12 impact and empty-tank warnings suppressed by landing reminders, Drag or Cooling with deck closed |
| G82 | `bx_2kxdx6kq` | OP21 real refuel eligibility for priced refusals, even above half a tank, and unaffordable direct transfers |
| OP16 | `bx_t3qmvtm9` | G60–76 handoffs, retained data and screenshot evidence, compare superseded claims with later notes and recent index additions |
| OP22 | `bx_dur2dgrr` | OP07 and OP20 range rate, docking protection, held landing thrust, braking cue, OP17 heading modal readings and focus |
| OP23 | `bx_u64cz7nb` | G77 and G78 plus landing preview, earlier checkpoint and shared URL adoption, jump and service refresh, active transfer guidance, routes and refusals after the last fare |
| OP25 | `bx_kczfggp3` | G82, Hyperion climbing departure, full tank limits, no-brake quote and follow-up review of flight and capture economics |
| Lead | `bx_zqxw3n6k` | Check the warning during a dangerous control transition, safe hover, on-screen feedback and the last visible controls |
| OP24 | `bx_apua72ew` | OP12 cockpit, flight warnings, short lesson, heading menu, touch feedback and controls including G79–81 and lead warning priority |
| OP26 | `bx_k828p7ya` | OP23 survey receipts while hovering and coasting guidance without a planet selected, integration, evidence and test audit |
| Lead | `bx_59mgn8w2` | Combined small-screen lesson from first survey to comparison, cockpit feedback in both browser engines and HUD masks |
| Lead | `bx_bx9w4qup` | Check rewards during a landing, return via autosave, and a lost or changed Autopilot destination |
| G83 | `bx_x5ytajz4` | OP25 separate missed passes from fuel exhaustion in approach estimates, cover the low-fuel Io Sandbox case and honest Refuel advice |
| G84 | `bx_as9f2hvk` | OP25 verify and improve Jupiter onward choices and paid travel fallback when the Mars estimate is too high |
| Lead | `bx_98v8r64u` | Longer climb out of Phoebe's orbit en route to Saturn. Confirm picker, coasting, pricing, engagement and resumed braking |
| G85 | `bx_523mwtyj` | OP24 verify ordinary feedback during the actual tutorial burn in cockpit, including warp and Inspect, and correct any material overlap |
| Lead | `bx_4a2jysdg` | OP24 keep a red landing alert visible during refused actions, check high hover sensitivity against actual descent |
| Lead | `bx_9f6jswx2` | Preflight of previous milestone suites, mission paths and visual reference checks against the combined repairs |
| Lead | `bx_abjk6ua3` | m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_dszy879e` | m5-navigation · Target navigation and camera feedback |
| Lead | `bx_kx43daqb` | m6-codex · Collection log, field notes and presentation |
| Lead | `bx_cy2zq683` | m6-readout · Cockpit and flight instrument readouts |
| Lead | `bx_r9wc7f8c` | m7-craft · Ship appearance in flight |
| Lead | `bx_xgxmnces` | m7-deck · Deck layout and optical controls |
| Lead | `bx_dyw3e5z7` | m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_5hhznh7y` | m7-pilot · Pilot response and observations |
| Lead | `bx_97ch5abn` | m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_dzkku259` | m8-craft · Phone opening and texture budget |
| Lead | `bx_fza5brfw` | m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_f9cnr3mv` | m8-endurance · Repeated observations and renderer reuse |
| Lead | `bx_67stjd3k` | Three manual burns from Earth to the Moon and a full orbit in chromium |
| Lead | `bx_f6g6zf4c` | m8-telescope · Telescope operation and rendering |
| Lead | `bx_xacs76cu` | m8-worlds · World relief in motion |
| Lead | `bx_2hbbvd5x` | Three manual burns from Earth to the Moon and a full orbit in webkit |
| Lead | `bx_9gpubxun` | Verify engine trade advice on a manual moon flyby from OP26, and repeat related game and journey checks |
| OP30 | `bx_3np8yjxk` | Independent recheck of late OP26 lunar flyby and preflight regressions in journal naming and sky rendering, including previous control and visual checks |
| Lead | `bx_wh5wbfxg` | Verify the stock Survey guide and refused transfer agree on a moon survey from Jupiter and protect both jump fares |
| OP29 | `bx_dyhdtt87` | Recheck G83 and G84, trajectory rejections, low fuel, survey advice, paid routes, evidence and tests after the OP25 and OP26 findings |
| G86 | `bx_fhnv34rp` | Add deterministic sky worker cancellation coverage from OP30. Use tests/m8-sky and the task handoff only |
| Lead | `bx_nx7c3vd3` | Reproduce advice on a distant start, check the cockpit objective and guide against the actual transfer options and keep real trade consent |
| OP28 | `bx_bxhgmh2x` | Recheck G79–81 and G85 cockpit messages, descent, heading refusals and short lesson feedback, controls, measurements and test coverage |
| Lead | `bx_ctxqrmav` | Build one integrated candidate for the full browser matrix, missions, account fixtures and release checks |
| OP31 | `bx_bwqkarn7` | Check both Exploration starts before a trade, the outer capture limit, a reachable survey, and G86 sky worker startup cancellation |
| G87 | `bx_zzfu85cj` | Check G83 against a late 953 kg Sandbox Jupiter pass and distinguish a useful refill from a missed window |
| Lead | `bx_np383bwj` | Preserve relevant survey options after upgrading the engine twice and revisiting Jupiter or a sampled moon |
| G88 | `bx_kbxn4vz5` | Fix OP28 near-ground warning priority in atmosphere and after Cut or takeover, trim horizon and a safe climb. Own src/ui flight display and risk, unit tests, and the existing flight-warnings spec |
| G89 | `bx_2wnc57dg` | Reproduce OP28 atmospheric impacts in live game. Add isolated impact-alerts Playwright regression and verify on G88 with before and after captures |
| G90 | `bx_ncq63s9y` | Check Burn complete, Inspect and warp messages with the lesson in a 360 px cockpit and short portrait through firing. Verify controls, contrast and hit targets |
| OP32 | `bx_r7x7n7ry` | Recheck OP29 and OP31. Verify G87 braking, spent targets, both starts and surveys on outbound, low and returning passes |
| Lead | `bx_6446aydm` | Build the combined game with source revision and frozen dependencies for the final browser and simulation suites |
| Lead | `bx_fvzjtpb7` | Final · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_cpcg7ven` | Final · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_vukjjzny` | Final · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_mkt6mmgk` | Final · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_d7pnb75a` | Final · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_uweezqe2` | Final · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_bxm8exbn` | Final · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_6w3grb3m` | Final · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_d494cvkf` | Final · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_uhrpdwem` | Final · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_3yjb36mh` | Final · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_7rt9j68n` | Final · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_h3hbdsxc` | Final · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_fuh7crqd` | Final · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_kv7ceq42` | Final · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_uecd95hm` | Final · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_y86kfvup` | Final · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_abu29tq8` | Final · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_8dpaba5s` | Final · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_5mhr4e9u` | Final · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_ahuxgdw8` | Recheck shield, fuel, warp refusals, survey and burn result coverage during a landscape rotation in a live active cockpit |
| Lead | `bx_jwmd5e82` | Final · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_jgn8sv7w` | Final · Chromium · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| Lead | `bx_grgxzr65` | Final · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_63hkjxbb` | Final · WebKit · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| Lead | `bx_f79fuzhp` | Final · Chromium · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_2sj3qxkg` | Final · Chromium · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_5rs45rvb` | Final · WebKit · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_7e4eu8ey` | Final · WebKit · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_hmh9z4g8` | Final · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_gyrdmwja` | Final · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_g49ra76z` | Final · First burn, elapsed time and Moon course |
| Lead | `bx_zwmr3pwr` | Final · WebKit · Teaching and flying freely across screen sizes |
| G91 | `bx_kpfpq8j9` | Correct the landscape HUD on short phones with the log, first burn, lesson and cockpit readings all live |
| G92 | `bx_36ujxfsz` | Measure the active lesson and its result on a laptop and touch tablet, identify and fix any desktop overlap |
| OP33 | `bx_32q6w5mm` | Check OP28 warning corrections with G88 and G89 near the ground, after assist releases and through survey and pause |
| Lead | `bx_kjjkg4t4` | Final · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_7qjk2crh` | Final · Both independent Exploration flights and saves |
| Lead | `bx_qx83qpdf` | Final · Flight controls, survey coverage and sound capacity |
| Lead | `bx_q9s7ekbj` | Final · Observatory return and opening guidance |
| Lead | `bx_aky62xg8` | Final · First survey from Venus all the way home in chromium |
| Lead | `bx_krab7wdj` | Final · Read and fly a restored solar coast in chromium |
| Lead | `bx_k8r2xvwe` | Final · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_fp8q5qew` | Final · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| Lead | `bx_c7wjfmzm` | Final · First survey from Venus all the way home in webkit |
| Lead | `bx_8yh77ryd` | Final · Read and fly a restored solar coast in webkit |
| Lead | `bx_j4ghxvfs` | Final · Buy an engine and trade it for the drive on reload at Venus in webkit |
| G93 | `bx_rjm5q83u` | Interpret the Chromium interruption trace on 36f2aca2 and verify the reason for a recovery prompt during a replacement commit |
| G94 | `bx_z7pzxy6f` | Fix OP33 impact warning range on fast falls in atmosphere. Own src/ui/landingRisk.ts, its new tests and the localRange test in src/ui/index.ts |
| G95 | `bx_7ek6tmz2` | Fix OP33 long false warning on ordinary Moon Autopilot approach and review Rate and touchdown wording. Own controlledLanding, warning text and approach behaviour in src/ui/index.ts plus distinct tests |
| G96 | `bx_ep2hbndf` | Address OP32 spent Moon destination at Jupiter and reachable scan priority in distant settled orbit. Own src/game/campaignHint.ts and related guide tests |
| OP35 | `bx_7ja5bbfj` | Verify G93 page exit, interrupted replacement and revision behaviour with the previous consent and recovery changes |
| Lead | `bx_y7g7565a` | chromium · Verify the physical instrument view in the coast cases |
| Lead | `bx_ce7y96wc` | chromium · Verify the physical instrument view in the landscape cases |
| Lead | `bx_75d8m36e` | chromium · Verify the physical instrument view in the large cases |
| Lead | `bx_7km7tmy2` | chromium · Verify the physical instrument view in the portrait cases |
| Lead | `bx_pfk4jqdx` | webkit · Verify the physical instrument view in the coast cases |
| Lead | `bx_adcqpmcz` | webkit · Verify the physical instrument view in the landscape cases |
| Lead | `bx_hp8v5rb7` | webkit · Verify the physical instrument view in the large cases |
| Lead | `bx_fhf37xma` | webkit · Verify the physical instrument view in the portrait cases |
| G97 | `bx_76j5243r` | Check and correct OP32 outbound late-capture advice where refuelling still succeeds. Use real closed-loop voyages to distinguish missed passes from late captures |
| OP36 | `bx_7nur45pv` | Check combined G94 and G95 including OP33 Mars and Moon warnings in the integrated HUD and real descents |
| OP37 | `bx_329k3mbp` | Recheck G93 after OP35 findings on interrupted offline pilots and loss of a recovery key to another tab |
| OP34 | `bx_64t6tnp7` | Check the combined G85 and G90–G92 lesson corrections, masks and projected cockpit checks with the offered Moon coast |
| OP38 | `bx_59s62v3r` | Check G96 against spent, new and deliberately selected targets at Jupiter and the shield trade in both starts |
| G98 | `bx_ce7y96wc` | Verify and correct the remaining 471–760 × 511+ split-screen lesson presentation against the physical display |
| OP39 | `bx_st4r56gn` | Verify whether Sandbox can still afford an outbound capture after refilling, including the old Mars test |
| G99 | `bx_kcq8xu2t` | Keep braking advice visible when opening the landing panel during a fast Mars or Moon fall |
| G100 | `bx_gupp9nrh` | Keep a safe mode and thrust when To orbit or Approach refuses on Hover or during active braking |
| G101 | `bx_7y7uag52` | Price the affordable jump drive and trade before surveying when the lower fare is the only way home |
| Lead | `bx_p8jvftr7` | Reproduce the neighbouring cockpit cases from survey through lesson completion and validate changes |
| Lead | `bx_v8mwr45v` | Recheck page exit during a device write when an unrelated pilot already occupies recovery |
| OP40 | `bx_qd4pu6zd` | Check the Earth Return quality decision against sustained slow redraws, long pauses and healthy devices |
| G102 | `bx_ckmya96v` | Verify the remaining missed or false refill claims against a real quote with full tanks |
| Lead | `bx_8mb3784c` | Exercise the combined landing panel, guidance refusal and descent recovery in both engines |
| OP41 | `bx_kryysrrg` | Verify the open panel and refused mode safety fixes across slow and fast descents in atmosphere and vacuum |
| OP42 | `bx_42cbjsug` | Verify recovery already reserved at launch and both continued and fresh requests after exit |
| OP43 | `bx_7e6bukab` | Follow the advice through the last affordable fare and verify it against paid drive upgrades |
| OP44 | `bx_pe635cqs` | Inspect the full lesson and instrument tests including the last panel, split screens and tablet conditions |
| Lead | `bx_mjcg9bcp` | Reproduce queue recovery after six separated stalls and build the integrated game for the full replay |
| Lead | `bx_a7bdzerv` | Final · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_uzf8cj4p` | Final · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_tng3hkcc` | Final · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| Lead | `bx_u4rnpv8h` | Final · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_59s4nt58` | Final · Measure offered lesson, cockpit, first ignition and feedback in chromium |
| Lead | `bx_dtgdy99q` | Final · Measure offered lesson, cockpit, first ignition and feedback in webkit |
| Lead | `bx_muz43btn` | Assemble the release candidate with the updated refill guidance and the integrated controls, display and persistence fixes |
| OP45 | `bx_3cykw44s` | Check G97 and G102 quotes against real costs for a full arrival on local and distant routes |
| OP46 | `bx_j63ccnet` | Check graphics recovery on smooth displays with short stalls and on sustained slow transfers after OP40 |
| Lead | `bx_e7h3t4xv` | Final · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_7j7wdfw9` | Final · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_xfzuj3bg` | Final · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_jqevx5h6` | Final · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_8dd9ahjy` | Exercise a saved plan, missed time, time warp and both Finish actions with flight feedback visible in cockpit |
| Lead | `bx_qkrmhggp` | Final · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_vth7mcug` | Final · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_yz555eeg` | Final · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_a7znu39a` | Final · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_c8yty34s` | Final · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_r3y77m98` | Final · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_xjdtqw4t` | Final · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_p7gh55gm` | Final · webkit · production flight and interface checks 4 of 4 |
| G103 | `bx_k4zhh22a` | Require a viable two-fare trade before scanning on return routes without service and recheck OP43 late Venus departures |
| G104 | `bx_8rbevebh` | Price a periapsis change at apoapsis before sending a low-fuel pilot in a stretched orbit to Change altitude |
| Lead | `bx_mhcwey79` | Final · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_7nvys55z` | Final · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_d88uvraf` | Final · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_zpmx3zap` | Final · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_devj7wmc` | Final · Chromium · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| Lead | `bx_8mknp6gj` | Final · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_k9dhgfdy` | Final · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_vfkhbeaf` | Final · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_c5uc3w4a` | Final · Chromium · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_j64gs7xa` | Final · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_x6g6mhub` | Final · WebKit · First lift, departure intervals and Shepherd mission on the revised capture and warning build |
| Lead | `bx_gfysc5aa` | Final · WebKit · Inbound Mars flight reload, capture and tow on the revised capture and warning build |
| G105 | `bx_53wbqndr` | Keep the impact warning with the deck open and preserve braking if Rate is impossible on a heavy world |
| Lead | `bx_awcgkn3e` | Final · First burn, elapsed time and Moon course |
| G106 | `bx_7uwmpf86` | Replay page exit during a real write with the recovery key reserved since launch, including after Continue |
| OP47 | `bx_tgrsj2gx` | Verify G105's heavy-world braking, hidden and open warnings and the unchanged power assertions in the held-key replay |
| Lead | `bx_qu88ue2v` | Exercise real key press, trim, rotation, Rate, high gravity and control takeovers on the merged build |
| OP48 | `bx_ampeykqd` | Verify G103 and G104 together through four paid Venus returns and stretched low-fuel dust passes |
| G107 | `bx_hmgc97qu` | Check a whole solar coast before recommending a Sandbox refill on a nearly full fare |
| G108 | `bx_49w3usfq` | Replay plausible solar departures and check accepted extreme approaches against their promised outcome |
| OP49 | `bx_3nq2fq3w` | Verify OP44 fixes against G98 and the new pictures for Finish, Inspect, time warp, a saved burn and missed ignition |
| OP50 | `bx_2xmmr4xs` | Recheck reserved-key commits on exit and the two offline launch paths in the Chromium fixture |
| Lead | `bx_4m3f938y` | Build the complete cockpit and return guide candidate for fresh flight checks |
| Lead | `bx_w9twtkcm` | Final · chromium · production flight and interface checks 3 of 4 on the revised cockpit and exit tests |
| Lead | `bx_nuudscqc` | Final · chromium · production flight and interface checks 2 of 4 on the revised cockpit and exit tests |
| Lead | `bx_6979je93` | Final · Check active tutorial, abort and comparison against HUD budget in chromium on the revised cockpit and exit tests |
| Lead | `bx_f3s4c4mh` | Final · Measure offered lesson, cockpit, first ignition and feedback in chromium on the revised cockpit and exit tests |
| Lead | `bx_ury2vq38` | Final · Check active tutorial, abort and comparison against HUD budget in webkit on the revised cockpit and exit tests |
| Lead | `bx_7kppcxht` | Final · Measure offered lesson, cockpit, first ignition and feedback in webkit on the revised cockpit and exit tests |
| G109 | `bx_kaj2zspk` | Check a low-eccentricity dust pass when circularization costs a jump fare, preserving affordable automatic choices |
| Lead | `bx_n3768c4r` | Final · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_6mmkjves` | Final · Chromium · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_7h2se9hm` | Final · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_3yspyqsr` | Final · WebKit · Stock Moon survey, paid jumps, Meridian service on the revised capture and warning build |
| Lead | `bx_pevnprkd` | Final · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_agf8a8yq` | Final · Both independent Exploration flights and saves |
| Lead | `bx_8mx5spfg` | Final · Observatory return and opening guidance |
| Lead | `bx_tpez58un` | Final · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_6u9a4h7s` | Final · Flight controls, survey coverage and sound capacity |
| G110 | `bx_zhqfwjdy` | Check whether a low tank near Titan or Callisto gets a needless navigation detour on the way to a parent planet |
| G111 | `bx_d4274u87` | Keep Abort reachable during a pilot's own armed burn with the tutorial visible on a split screen |
| Lead | `bx_hy83yh5x` | Reconcile verified browser logs, static checks, mask counts and flight evidence against the review index |
| OP51 | `bx_a7rua58d` | Recheck solar coast refuelling, high-speed arrival estimates, risk flags and normal journeys after OP45 |
| OP52 | `bx_ca6yp536` | Recheck dust pass planning and the price of changing altitude on seed 47 and the previous OP48 cases |
| G112 | `bx_5f958hss` | Reproduce the two OP51 cases that spent a promised jump fare on a fast Jupiter approach and keep consent honest |
| Lead | `bx_e9kcsygy` | Repeat the signed-in interruption timing in ordinary play and after replacement, checking reconnect and backup ownership |
| OP54 | `bx_b7fhmvvf` | Recheck OP49 centred tap and flight readability for custom burns and OP44 controls across the integrated cockpit |
| G113 | `bx_vac7z399` | Check the cockpit when a pilot deliberately hides the tips and the burn stays armed, including Abort and the instrument readings |
| OP53 | `bx_eh7yxuhh` | Recheck the two low-fuel moon passes after interrupted flight and the fallback to a cheaper departure |
| OP55 | `bx_4a3s3k9u` | Check the fuel left for the pilot after fast arrivals and consent on the combined moon and solar fixes |
| OP56 | `bx_gsnca96s` | Verify that interrupted and clean offline reloads remain distinct and that a scheduled coast save cannot make the check race |
| Lead | `bx_hy83yh5x` | Check custom burn, hide and abort on portrait phone, tablet and laptop after OP54 |
| G114 | `bx_3jxrejdk` | Clear instrument readings on portrait phones during a pilot's custom burn with an invitation or lesson, with Hide tips and Abort |
| G115 | `bx_87hsvezs` | Verify that a partial moon approach price cannot be mistaken for the fuel needed for capture |
| G116 | `bx_53j3zrad` | Check the Stormwatch high orbit directions when a full ship cannot reach a large moon from low Jupiter orbit |
| Lead | `bx_hy83yh5x` | Compare correction labels with the actual priced manoeuvre on solar and lunar returns, and verify the short tablet sound choices |
| Lead | `bx_hy83yh5x` | Keep the high orbit confirmation useful on a trip to a moon as well as Saturn, verify on three browsers |
| OP58 | `bx_2wb85fsn` | Check priced manoeuvres after OP53 and the full route from low Jupiter orbit to a Stormwatch departure |
| Lead | `bx_56jeba3e` | Build the integrated source after the cockpit, course correction and high orbit changes for the final checks |
| Lead | `bx_n5zmwstd` | chromium · production flight and interface checks 1 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_654fcp5q` | chromium · production flight and interface checks 2 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_53agpbbt` | chromium · production flight and interface checks 3 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_c6fthv5p` | chromium · production flight and interface checks 4 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_98zvrtqf` | chrome · production flight and interface checks 1 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_9ud8c2w9` | chrome · production flight and interface checks 2 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_f287pfkf` | chrome · production flight and interface checks 3 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_u4fte6x5` | chrome · production flight and interface checks 4 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_wb82ajyz` | webkit · production flight and interface checks 1 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_hck42k4v` | webkit · production flight and interface checks 2 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_bbntf4y4` | webkit · production flight and interface checks 3 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_ghukwm59` | webkit · production flight and interface checks 4 of 4 after the solar, moon and Abort corrections |
| Lead | `bx_crhdg8nf` | Check active tutorial, abort and comparison against HUD budget in chromium after the solar, moon and Abort corrections |
| Lead | `bx_fxvctr69` | Measure offered lesson, cockpit, first ignition and feedback in chromium after the solar, moon and Abort corrections |
| Lead | `bx_288un566` | Check active tutorial, abort and comparison against HUD budget in webkit after the solar, moon and Abort corrections |
| Lead | `bx_4vujb5we` | Measure offered lesson, cockpit, first ignition and feedback in webkit after the solar, moon and Abort corrections |
| Lead | `bx_6pmm3nvb` | Chromium · First lift, departure intervals and Shepherd mission after the solar, moon and Abort corrections |
| Lead | `bx_5wbas4j9` | Chromium · Inbound Mars flight reload, capture and tow after the solar, moon and Abort corrections |
| Lead | `bx_xm8btpa4` | WebKit · First lift, departure intervals and Shepherd mission after the solar, moon and Abort corrections |
| Lead | `bx_k4m4mta7` | WebKit · Inbound Mars flight reload, capture and tow after the solar, moon and Abort corrections |
| Lead | `bx_3w6emw28` | Chromium · Stock Moon survey, paid jumps, Meridian service after the solar, moon and Abort corrections |
| Lead | `bx_2njaqjfm` | Final · Read and fly a restored solar coast in chromium |
| Lead | `bx_augebtbb` | Final · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_ehmjydne` | WebKit · Stock Moon survey, paid jumps, Meridian service after the solar, moon and Abort corrections |
| Lead | `bx_9tqaw3rg` | Check custom burn and Abort in a fresh cockpit using unmodified default graphics settings |
| Lead | `bx_3mmczb9n` | Final · First survey from Venus all the way home in chromium |
| Lead | `bx_tsnmg23k` | Final · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_5rn5sdyg` | Final · First survey from Venus all the way home in webkit |
| Lead | `bx_vu866kaq` | Final · Read and fly a restored solar coast in webkit |
| Lead | `bx_ewkryn76` | Final · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_vm32yuw8` | Verify OP58’s pre-existing claim about refuelling for Europa and the effect of a station visit on the next quote |
| OP57 | `bx_dk5p7g2k` | Recheck the Abort and Hide tips tap targets, remaining cockpit instruments and default graphics after OP54 |
| Lead | `bx_afm7mdpb` | Reproduce and repair off-Earth manual and automatic burn panel obstructions with the Earth lesson absent |
| OP59 | `bx_h4rj6aee` | Recheck Jupiter service advice, orbital readings and refusal-to-ready estimates after OP58 |
| G117 | `bx_yqnkeznb` | Stabilise the newer Sandbox interruption fixture during Continue Earth on slow renders without weakening savedAt or real reload assertions |
| Lead | `bx_475thbhb` | Check Earth cockpit Autopilot and replay on local and long coast flights and preserve Space station actions on smaller screens |
| G118 | `bx_cu7mexwm` | Fix the two OP59 advice gaps for Hyperion from Shepherd and Callisto and Ganymede at intermediate fuel and heights |
| OP60 | `bx_ydf53r9z` | Verify stricter multi-tab timed save and paid jump setup from G117 including the 30-second callback boundary |
| Lead | `bx_q8pzwknt` | Confirm Shepherd and Stormwatch advice and fuel before docking on compact screens in G118 |
| OP61 | `bx_sy97agch` | Review the Callisto, Ganymede and Shepherd service suggestions including the wider moon survey in G118 |
| Lead | `bx_amr6w78s` | Build the reviewed station advice, cockpit layout and guest recovery tests together |
| OP62 | `bx_ratgn7bu` | Recheck OP57 cockpit flight on a distant start and review coast, Replay and rotation fixes |
| Lead | `bx_mfrf79et` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_j224rkkm` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_sweuudyd` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_b5qu9qu9` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_s27uc5y9` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_hgb6nnzr` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_52vmehxs` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_3n79wsdp` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_zrx2a2mm` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_uqvw5afb` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_4jh6gxnz` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_x9zcg5qc` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_cxrz7ytz` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_p59h58u9` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_vs5mek2p` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium |
| Lead | `bx_m24vhsgp` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit |
| Lead | `bx_w64zped3` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_6va2x27y` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_xkscwes5` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_4zmj9eeg` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_89yhd2sr` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_btq5e85f` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_4zwqdxd6` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_xu39vtfw` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_dw3m7fsw` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_4uu9cbad` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_4gbn9ra6` | Combined · Read and fly a restored solar coast in webkit |
| G119 | `bx_m5npacg9` | Give pilots a useful next stop on viable Saturn departures that need a different orbit, and check the safe limits on eccentric Jupiter hints |
| Lead | `bx_ppfhkk4h` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_ex695bt9` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_gtuna23c` | Reproduce when Controls returns over cockpit guidance on a short tablet or a pilot leaves an offer open |
| G120 | `bx_nmvh7xf3` | Reproduce OP62 steering, short portrait offer and cockpit instrument clearance without Controls during coasts and powered flight |
| G121 | `bx_44332wjg` | Keep guidance and view buttons distinct with Controls open on short landscape phones |
| G122 | `bx_6g6ssbjw` | Short portrait steering tray and instrument legibility when Controls is open |
| Lead | `bx_ae7rs9mq` | Verify the Shepherd detour in the Autopilot menu on short portrait and tablet screens |
| OP63 | `bx_fen56jbj` | Check Saturn detour guidance, measured departure states and the Jupiter encounter limitation |
| Lead | `bx_ezhu66p7` | Reproduce near-berth refusals, confirm stationary advice and check narrow touch states after closing Controls. |
| OP64 | `bx_x7bqtcgt` | Recheck open steering, feedback, sound and lesson geometry across split screen, desktop and tablet in 37a78c8d. |
| OP65 | `bx_fyk689ey` | Review phone Controls, steering, invitation and guided landscape cases from G120, G121 and G122. |
| Lead | `bx_h8xdt9pb` | Typecheck and build the combined flight and controls changes before replaying the production checks. |
| Lead | `bx_qmcxt6pm` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_2mnkfasx` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_a2dggfh2` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_pzuv5yez` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_43x45x3c` | Reproduce OP64 with active, interrupted and muted sound during flight with Controls open. |
| Lead | `bx_rv38s3dy` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_usqsah5r` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_pkef57za` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_xtzvfcss` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_7qju9t5r` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_y88bp736` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_2fwwxk5t` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_etgmbfun` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_3purtaes` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_bt9qhejg` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_qa67wkzm` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium |
| Lead | `bx_23f2dhfp` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit |
| OP66 | `bx_epwt3kaa` | Verify the post-service departure advice at Shepherd using the live station sample and corrected estimates. |
| G123 | `bx_q5mvk4f3` | Reproduce OP65 active lesson versus Pause during coasts on short portrait phones. Fix and test the real touch targets. |
| OP67 | `bx_raktp9w3` | Verify the sound controls, log and instrument face with the steering keys open in a guided and independent flight. |
| Lead | `bx_k4r69dvj` | Check the player evidence links and the completeness of the review index against the combined diff. |
| Lead | `bx_c46c2e7u` | Verify access to guidance, Pause and Mute while switching from chase to cockpit with the hand controls open. |
| OP68 | `bx_2bdatkvt` | Verify G123, the first lesson with the keys open and the home indicator clearance adjustment after OP65 and OP67. |
| Lead | `bx_74v5endz` | Build and freeze the combined game for the complete test run, including short portrait guidance and sound. |
| Lead | `bx_sb7zwawf` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_346rcs9u` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_322rnaen` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_j6p557td` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_qkmh4ayh` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_jzef27wf` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_bvrq43bs` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_xrd2kfcx` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_3c45zrne` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_b47rmxzr` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_f4ub499k` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_vn4jzaxt` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_5nd4f9e3` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_2v9kednj` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_xgpe2x7r` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_hzymmb92` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_rzb488h8` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_jqxng5d4` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_4srjr9vg` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_w7k2ez8r` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_65vfmmm9` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_w24d9e2q` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_2rvb33af` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_ae7smkq6` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_nw3bceqt` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_59ksgha7` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_9n9jj72g` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_cdbhzwgd` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_gvvg3etr` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_tfsvvhtc` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_v5jz4762` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_2x8p2azd` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_e9y3anpp` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_tg3zcvr9` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_32m6ah6a` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_rmdcda6t` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_f7uz8x2r` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_4cckeev3` | Combined · m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_9cntjmdr` | Combined · m5-navigation · Target navigation and camera feedback |
| Lead | `bx_h49sfufe` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_vz63s932` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_zq2yctac` | Combined · m6-codex · Collection log, field notes and presentation |
| Lead | `bx_u4ashqu3` | Combined · m6-readout · Cockpit and flight instrument readouts |
| Lead | `bx_rx79cy8k` | Combined · m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_6e4d59jt` | Combined · m8-endurance · Repeated observations and renderer reuse |
| Lead | `bx_5xa3e8r8` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_29xe8g46` | Combined · Observatory return and opening guidance |
| Lead | `bx_bawyk42r` | Combined · m7-craft · Ship appearance in flight |
| Lead | `bx_g7euc4wc` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_mmcddsra` | Combined · m8-telescope · Telescope operation and rendering |
| Lead | `bx_j74fb8ur` | Combined · m8-worlds · World relief in motion |
| Lead | `bx_7n4x5mzz` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_cjk6bty4` | Combined · Three manual burns from Earth to the Moon and a full orbit in chromium |
| Lead | `bx_j6dyn23z` | Combined · Three manual burns from Earth to the Moon and a full orbit in webkit |
| Lead | `bx_fdcmeg2x` | Combined · m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_radeujx6` | Combined · m7-pilot · Pilot response and observations |
| Lead | `bx_ns8b7aaa` | Combined · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_97tssvkw` | Combined · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_sn3sy7na` | Combined · m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_up7qb39v` | Combined · m8-craft · Phone opening and texture budget |
| Lead | `bx_cqkbas58` | Combined · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_au2y9pqf` | Combined · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_gnj79r9h` | Combined · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| Lead | `bx_9fnkmqfm` | Reproduce OP68 on a short phone with Landing controls open during guidance and test the fix in both browser engines. |
| Lead | `bx_7cp37n2s` | Combined · m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_8a9pqk4z` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_r794kybf` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_sz7epup5` | Exercise guidance with the landing deck and steering on WebKit and Chromium, including an approach near the lunar surface. |
| G124 | `bx_u8x3u25x` | Refuse an unaffordable orbital Approach before taking control. Explain any later refusal on the landing deck. |
| OP69 | `bx_4cbjsd84` | Recheck OP68, steering during approach, sound and the landing deck on short phones, including a real lower-edge Pause tap. |
| Lead | `bx_8z4dsdff` | Reproduce the stock guest descent burning fuel before the refusal through touch controls. |
| Lead | `bx_8z4dsdff` | Reconcile check logs against each build, scenario and emulated browser while testing the first Moon approach. |
| Lead | `bx_m8kk78c5` | Repeat the first tutorial trip to the Moon, refuse a low-fuel landing and keep the tank in Chromium and WebKit. |
| G125 | `bx_feqec45j` | Reveal the two Auto choices after a real tap on a short phone and keep the refusal and crew controls readable. |
| G126 | `bx_57v5w84m` | Reconcile the live engine state, control ownership and Cut message when reopening the landing panel during guided flight. |
| OP71 | `bx_jg4ad9fc` | Check the tall powered controls, evidence and OP69 follow-up. G126 owns the conflicting engine text. |
| Lead | `bx_55vd59d4` | Check a viable descent via the very same Auto menu after changing lunar altitude, through handover. |
| Lead | `bx_4andnnn6` | Recheck the open interaction tray and the sound bar on a tall cockpit with the first invitation unanswered. |
| OP70 | `bx_qnx72zv4` | Independent Opus 5.6 High recheck of G124 orbital descent fuel budgeting, handover and the real stock lunar route |
| G127 | `bx_mupr8pxv` | Prevent a fresh lunar pilot commanding an immediate retrograde altitude change through Far Lantern without a Move clear prompt. Keep viable departures and station physics. |
| Lead | `bx_hmw8kydc` | Check approach choices and fuel after the combined panel changes, cockpit invitation recovery and powered Manual handover in both browser engines. |
| OP73 | `bx_58rewrsm` | Opus 5.6 High recheck of the unanswered invitation, deck and sound placement, powered Manual handover and the OP71 follow-ups. |
| G128 | `bx_d5a4qphq` | Rehearse a marginal Approach from safe orbit before spending fuel. Preserve viable missions and distinguish suborbital rescue from a promised landing. |
| G129 | `bx_y7e6d4mb` | Clarify the paused forecast during powered external guidance while keeping real unpowered impact warnings. |
| Lead | `bx_7ggykxpq` | Check orbit-reached retirement, failed hover explanations and log ownership across new burns, trim and control handoffs. |
| Lead | `bx_98kj3xcs` | Follow the 104 km station warning from fresh shared orbit through clearance, descent, settlement and return to flight. |
| OP72 | `bx_3kd9ny2r` | Opus 5.6 High verification of the G125 short screen menu, the first Moon voyage and both engine replays on the updated tall phone layout. |
| OP75 | `bx_43jz8m5e` | Opus 5.6 High recheck of OP73 stop messages, takeover log, paused braking and the OP70 late failure case on the combined landing implementation. |
| G130 | `bx_s5q67mv8` | Keep refused Auto commands visible over distant terrain without obscuring active braking, fuel or near-ground hazards. Check the short layout with the panel tests. |
| Lead | `bx_k8e9ctjq` | Reproduce the Earth orbit refusal through the real phone keys, check repeated taps, and compare marginal and feasible lunar fuel loads in the combined game. |
| OP76 | `bx_v7c4k33p` | Opus 5.6 High recheck of the 250 m descent quote, marginal-fuel refusal and safe cancellation with another controller still flying. |
| OP74 | `bx_3afb5d7b` | Opus 5.6 High assessment of the Far Lantern warning, the move clear path and a launch after landing at the end of the updated voyage. |
| G131 | `bx_678nfud6` | Distinguish local assisted coasting from a real lack of thrust when paused. Check safety warnings for Rate, Approach, To orbit and manual flight. |
| Lead | `bx_852n5aux` | Reproduce a stale orbital refusal after a transfer to Far Lantern, refuel and departure. Check invalidation when the pilot changes the situation. |
| G132 | `bx_e7q88j2f` | Keep Approach usable under warp, make repeat requests idempotent and keep deferred handover safe through active guidance, trim and a slow estimate. |
| G133 | `bx_echpv7sd` | Keep the nearby departure caution through moderate opening or lateral drift if the burn can cross the station before the predicted miss. Keep Move clear unobstructed. |
| OP77 | `bx_gxmwh7c3` | Opus 5.6 High check of the compact landing deck, refusal messages over water and accidental cancellations when the command row changes. Verify the late service correction. |
| OP78 | `bx_d33g2vqx` | Opus 5.6 High recheck of the paused forecast during local surface guidance from OP75, including G129 and G131, handover, manual throttle and Cut. |
| OP80 | `bx_atnrr7uu` | Opus 5.6 High G133 and G127 recheck of OP74 for immediate lowering burns past the station, borderline drift and the safe Move clear route. |
| OP79 | `bx_n5wcyx4a` | Opus 5.6 High recheck of the orbital reserve estimate with an active pilot, high warp and a slow device after G132 and G128. Verify refusal, double orders and late burns. |
| Lead | `bx_ur9nc6dd` | Play the Damp and 100× lunar handover in both mobile engines. Check the estimate, hover, reserve, Cut and intentional takeover. |
| G134 | `bx_hkyfuajj` | Repair the low fuel braking forecast and recognize controlled Mars climbs above the atmosphere. Test paused and active guidance, landing and intentional Cut. |
| G135 | `bx_ycvnvbna` | Retain deferred Approach through display changes and avoid a false guidance change after a dialog descent starts. Preserve cancellation and control authority. |
| OP81 | `bx_c8fs7wy5` | Opus 5.6 High assessment of the OP80 corrections in 57bc96a0. Verify caution when drifting back after Move clear or passing the collar while aligning. |
| OP84 | `bx_jeunsyy3` | Opus 5.6 High recheck of G135 after OP79. Changing the display while Approach is pending must respect pilot intent, including Close, Cut and the 250 m target. |
| OP83 | `bx_h23tuakp` | Opus 5.6 High G134 recheck of OP78 on low-fuel lunar approaches and powered Mars ascents in the pause and flight displays. |
| OP85 | `bx_8gr7237s` | Opus 5.6 High verify that the station departure caution now covers OP81 sideways drift during alignment through both faces without blocking a safe burn. |
| G136 | `bx_vucwph2a` | Fix Cut from outside the deck while a fuel check is pending. Clarify feedback during an active descent and the requested pace during the check. |
| OP82 | `bx_n8aj2prd` | Opus 5.6 High recheck OP77 and the low hover instructions after a 100× approach. Include the 375 × 553 uneven ground recovery and the 390 × 700 wrapped refusal. |
| G137 | `bx_8vvzj9qw` | Correct the paused forecast on Rate, settled descents and low fuel per OP83. Use real landing and unsafe descent tests. Preserve healthy coasts and Cut. |
| OP86 | `bx_mmt882gx` | Opus 5.6 High recheck OP85 on station departures in 15f26783. Verify cautions beside the arrays, during the burn and after a safe Move clear. |
| OP87 | `bx_9pwpq4h4` | Opus 5.6 High verify OP84's pending Approach cancellation, hover message and pace. Include the short phone feedback and tests at 1a925169. |
| Lead | `bx_s9sxxgmq` | Reproduce OP86's interrupted Move clear and test the instruction to try again. |
| G138 | `bx_mb8b4kw3` | Check the whole footprint before advising a controlled descent on a site that looks clear from above. Cover OP82 and preserve the real ground contact rules. |
| G139 | `bx_6j3sdbt4` | Respect the actual time when the deck changes keys during a deferred Approach. Keep an immediate, intentional takeover and Cut available. |
| Lead | `bx_s9sxxgmq` | Verify OP82 dock-to-hover hints, lateral flight near rising terrain and touchdown from Rate. Reuse the integrated journey sandbox. |
| OP88 | `bx_vursj95c` | Opus 5.6 High verify G137's landing warnings in live flight, during pause and on powered touchdown. Include the OP86 correction to the Move clear message. |
| G140 | `bx_aqd6bjya` | Repair OP88 in landingRisk. Warn early enough to switch to Approach and settle during a Rate, Manual or Level hover or descent. Keep healthy climbs clear. |
| G141 | `bx_nkdnfwjz` | Reproduce OP88 in flight, add real reserve and pilot recovery tests in a separate file and check advice above 40 m on airless worlds. |
| OP89 | `bx_qtnh5z79` | Opus 5.6 High recheck OP82 landings at 43591fa9. Verify G138 and lead's terrain, Rate and uphill collision handling, guidance and tests. |
| OP90 | `bx_v7f9c23c` | Opus 5.6 High verify OP82 repeats at 43591fa9. Check G139 post-swap guard, intentional commands, tests and pictures. |
| Lead | `bx_9ng9akva` | Verify the low fuel prompt, Auto navigation, level and manual trim on active and paused flight panels. Check real fuel reserves and landing. |
| Lead | `bx_htt8u5nu` | Build the combined candidate with G139, G140 and G141 after the short phone and warning checks. Parent for fresh test sandboxes. |
| OP91 | `bx_c92vtg3y` | Opus 5.6 High recheck OP88 with G140, G141 and lead controls at 2ec7e0f8. Verify the suggestion is timely, the panel key works on a short phone and healthy coasts still fly. |
| Lead | `bx_6zadet3p` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_c7t9wxu9` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_a49phkav` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_qym9t2d8` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_x2pr57a7` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_4zt7q7fd` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_238r73ru` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_6wa5q7md` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_jtmjte8s` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_v368p5dp` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_pnr5bvnz` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_fv5qenrq` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_hyunu55f` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_vwbxcwe9` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_77pb3hsk` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_5pdr4vgq` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_hm84mqhe` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_sfbk9yz2` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_ym3ffxca` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_zkm4f35v` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_28r75u5n` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_k46sm6b5` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_qt266xke` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_qqxjed8r` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_awaku782` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_k4g3p5rr` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_7ha4qp5f` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_bwe57kwu` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_s94mzdtn` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_nmpxuj6y` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_9buwsb9b` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_tqxryuc6` | Trace the departure, recovery write and reload in the paid jump under Chromium, and check WebKit startup on Atlas. |
| Lead | `bx_36hgh2c9` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_svn9tk75` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_5u4tvr7b` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_zshvn2kp` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_p32x4z2k` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_n4k38544` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_wuq65hq9` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_njpebmm4` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_6bg5kj3n` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_327cvhy5` | Combined · Observatory return and opening guidance |
| Lead | `bx_umpx7fds` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_62v7f3rx` | Combined · m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_7xe9zc9a` | Combined · m5-navigation · Target navigation and camera feedback |
| Lead | `bx_dk8362da` | Combined · m6-codex · Collection log, field notes and presentation |
| Lead | `bx_vv2e6hzh` | Combined · m6-readout · Cockpit and flight instrument readouts |
| G142 | `bx_rnxu69sb` | Reproduce the missing paid jump recovery key when storage starts slowly. Address verified causes and cover them without weakening the reload check. |
| Lead | `bx_ymgh35f5` | Combined · m7-craft · Ship appearance in flight |
| Lead | `bx_kvjpqpzc` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_t4fgqc6t` | Combined · m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_4nvgecab` | Combined · m7-pilot · Pilot response and observations |
| Lead | `bx_mb895v5d` | Combined · m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_j5meutax` | Combined · m8-craft · Phone opening and texture budget |
| Lead | `bx_yqd3he7b` | Combined · m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_scykp9n4` | Combined · m8-endurance · Repeated observations and renderer reuse |
| Lead | `bx_jzbzz8kb` | Combined · m8-telescope · Telescope operation and rendering |
| Lead | `bx_tc36rxp9` | Combined · Three manual burns from Earth to the Moon and a full orbit in chromium |
| Lead | `bx_s9ea9h9q` | Combined · m8-worlds · World relief in motion |
| Lead | `bx_pzpx6dne` | Combined · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_6sn4pwyc` | Combined · Three manual burns from Earth to the Moon and a full orbit in webkit |
| Lead | `bx_8fj84h6d` | Combined · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_ggjghnbh` | Combined · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_tqxryuc6` | Verify the intentional silent-flight return after waiting for a confirmed ordinary save. Repeat on Chromium, WebKit and Firefox. |
| Lead | `bx_m388pybv` | Combined · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_kdtcfj9z` | Combined · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| G143 | `bx_3vskfuk6` | Check the missing Skip lesson action after opening the speaker beside Landing controls on a large phone. Preserve the test and real tap targets. |
| G144 | `bx_ss9492ue` | Estimate the cost of slowing and settling all the way to touchdown. Preserve warnings in trim, during Settle and in a low hover. |
| G145 | `bx_3v7gg2cw` | Fly the final 40 m in the OP91 reproductions. Check real fuel and advice across worlds, modes and delayed reactions. |
| Lead | `bx_vsdgsj5j` | Keep the low fuel alert and the right control visible while following Approach, Rate and Settle on short phones. Verify fully reachable controls. |
| G146 | `bx_ee54smsu` | Keep the offline resume notice accurate during a pending retry. Test both successful and delayed reconnects. |
| OP92 | `bx_8u7w5hss` | Opus 5.6 High recheck of OP91, G144–145, warning consistency and the final 40 metres on short phones. |
| OP93 | `bx_nfahcz34` | Opus 5.6 High recheck of slow storage on paid jumps, offline resume on a pending retry, and sound with a lesson or a verified Earth save. |
| Lead | `bx_euraxqep` | Build the combined game and prepare clean copies for release checks. |
| G147 | `bx_zz25qjhr` | Keep mission advice honest when there is too little fuel for an orbital launch from stable ground. |
| G148 | `bx_2358ne5s` | Make a second slow storage open safe and visible during jump or refit. Test OP93 F1 and recovery ownership. |
| G149 | `bx_9adz9tdy` | Fly a zeroed sideways descent, gear-down low hover and a rough-ground shift in the real controller. Find safe guidance limits and add regression tests for OP92. |
| OP94 | `bx_cf8wweb8` | Opus 5.6 High recheck OP92 at low hover, rough or moving sites, contact, and G149. Include the short phone flight and both surface buttons. |
| OP95 | `bx_esjpsj82` | Opus 5.6 High check G147's landed mission steps, ascent budget and completion from the Moon with only 13 kg. Include the real trip and survey evidence. |
| OP96 | `bx_8s5bd4x7` | Opus 5.6 High recheck of OP93 F1 and F2, G142, G146 and G148. Inspect adoption safety with a slow or unavailable writer and the online retry receipt. |
| Lead | `bx_8h3g3np6` | Build the combined game after the short phone touchdown, mission survey and slow storage checks. Prepare clean copies for verification. |
| G150 | `bx_ybvzmjc9` | Follow actual deck prompts during a late crossing, a 5.5 m Settle and a 3 m braking hover. Verify OP94 on the controller and gear. |
| Lead | `bx_w3mvr9hm` | Exercise the same fuel advice on real control rows, keep a safe action visible through braking and verify abort priority. |
| G151 | `bx_pt5chcnf` | Correct OP95's false choice between launch and a previous save. Use reachable survey actions, affordable ascent and existing Sandbox service. |
| G152 | `bx_wtd272qn` | Fly OP95's low Mars or Io and below-mean Moon cases, including the existing Sandbox return to service. Supply real control and cost evidence. |
| OP97 | `bx_93gtnkm5` | Opus 5.6 High recheck of OP94’s late crossing and drift hazards on the actual controller and gear. Check G150, the deck and short phone evidence. |
| Lead | `bx_2edcvugr` | Fly the dry Mars survey and the low Moon valley departure through the short phone panel. Check the game archive and mission after each. |
| OP98 | `bx_s7rugskd` | Opus 5.6 High recheck of OP95 on Mars, Io and the Moon. Verify G151 and G152 on the actual costs of leaving the ground and reaching a survey, Service or a jump. |
| G153 | `bx_zkyyxz3p` | Prevent Gear down hiding an urgent fuel warning in air on Mars and Io. Fly the approach on the controller and gear. |
| G154 | `bx_23dpatbd` | Replay the partial braking cues on Europa and its neighbours. Check appropriate reaction time and true stopping limits. Supply tests for the grounded result. |
| G155 | `bx_4nj25u9c` | Offer reachable drive purchases on the pads before saved flights. Keep the next mission step through a coast or a small moon departure. |
| G156 | `bx_qn74e6ea` | Verify the route from landing and the first report to the next mission, drive purchase and a real return trip. Check Two bearings on a small moon. |
| OP100 | `bx_sdbsx373` | Opus 5.6 High recheck of OP97 in the combined G153 and G154 guidance. Repeat an Io gear-down hover and a braking Settle. Preserve the safety of a clear landing. |
| OP99 | `bx_cwnrdgvx` | Opus 5.6 High independent review of the short phone controls, dry Mars and valley flights. Verify the ground survey, climb and landing from player evidence. |
| Lead | `bx_2edcvugr` | File First light on a short phone and test the steps to buy a drive on the Mars landing. Compare them with the flight after the purchase. |
| G157 | `bx_adwxwg26` | Keep needed warnings above rough Mars ground and through the last eight metres of an atmospheric hover. Recheck actual Settle costs. |
| G158 | `bx_ybj9ncwb` | Identify and fix the intermittent WebKit timeout before the isolated panel appears. Verify with the real two flight control cases. |
| OP101 | `bx_748jn2ha` | Opus 5.6 High recheck OP98 across G155, G156 and the real touch departure from Mars. Check small-moon readings, eligible drive purchases, trade-ins, coasting and both fares. |
| OP103 | `bx_bkwszksc` | Opus 5.6 High recheck OP99. Verify instructions on a dry ship, on foot and after reload. Check purchase receipts, control labels and integrated phone views. |
| OP102 | `bx_cpxk2t5c` | Opus 5.6 High recheck OP100 across the Mars and Io reserve warnings, rough ground, Rate and Approach handovers. Check the G158 WebKit evidence separately. |
| Lead | `bx_c8b4pn3u` | Build the integrated game after the surface guidance changes and prepare clean copies for all release checks. |
| Lead | `bx_nc9rjb29` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_9y25dm5w` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_khqn6e26` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_uwgff39s` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_xrx5edp4` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_szttsqnx` | Combined · chrome · production flight and interface checks 2 of 4 |
| G159 | `bx_hhvtpjuk` | Fly past the first small moon bearing through real Circularize or another usable path to the second reading. Supply controller regressions. |
| Lead | `bx_h5zprxsf` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_m5cxpwvw` | Combined · chrome · production flight and interface checks 4 of 4 |
| G160 | `bx_4rk588jt` | Verify recoverable routes from the nearly vertical climb when circularization is unavailable. Test landing, alert timing and the small Deimos case. |
| G161 | `bx_scjzrqqf` | Give the pilot time to Cut when pricing a paid climb. Keep instructions stable while burning and test the last affordable departure. |
| Lead | `bx_hgmjy29s` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_6ghy66ch` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_xfmc4h6v` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_w33b5c4d` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_2wt5tp55` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_3nk8jy56` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_g59kyu38` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_kt3sg6cm` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_h3vgjyzx` | Make the mission board, the scanner and the flight strip agree on the safe route after a first reading. |
| G162 | `bx_mhdrjcm5` | Keep the low-fuel sidestep open 4–5 m up and verify a real landing on rough Mars and Moon terrain. |
| G163 | `bx_mkfzt83g` | Provide an editable sideways burn estimate for a rising small moon flight after the first bearing. Verify against real flight examples. |
| G164 | `bx_nkdryzdq` | Exercise the new survey draft alongside existing lunar editing in a small desktop and touch planner. Check the summary and verify a real second scan. |
| OP105 | `bx_awr63t6e` | Opus 5.6 High verify the final seconds of affordable paid climbs, including three seconds to Cut and the jump fare warnings. |
| OP106 | `bx_z4guffnn` | Opus 5.6 High recheck the low-fuel sidestep and full landing sequence from uneven ground on Mars and the Moon. |
| OP104 | `bx_2dhm25wn` | Opus 5.6 High verify the small moon survey and recovery, including flight advice with a drive and after a first scan. |
| OP107 | `bx_sjsqxt5h` | Opus 5.6 High check the Survey course UI, editor, forecast, save restoration, tutorial and real flight stills. |
| G165 | `bx_55wge8y6` | Follow the paid Triton ascent from the pads to Galaxy and keep the correct next control through coasting. |
| G166 | `bx_ye3773u3` | Allow enough warning for rough terrain, sidestep, braking and Settle. Verify short and delayed pilot responses on all four axes. |
| G167 | `bx_b9vac7eq` | Fly real hover and braking sequences with three seconds per control on different terrain and test the remaining trade-offs. Tests only. |
| Lead | `bx_9v9sk6ye` | Show the immediate survey or recovery action in a live impact warning and verify a missed burn in flight. |
| OP108 | `bx_a2gpvxnc` | Opus 5.6 High check the two Triton departures, paid ascent through Galaxy, the other climbs and the To orbit recommendation. |
| OP109 | `bx_ecdqj4q9` | Opus 5.6 High recheck the low-fuel warning through the first clear approach, movement and braking with delayed responses. |
| OP110 | `bx_kbx7waua` | Opus 5.6 High check the flight warning from the first reading through a missed burn, escape and landing. |
| OP111 | `bx_6jgdry2y` | Opus 5.6 High recheck To orbit with a drive fitted and the paid manual departures after OP108. |
| Lead | `bx_w4fzpwje` | Build the integrated game after the surface guidance changes and prepare clean copies for all release checks. |
| G168 | `bx_39feahrq` | Keep the rough-ground reserve through Settle and wait for drift to stop when fuel allows. Retain timely last-tap guidance. |
| G169 | `bx_unvzxhxv` | Follow the actual low-fuel cues through drift, braking onto a rough site and final Settle. Reproduce OP109 and add player regressions. |
| Lead | `bx_2qr3q645` | Check OP110 departures, warnings and panel instructions. Verify G168 in the cockpit panel. |
| OP112 | `bx_7fscwaxa` | Opus 5.6 High recheck leaving a survey moon at 100×, preserving the chance to brake, touchdown cues and planned departure after OP110. |
| OP113 | `bx_pmqwqxf6` | Opus 5.6 High recheck OP109 hazardous drift through braking and touchdown with the G168 and G169 changes. Include late and last-tap cases. |
| Lead | `bx_39vrkxku` | Build the integrated game after the surface guidance changes and prepare clean copies for all release checks. |
| Lead | `bx_a97hrzga` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_dtqjstx7` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_sk4zmjdg` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_hvhmhuuh` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_ws9gt5ej` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_uqg6nbdn` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_qye44f7r` | Check that the pilot sees a fresh flight instruction once an escape warning is acknowledged. |
| Lead | `bx_thh64bdz` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_pbv7qtan` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_3c2bmqqr` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_ubpcg4tz` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_rr88tbyg` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_whgdmc6d` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_n2u8bxt4` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_b4kdcax9` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_vjf9qab7` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_wbxcw59p` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| OP114 | `bx_ckn8md5x` | Opus 5.6 High check expiry of the survey escape warning and acknowledgement on another takeoff, including manual controls. |
| Lead | `bx_ku6z4sz8` | Build the integrated game after the survey escape warning fix and prepare clean copies for all release checks. |
| Lead | `bx_dhrmurz3` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_48jd86jq` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_9pq2yg22` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_2g4vqzba` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_wda6jy83` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_95z9k24m` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_9jyg5pdr` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_4d8j8p4j` | Combined · chrome · production flight and interface checks 4 of 4 |
| G170 | `bx_fpmsxukq` | Preserve the fuel warning while braking just below the sidestep threshold. Check the real minimum near the ground. |
| G171 | `bx_k4tgbfhx` | Verify Io with 2.5 seconds per tap and test the below-threshold recovery on rough terrain. |
| G172 | `bx_v2zubxq5` | Resolve the stable two-pad Mars landing that blocks takeoff, keeping contact and impact rules intact. |
| G173 | `bx_cc9uyavz` | Reproduce the stuck Mars landing and verify support, save, reload and a clean powered takeoff. |
| Lead | `bx_mmt7t96f` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_wtnx5c26` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_95ks59w8` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_hpyu54jd` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_8z3rfugg` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_rz4fxvyf` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_4jetpfd5` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_38bhkdt9` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_q9nhpphb` | Reproduce OP114 with Rate and steering held before a survey warp. Check refusal, release, acknowledgement and coast. |
| OP115 | `bx_2c4f3qsa` | Opus 5.6 High check that rejected warp taps on Deimos explain why, that acknowledgement still works after releasing the controls and that the pilot can still brake. |
| Lead | `bx_pk5tftx2` | Find a readable place for periapsis on a short phone while steering. Compare actual cockpit captures at both sizes. |
| OP116 | `bx_vrwaadsz` | Opus 5.6 High replay the supported Mars landing through save and relaunch and check the new terrain contact normals across the landing cases. |
| OP117 | `bx_pbzdm362` | Opus 5.6 High verify the low hover brake change on the integrated Io, Mars and earlier rough approaches. |
| OP118 | `bx_5hbbm8k7` | Opus 5.6 High verify that accepted warps clear their own refusal without silencing flight alerts and survey confirmation. |
| G174 | `bx_9gx923jk` | Keep the rough-ground stop and sidestep consistent as fuel and clearance change. Own the deck logic and focused braking tests. |
| G175 | `bx_57mpbsrd` | Reproduce the Io 57 s and late hovering routes through real landing controller, tests/roughRecovery.test.ts and matched comparisons. |
| G176 | `bx_jew99nt7` | Show the pilot a clear sidestep at both fuel levels and a late hover on the live touch panel with regression tests. |
| OP119 | `bx_szm8kd75` | Opus 5.6 High check the short phone cockpit while steering, including moving the obscured figures, restoring the display and taking over a burn. |
| Lead | `bx_yjg3p2pa` | Check changed files, documentation and attribution of the recent work before the final run. |
| OP120 | `bx_xg5p7m2k` | Opus 5.6 High Recheck the two Io recoveries across a fuel change and a late tap, on the integrated game, tests and stills. |
| Lead | `bx_7am8kxxb` | Build the integrated game after the surface guidance changes and prepare clean copies for all release checks. |
| Lead | `bx_t5h3aqyj` | Verify visibility of the short phone cockpit while paused and on resuming flight, including the physical readings and mask. |
| G177 | `bx_9kddgqnv` | Use timed approaches to decide whether a slightly earlier warning prevents late stops at the gear without losing the existing low-fuel recoveries. The lead deleted the first fork `bx_qzqy3uep` when startup stalled. |
| OP121 | `bx_4kjygqn6` | Opus 5.6 High Recheck the paused countdown, steering and takeover notice alongside panel restoration after OP119. |
| Lead | `bx_bzt6k8ep` | Check a guest lesson from the homepage on default graphics, including turning the phone, reading the planner, and returning after autosave. |
| Lead | `bx_bwu223rf` | Reproduce and correct the paused countdown and takeover notice in the default camera, then recheck the cockpit after OP121. |
| OP122 | `bx_2txc3yvz` | Opus 5.6 High Recheck chase and cockpit during paused countdown and manual takeover after OP121. |
| OP123 | `bx_2mync876` | Opus 5.6 High Check the earlier stop over known rough ground against the Io and other matched approaches in G177 after OP120. |
| Lead | `bx_afdr77es` | Build the integrated game after the two camera, landing and autosave fixes and prepare clean copies for all release checks. |
| OP124 | `bx_fkvyd2pv` | Opus 5.6 High Check the guest and account save promises on the homepage, and trace a fresh flight through a local return with the supplied views. |
| Lead | `bx_28zv2uwc` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_d3cht7b7` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_k6nf3h8a` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_brw2rjt9` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_g6nnwy7w` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_ghmsbuxf` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_fzzx96fb` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_hyty9hcw` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_v94duect` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_xc73kz3z` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_v7cgf9f6` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_8tsrutb2` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_zcukt3zy` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_h8fe6muk` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_veuwxudn` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_zcssfftu` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_9nq65cxp` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_m4z8xmjs` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_b3yd2nzu` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_6a2cqbyc` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_9uqa9n7z` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_25sc2anz` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_3v4fpmhk` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_5k3dg9gv` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_zr4mmcf3` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_s4xsdg7p` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_peq53hc3` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_ayv437bj` | Combined · Read and fly a restored solar coast in webkit |
| G178 | `bx_2dnhsq9s` | Keep the instructions for crossing uneven ground consistent above 5.2 m and stop when the site clears. Test safe hover and refusal limits. |
| G179 | `bx_b5jkey5u` | Reproduce a premature instruction to stop over uneven ground on the landing deck. Check the repaired cues on short and tall phones. |
| G180 | `bx_rpewm5yj` | Compare literal panel guidance before and after the fix on an 8 m hover and 6 m descent with a slow slider or prompt pilot. |
| Lead | `bx_th4r4qxw` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_semsz77j` | Reproduce the possible OP122 pause collision with the log on a 375 × 667 phone and verify the typed HUD stub. |
| Lead | `bx_semsz77j` | Keep Zero rates visible at the clear edge with drift at or above 0.5 m/s and check both sides on touch screens. |
| OP125 | `bx_e6zwnuhc` | Opus 5.6 High Recheck the advice over uneven ground against OP123 and the rendered panel and timed tests, including the clear-site drift command. |
| Lead | `bx_bw8dph64` | Build the integrated game after the surface guidance changes and prepare clean copies for all release checks. |
| Lead | `bx_f55e5ugt` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_yx5wyryx` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_qs3v6bke` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_sdcss667` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_mnnzqcjj` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_e7cgenwd` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_gy8fk2kr` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_xw8m7c2a` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_hzp3admn` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_jch6gkma` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_h4uzrv66` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_hqjpqmqk` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_f7dw6ff6` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_bh6wume6` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_uffhtfgu` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_5hhfd5ys` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_sb5hryw9` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_gz3p9h77` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_6abwpk97` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_c862vt2r` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_7hawh96j` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_8fkmvr7m` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_p6efd8jm` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_f28bzdww` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_ysswu3cw` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_j2n6mf2n` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_p4jut6p9` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_gyckt8u2` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_w25c5n65` | Use real touch events on the 375 × 667 lesson, read the orbit messages, interrupt a countdown and fly the remaining plan on an ordinary clock. |
| Lead | `bx_czy7exjj` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_ukapr5hs` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_tqv6awgj` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_v84x6fjc` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_uhe8bqrg` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_vsrtytpc` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_g6tgfyg6` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_6jr642cz` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_pze8dtg6` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_grdy37sw` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_pa22ftjf` | Combined · WebKit · Teaching and flying freely across screen sizes |
| G181 | `bx_4gvj4un7` | Resolve OP125's misleading steep and low-gravity traverse directions at both fuel levels. Own the panel logic and its direct tests. |
| G182 | `bx_5tup8d9a` | Reproduce OP125's loss on Io and compare steep-ground flights on Mars, Moon, Mercury and Io before and after, following the real panel. Add a regression. |
| G183 | `bx_xv4nwxyk` | Exercise Rate on Mimas, Dione and other low-gravity moons. Prove whether a temporary tilt causes repeated stops, test gear safety and add a flight regression. |
| G184 | `bx_p95av8g9` | Test the actual phone panel when crossing a steep slope with low fuel. Follow up on slow, high-tilt crossings and compare accessible controls and warning text. |
| Lead | `bx_sy5u46am` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_uq9vf7qk` | Combined · Observatory return and opening guidance |
| Lead | `bx_j6xrjgk2` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_kbhkhh5h` | Verify safe tilt above 5 m, the real lunar handoff at 100× and a return to hover after a low climb. |
| G185 | `bx_ceu2ane5` | Reproduce the climb from a steep Settle on Io, test the hover instruction and compare low fuel, manual ascent and launch. |
| G186 | `bx_s6jvkbra` | Trace and repair the WebKit loss after an immediate reload during Collect. Own the storage code and unit regressions. |
| G187 | `bx_dkybjcch` | Reproduce and isolate the 2700 s interrupted reload on WebKit. Own browser checks for the restored sample and rewards. |
| G188 | `bx_87bzxkqz` | Compare a clear-site stop with Settle while drifting under low fuel on Mercury, and seek a safe rule for the panel across the same worlds. |
| OP126 | `bx_hpnfhggb` | Opus 5.6 High Recheck OP125 across the steep crossings, low gravity, recovery climb, restored Settle reach and tests through de7e332b. Compare literal flight decisions with the ship. |
| OP127 | `bx_5q3k5mdx` | Opus 5.6 High Recheck the interrupted collection and legacy save repair across all slots, claimed copies, multiple tabs and safety guards at 4e8e54d8, including G186 and G187 code and tests. |
| Lead | `bx_uxn23udd` | Build and prepare the combined game after the interruption and landing corrections. |
| OP128 | `bx_58nsxsz6` | Opus 5.6 High Recheck the combined low-fuel stop and touch landing on Mercury, Io and the Moon, including G188, 6054fdc1 and the lead phone captures. |
| OP129 | `bx_3arg276e` | Opus 5.6 High Recheck OP126 and the first-phone return stills. Climb speed, repeated taps and post-stop controls at b4d93e30. |
| G189 | `bx_zya7dhna` | Reproduce queued failures during a recovery refresh. Protect the previous owned copy, keeping warm writes immediate and other tabs safe. Own autosave, progress and their unit tests. |
| G190 | `bx_uq7h3jt9` | Check WebKit and Chromium immediate collection while the previous survey copy is retiring. Own countdown-save.spec.ts and browser evidence. Keep independent coverage of the existing race. |
| Lead | `bx_ckte4jcd` | Reproduce a pilot stopping at the first + tap on a slope, keep the climb speed visible and protect low fuel advice. |
| OP130 | `bx_wjkvnd6q` | Opus 5.6 High Recheck the low gap speed prompt through the intermediate taps at 030478d5 and the limited reserve case on Io from OP128. |
| Lead | `bx_55cd3kbk` | Check Collect at the survey receipt in Chromium and WebKit and preserve the warning while its interruption copy retires. |
| OP131 | `bx_7hdx45x3` | Opus 5.6 High Recheck OP127 with G189, G190 and the lead’s receipt timing, queued write and multi-tab failure tests on bd42c077. |
| Lead | `bx_mn9qjvy4` | Build the combined game after testing overlapping writes and reload on the survey receipt. |
| Lead | `bx_gtqw2trh` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_rpmdgrdh` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_adhmrm6q` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_erq2b8ua` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_gu7m5g45` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_8thtqceg` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_jbpbwtg6` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_f34tuwy8` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_ez9fd32t` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_by3wpuhg` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_wzbjxf6b` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_28bvrh4t` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_tt3dgzys` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_q9nnnt3v` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_b54zat3c` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_3av655py` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_3k5e3upv` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_2wq7zky6` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_f8au59vj` | Confirm every material change has a review assignment, check the handoff links and verify the review records. |
| Lead | `bx_vnu6kkzn` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_e75zu88t` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_b8eerc7z` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_fejwugzj` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_8gdfxzus` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_d2axhz89` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_hedusrsq` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_g7z42bex` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_srb9vs2t` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_9x33855y` | Combined · Read and fly a restored solar coast in webkit |
| OP132 | `bx_v3k723bq` | Opus 5.6 High Recheck the five mission, bearing and burn files changed after the first reviews. Verify the final survey departure, cancellation and return in the combined game. |
| Lead | `bx_sm7hmqzy` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_h97mcmpv` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_5cqq5jxz` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| OP133 | `bx_vxn84k9n` | Opus 5.6 High Verify the remaining launch note, control and landing test changes made after the original file reviews on the integrated game. |
| Lead | `bx_atkyqxfm` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_9rpuxjmx` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_99wdpdxp` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_8adcztr2` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_rbgakqau` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_cpafs9nb` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_ebngaak8` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_gyfp39nw` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_q6pyhtaf` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_4y5zt4pm` | Combined · Observatory return and opening guidance |
| Lead | `bx_53jy4ru9` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_t6242hyy` | Rebuild the same revision from a clean output directory and verify the release inventory before and after snapshotting. |
| Lead | `bx_bgfu5h56` | Check release contents on a clean fork and repeat the survey save notification while another archive reader is active. |
| G191 | `bx_nxhktka8` | Reproduce the rare loss on a survey notification and identify which commit woke Collect in a real browser. |
| Lead | `bx_vcwpr88x` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_7mbdx5g6` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_y7gqyqmc` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_86ap276a` | Combined · m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_bdhpvuj2` | Combined · m5-navigation · Target navigation and camera feedback |
| G192 | `bx_wy9jm4vx` | Give a pilot a valid way to slow down after a partially flown survey burn. Connect drift, Rate, Zero rates and Approach across mission and deck. |
| Lead | `bx_f8hnc87b` | Combined · m6-codex · Collection log, field notes and presentation |
| Lead | `bx_d2beq6zg` | Combined · m6-readout · Cockpit and flight instrument readouts |
| G193 | `bx_qzwc2rgh` | Fly the partially interrupted Enceladus and Mimas survey burns through recovery with real controls and add the regression tests. |
| Lead | `bx_rgkffaxj` | Combined · m7-craft · Ship appearance in flight |
| Lead | `bx_ghn7rngc` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_nu3gwmbz` | Combined · m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_8t2srrwx` | Combined · m7-pilot · Pilot response and observations |
| Lead | `bx_am49btgs` | Combined · m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_5zhpnhym` | Combined · m8-craft · Phone opening and texture budget |
| Lead | `bx_v933gp8h` | Combined · m8-device · Device self-test workflow in isolated local storage |
| G194 | `bx_q5yudvht` | Show the interrupted survey recovery on a small phone, test the visible controls and record the transition between Zero rates and Approach. |
| Lead | `bx_3khynkg7` | Check that an intervening time warp change cannot make the survey save receipt arrive ahead of recovery cleanup. |
| OP134 | `bx_uppen9zp` | Opus 5.6 High Verify the survey save repair with intervening time warp, cleanup and the corrected test trigger. Check the touch tray assertion raised by OP133. |
| Lead | `bx_62rggzj5` | Build the combined game without any previous output. Check every release file. |
| OP135 | `bx_t32yq45d` | Opus 5.6 High Check OP132's interrupted survey flights from the warning through landing, including 75 m/s recovery, the mission handover and the small phone evidence. |
| Lead | `bx_j5wcy3d9` | Reproduce recovery and quota cases from OP134 during a warp edit. Check stale writers, clean release and browser reload. |
| OP136 | `bx_umbbtbfa` | Opus 5.6 High Recheck OP134's two variants. Check recovery of claimed and refreshed copies when time warp changes and an older interruption remains. |
| OP137 | `bx_7ngj9rhc` | Opus 5.6 High Verify the delayed Scan and Collect warnings in the short portrait tutorial, coverage and stills. |
| Lead | `bx_j5wcy3d9` | Replay OP135 early Rate and near-orbit cases, timed storage and the matched control layout across browser engines. |
| OP138 | `bx_r28un3nf` | Opus 5.6 High Verify early Rate, coasting advice above 4.5 km and the second reading from a clear orbit. Check control reachability and the drift goal. |
| OP139 | `bx_yjymm3cw` | Opus 5.6 High Recheck the short phone invitation, coasting, changing target and receipt expiry during slow survey saves. |
| Lead | `bx_hszju3xj` | Build and verify the flight candidate inventory from clean output. |
| Lead | `bx_cd5eeytr` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_w2uqhva9` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_ugk9ax5g` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_e24fa4bd` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_8s94et27` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_pnfjf4xf` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_xxa6e8xn` | Replay the short phone Moon coast with sound open, a survey pending and an unanswered invitation on the clean build. |
| Lead | `bx_kxghg7v9` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_kgee5482` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_8xhbd8mk` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_wfayve2q` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_9xnvnptf` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_hgpnmtxa` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_mwf2vyg3` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_h5mvde9n` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_6n79fsq7` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_nw6ft2qv` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_zb9rcqsa` | Replay the OP138 Enceladus early hold with the deck closed and the Mimas second reading at handover. |
| Lead | `bx_s8vtdf2z` | Replay the Moon approach and find a clear patch by following the panel across longer stretches of uneven ground. |
| Lead | `bx_bxy27eqj` | Measure the open landing panel before and after pausing, sound selection and Flights on touch WebKit. |
| OP140 | `bx_xxvj92pf` | Opus 5.6 High Recheck OP138 and OP139 follow-ups together. Check the advice, high hold, Mimas scan, short portrait Moon coast, controls, before and after counts and regressions. |
| Lead | `bx_v9zzuq7w` | Build from clean output, verify all release inventory bytes and freeze for the final cross-browser run. |
| Lead | `bx_d7f9q296` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_rzkzpy77` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_4watgwfb` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_k9z8d6n4` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_y4a395vz` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_vxn2236g` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_2xqtwhez` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_tb3r56gw` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_qe647yun` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_64x9564p` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_renqnadc` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_y57f7hyy` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_sy9ve5dg` | Check closed landing alerts in five early Rate holds and a phone flight after an aborted survey burn. |
| Lead | `bx_q6ua5v9u` | Reproduce the reminder masking the Cut control in the flight strip and check both Impact and Terrain wording. |
| Lead | `bx_smnjtbhe` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_wvx5t9sr` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_bc2g8gr3` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_df8msgce` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| OP141 | `bx_nw3ayw8s` | Opus 5.6 High Check pause and resume telemetry, direct trim, Cut, and the longer lunar test crossing. Verify commands and warnings remain accurate. |
| Lead | `bx_8acmq3xg` | Build from clean output, verify all release inventory bytes and freeze after the closed-panel recovery fix. |
| OP142 | `bx_yqb3gfpa` | Opus 5.6 High Recheck the closed Rate warning after a missed survey turn, OP140's five holds, timed messages, Terrain and the phone replay. |
| Lead | `bx_36wayzuq` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_xgtvf3rq` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_mcqs6dn2` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_8j7tbhm4` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_uhfky76a` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_g2fuek26` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_e2mr25j3` | Replay a sustained rough lunar crossing by touch at 375 × 553 through the second leg and touchdown, using the measured coordinates. |
| Lead | `bx_vevmpcfa` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_qb6956vs` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_yfd539y7` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_bgp48d2g` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_aeu8rm3f` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_8kar3y23` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_gk2nhs89` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_cam87zdq` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_gnwhvdqz` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_6u4ee62p` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_xgs9vdgn` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_qx434s6n` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_p2j2af4s` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_xfx3b2sv` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_cn2pdcjh` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_6ap5sfzk` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_e9snsft9` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_fh5du3m5` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_ctusbvjc` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_vswx4mkr` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_3845jur4` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_75kdz83x` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_yu68gcg8` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_em8j8q2f` | Test the real heading-hold refusal, Scan opportunity and persistent mission advice in a high survey hold. |
| Lead | `bx_85mxauez` | Clean production build, verify the asset inventory and confirm held subpercent thrust on three engines. |
| Lead | `bx_9nvvpmp2` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_dycb6r8s` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_kgw45h3t` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_ndnft7j5` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_uy4ypmgz` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_672ad5sj` | Combined · chrome · production flight and interface checks 2 of 4 |
| OP143 | `bx_ksycr8zg` | Opus 5.6 High Recheck both OP142 follow-ups and the new low-thrust and fuel gauges against an interrupted Enceladus turn, cockpit and landing actions. |
| Lead | `bx_3p66k3vw` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_setecsvu` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_hb5uj227` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_kepue2xj` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_egx5495p` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_kh57n5pt` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_6q5akpjd` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_nwaqwv5k` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_su623tuu` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_jrzfqnx5` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_6cej2eez` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_be766ekm` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_v8c6yuns` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_jbtu77bh` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_tjx2exn2` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_bs7cfvrd` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_nuse8q45` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_mc3tjave` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_n2cbs4md` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_rnvqfxug` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_pfj3wdhh` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_be3ywt4y` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_69pqy2sh` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_de5p7nru` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_czr3p728` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_d3ahanqr` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_rdja9nkx` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_3v34srun` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_g2yb24dd` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_uqxbzjtv` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_7y4c9pyg` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_pexn8uma` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_85nqtppj` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_nwctz8bx` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_jxurzjqe` | Combined · Observatory return and opening guidance |
| Lead | `bx_r28zwz8b` | Prove when the standing surface reminder hides other survey controls and compare controls across Rate holds. |
| Lead | `bx_7a3zupb2` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_zfmvkf4x` | Isolate the timed-out Chrome flight transfer test using the original four-minute allowance with one worker. |
| Lead | `bx_2vyjgeva` | Build the survey guidance candidate from a clean checkout and verify the release inventory. |
| Lead | `bx_6rc9c5wt` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_yey3cp4j` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_762d4trv` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_7y4a48ky` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_e2a4pz7b` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_62xhjxr2` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_38v5ge8w` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_t22yshzn` | Combined · chrome · production flight and interface checks 4 of 4 |
| OP144 | `bx_7sskhsdc` | Opus 5.6 High Verify the remaining OP143 Rate instructions for a clear orbit, drift, retargeting and critical feedback after a survey interruption. |
| Lead | `bx_s2yyh824` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_vns4zkf8` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_8yazb9ry` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_xa3bamwu` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_m9wbbdcb` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_x8vraf84` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_znn7frbx` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_z8kcb9cq` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_sne4wgaf` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_yhauxtg5` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_jdxm7cby` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_g7j9svh8` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_gjt25c2t` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_jrf259tb` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_hgsmh9qv` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_ebmku8ea` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_28hytvn8` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_ph8nvc2m` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_pnyhece7` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_k8yhabjr` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_pn4ffemg` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_bzg44tk2` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_b5g9catc` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_zr748c8r` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_ns635bb8` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_7vw79ths` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_rvm3tf2m` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_jfxm5dq7` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_xmj67rv6` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_9sccf2m8` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_snb6b6rm` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_x4s9j5ub` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_wdqcajwf` | Combined · Observatory return and opening guidance |
| Lead | `bx_9tkh6239` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_xmteyys2` | Reproduce and fix misleading thrust advice when Rate coasts after a first scan, including 320 × 480 and noncritical cue priority. |
| Lead | `bx_ghuj58ws` | Build the controller coast correction with the frozen dependencies. Record the full inventory and share it for integration checks. |
| Lead | `bx_yy9gncts` | Verify a Rate climb followed by Zero rates at 320 × 480 in chromium, including the powered and unpowered drift goal. |
| Lead | `bx_ffpx33uv` | Verify a Rate climb followed by Zero rates at 320 × 480 in webkit, including the powered and unpowered drift goal. |
| Lead | `bx_4p6mmmqg` | Repeat the Chrome pad and keyboard hover twice with the original timeout and one worker. |
| Lead | `bx_f7rkytek` | Confirm the exact below-4.5 km coasting reproduction on 0f345d0e before the change. |
| Lead | `bx_szdsuxhk` | Rebuild after the test correction for the coasting Rate replay. Verify the final browser and delivery checks on the same revision. |
| OP145 | `bx_3m8t657w` | Opus 5.6 High Recheck OP144's Rate coasting issue and ordinary survey actions with the landing deck closed. Check the real controller, warning precedence, tests and phone captures. Focus on consequential defects. |
| Lead | `bx_xjv2jxa6` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_tqaeqsfa` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_39d69g8s` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_cmecbn43` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_sqddz2mh` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_xtftgeny` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_zs864hr7` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_59r594ev` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_eq84vv6n` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_984q8guw` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_hjsydfdw` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_vw7wvtvj` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_my86pcn4` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_u7teg8hw` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_cf2ht8qc` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_4xbeet3q` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_8d3cnpxp` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_tre3j2us` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_gzem54y6` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_46df5eks` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_96dd8r8e` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_gbktthp2` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_s9zadt7m` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_ga86jb62` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_3q3c7acx` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_jh897cqq` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_dh3j2g5s` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_6ankjncs` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_aj7t36v8` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_8bbucmd9` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_jmatkfcm` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_qmj5cqqe` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_g562cwq4` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_detxdkjy` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_uxvbumnv` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_z8m34cs2` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_wa2xg58w` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_vnr94cth` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_5mk6uucu` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_sbb67u3u` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_jaf967q6` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_6mg4km64` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_269pjfqz` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_zdn4ceja` | Combined · Observatory return and opening guidance |
| Lead | `bx_yv6rpwec` | Combined · m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_sw83ndx4` | Combined · m5-navigation · Target navigation and camera feedback |
| Lead | `bx_aju6msqr` | Combined · m6-codex · Collection log, field notes and presentation |
| Lead | `bx_7awsmxvm` | Combined · m6-readout · Cockpit and flight instrument readouts |
| Lead | `bx_82t3j7fa` | Combined · m7-craft · Ship appearance in flight |
| Lead | `bx_np72297y` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_3thxqqeu` | Combined · m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_ty42j7g7` | Combined · m7-pilot · Pilot response and observations |
| Lead | `bx_8zq8gj22` | Combined · m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_j85qxsjc` | Combined · m8-craft · Phone opening and texture budget |
| Lead | `bx_r9uenp22` | Combined · m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_uxgj2z98` | Combined · m8-endurance · Repeated observations and renderer reuse |
| Lead | `bx_dad6v53z` | Combined · m8-telescope · Telescope operation and rendering |
| Lead | `bx_m4mtgvw9` | Combined · m8-worlds · World relief in motion |
| Lead | `bx_74abtxgm` | Combined · Three manual burns from Earth to the Moon and a full orbit in chromium |
| Lead | `bx_mwxqbcgu` | Combined · Three manual burns from Earth to the Moon and a full orbit in webkit |
| Lead | `bx_g4szz8zp` | Combined · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_esshtr69` | Combined · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_fbwv8ucz` | Combined · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_g3rs3x39` | Combined · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_br2973pb` | Combined · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| Lead | `bx_vjp8nne8` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_aed9nsfq` | Collect test results, verify coverage, links, file sizes and release documentation. |
| Lead | `bx_86bdbd5f` | Combined · Three manual burns from Earth to the Moon and a full orbit in webkit |
| OP146 | `bx_f9ga3u5r` | Opus 5.6 High · OP01, OP05, OP20. Recheck account starts, transfers, archive history and save ownership on the final build. |
| OP147 | `bx_gadc6knu` | Opus 5.6 High · OP41, OP74, OP80, OP88, OP98 and OP113. Recheck station departures, ascent fuel, approach controls and descent warnings, including their tests. |
| OP148 | `bx_4tqjrgbd` | Opus 5.6 High · OP44, OP65, OP73, OP121, OP122 and OP140. Recheck guidance, lesson and compact flight controls, HUD and measured coverage tests. |
| OP149 | `bx_4ea9r3qv` | Opus 5.6 High · OP31, OP107, OP140 and OP144. Recheck mission sequencing, second bearings, saved Enceladus and sky test expectations. |
| Lead | `bx_xer2533e` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_msjmpv3p` | Airborne landing reserve on Mars and Io. Reproduce OP147 and check recovery and urgent warnings. |
| G195 | `bx_2t7mu44x` | Astra High · Fly the OP147 Mars and Io examples with the cockpit on small touch screens before and after the correction. Preserve player-facing captures. |
| G196 | `bx_rppz6s38` | Astra High · Simulate the OP147 flight through the final approach. Test the effect of drag, pilot delay, trim, high drift and fast descents on false alarms. |
| G197 | `bx_99m3pgfp` | Astra High · Keep the second reading, retarget step and 1× cue legible alongside a coasting forecast. Exercise the actual strip. |
| G198 | `bx_rsuhn5q5` | Astra High · Capture the second reading on a small touch flight after an interrupted and a completed turn, including retarget where practical. |
| OP151 | `bx_3dfmncmm` | Opus 5.6 High · Recheck OP149 and combined survey guidance, coasting, retargeting, urgent and Rate alerts, filing, regressions and G197–198 evidence. |
| OP150 | `bx_6a8wc496` | · Opus 5.6 High · Recheck OP147 atmospheric fuel guidance, getting back to orbit, station and approach controls, regressions and G195–196 evidence. |
| Lead | `bx_axeqjcnf` | Combined · Production build and inventory after OP147 and OP149. |
| Lead | `bx_mhv3buzm` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_6sb33689` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_vte8q22q` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_4tv395k6` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_eyfjdcqh` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_meqvwsw7` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_rd5t778v` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_2h83uyhq` | OP151 · Replay an unassisted fall after the second reading and filing. Check safe and departing orbits, existing warp guards and tested mission controls. |
| G199 | `bx_75557pcj` | Astra High · Reproduce and fly through the Approach ceiling issue on bound climbs. Check reserves, command eligibility and actual landing. |
| G200 | `bx_6x49tfye` | Astra High · Test the 1× slowdown on a small touch flight after taking the second reading and filing, including the live descent warning and reload. |
| Lead | `bx_jgn5y9qd` | OP150 · Exercise the landing reserve, Approach ceiling and controller changes. |
| OP152 | `bx_r5w428uu` | Opus 5.6 High Recheck OP151 survey warp after the second reading, filing and reload, coasting and dry flights, commands and recovery. |
| OP153 | `bx_t8brdpnv` | Opus 5.6 High Recheck OP150 on rising trim, fuel reserve at Approach limits, braking and late taps on return. Review G199 and final tests. |
| Lead | `bx_wxpvvkyy` | Combined · Check active tutorial, abort and comparison against HUD budget in chromium |
| Lead | `bx_53g7xzcq` | Combined · chrome · production flight and interface checks 3 of 4 |
| Lead | `bx_cbudw4ja` | Combined · chrome · production flight and interface checks 4 of 4 |
| Lead | `bx_uxghvjeu` | Combined · chromium · production flight and interface checks 3 of 4 |
| Lead | `bx_82cm52am` | Combined · chrome · production flight and interface checks 2 of 4 |
| Lead | `bx_ha2swxj6` | Combined · chromium · production flight and interface checks 2 of 4 |
| Lead | `bx_gmbq9rrz` | Combined · chromium · production flight and interface checks 4 of 4 |
| Lead | `bx_a99xg7yp` | Combined · First survey from Venus all the way home in chromium |
| Lead | `bx_222xw94x` | Combined · Both independent Exploration flights and saves |
| Lead | `bx_gkgaxtxm` | Combined · First burn, elapsed time and Moon course |
| Lead | `bx_n52g7bhs` | Combined · webkit · production flight and interface checks 1 of 4 |
| Lead | `bx_74fajt6c` | Combined · webkit · production flight and interface checks 2 of 4 |
| Lead | `bx_qgc3qhja` | Combined · webkit · production flight and interface checks 3 of 4 |
| Lead | `bx_v9eeh2g5` | Combined · Chromium · Teaching and flying freely across screen sizes |
| Lead | `bx_tt5tb4re` | Combined · Buy an engine and trade it for the drive on reload at Venus in chromium |
| Lead | `bx_e7bbawpk` | Combined · WebKit · four timed lunar burns, orbital sampling and guest export |
| Lead | `bx_qg646qq9` | Combined · chrome · production flight and interface checks 1 of 4 |
| Lead | `bx_vn3mm7ne` | Combined · chromium · production flight and interface checks 1 of 4 |
| Lead | `bx_tv7uzqau` | Combined · webkit · production flight and interface checks 4 of 4 |
| Lead | `bx_zvzywpvn` | Combined · Measure offered lesson, cockpit, first ignition and feedback in chromium including the unfinished tutorial |
| Lead | `bx_ywu6sqaa` | Combined · Full lunar and transfer sweeps, style, static checks and local HTTP |
| Lead | `bx_m6mwk6nm` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_78gwe6jz` | Combined · Chromium · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_423w83he` | Combined · Flight controls, survey coverage and sound capacity |
| Lead | `bx_sdh6msb3` | Combined · WebKit · First lift, departure intervals and Shepherd mission |
| Lead | `bx_x256gqdq` | Combined · Three manual burns from Earth to the Moon and a full orbit in chromium |
| Lead | `bx_47t7n8gp` | Combined · Chromium · Inbound Mars flight reload, capture and tow |
| Lead | `bx_24wpcv2k` | Combined · Measure offered lesson, cockpit, first ignition and feedback in webkit including the unfinished tutorial |
| Lead | `bx_2t94attv` | Check rising Level trim and the fuel actions on a short phone in the combined checkout. |
| Lead | `bx_394yc8vh` | Combined · First survey from Venus all the way home in webkit |
| Lead | `bx_qb55qwsw` | Combined · WebKit · Stock Moon survey, paid jumps, Meridian service |
| Lead | `bx_w2ntc3wj` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_j4fg75qb` | Combined · Chromium · First lift, departure intervals and Shepherd mission |
| Lead | `bx_sex456n7` | Combined · Read and fly a restored solar coast in chromium |
| Lead | `bx_jsgswur8` | Combined · Observatory return and opening guidance |
| Lead | `bx_sfp44j6v` | Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_tw6zawz6` | Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_y95ytv8h` | Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_f6hqxcps` | Combined · Earth Return full flight, landing, takeoff and recovery on phone with Mesa |
| Lead | `bx_765yvrjp` | Combined · WebKit · Inbound Mars flight reload, capture and tow |
| Lead | `bx_gzv8dbkd` | Combined · Buy an engine and trade it for the drive on reload at Venus in webkit |
| Lead | `bx_wxhgrr4s` | Combined · Original Earth Return deorbit check with the first burn setting |
| Lead | `bx_3h9p7tjn` | Combined · m5-flight · Binary system flight, autosave and the journey home |
| Lead | `bx_7aeascft` | Combined · WebKit · Teaching and flying freely across screen sizes |
| Lead | `bx_zht45rnz` | Combined · Cold start, controls and device reporting in five desktop browsers |
| Lead | `bx_w43vsg55` | Combined · Renderer pixels, idle and recovery, loopback HTTPS and Observatory revisit |
| Lead | `bx_k26s7z4t` | Combined · Disposable PostgreSQL 16 and local archive verification, notices and shipped assets |
| Lead | `bx_7ukntv9d` | Combined · m5-navigation · Target navigation and camera feedback |
| Lead | `bx_2uj893rc` | Combined · m6-codex · Collection log, field notes and presentation |
| Lead | `bx_tud23ne6` | Combined · m6-readout · Cockpit and flight instrument readouts |
| Lead | `bx_33czwhs3` | Combined · m7-craft · Ship appearance in flight |
| Lead | `bx_5wkstk7h` | Combined · m7-deck · Deck layout and optical controls |
| Lead | `bx_w564nfzz` | Combined · m7-owner · Optical failure, cancellation, retarget and pause |
| Lead | `bx_pxancaey` | Combined · m7-pilot · Pilot response and observations |
| Lead | `bx_9nsa3xe8` | Combined · m8-contrast · Cockpit legibility in light and shade |
| Lead | `bx_53cbxs9f` | Combined · m8-craft · Phone opening and texture budget |
| Lead | `bx_w99j2ce5` | Combined · Check active tutorial, abort and comparison against HUD budget in webkit |
| Lead | `bx_y4xq5nw4` | Combined · m8-device · Device self-test workflow in isolated local storage |
| Lead | `bx_wbac8u5p` | Combined · m8-endurance · Repeated observations and renderer reuse |
| Lead | `bx_sd7v46v4` | Combined · m8-telescope · Telescope operation and rendering |
| Lead | `bx_wnxfsquz` | Combined · Chromium · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_9zkm6kvt` | Combined · m8-worlds · World relief in motion |
| Lead | `bx_hhjma62k` | Combined · Three manual burns from Earth to the Moon and a full orbit in webkit |
| Lead | `bx_8g58r2ns` | Combined · Earth Return full flight, landing, takeoff and recovery on desktop with Mesa |
| Lead | `bx_v7pc2c3j` | Combined · WebKit · Survey before and after a verified Moon departure save on the revised capture and warning build |
| Lead | `bx_fu39xt3s` | Combined · Read and fly a restored solar coast in webkit |
| Lead | `bx_mf4jscu2` | Repeat with the corrected landing test · Combined · chromium · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_cmmeppqr` | Repeat with the corrected landing test · Combined · firefox · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_43frfvue` | Repeat with the corrected landing test · Combined · webkit · interrupted input, sound, landing, station and mission controls |
| Lead | `bx_wzshew2w` | Clean production build for the final combined checks at `c2f0ad66` with a verified 109-file inventory. |
| Lead | `bx_e6kk33ad` | Combined · Read and fly a restored solar coast in webkit |
| OP154 | `bx_e97ggqwg` | Opus 5.6 High Check full and partial thrust in the updated paused Moon test, the takeover fixture and the four Mercury touch flights against OP153. |
| Lead | `bx_tbn63sn8` | Two more cold launches per browser with fresh profiles on the verified build after slow Linux WebKit and Firefox results. |
| Lead | `bx_yh7czrnk` | Two more cold launches per browser with fresh profiles on the verified build after slow Linux WebKit and Firefox results. |
| Lead | `bx_jqby5h3h` | Repeat all 78 landing panel tests in each of three browsers with the exact Cut cue present and the safe climb clear. |
| Lead | `bx_v52kdb92` | Compare cold starts before and after the gameplay fixes on one host. Alternate the two builds over three pairs. |
| OP155 | `bx_mb6d4xa3` | Opus 5.6 High Recheck the exact on-screen instruction and elapsed time notes from OP154, and assess startup timing evidence for the integrated builds. |
| Lead | `bx_v73v2ba3` | Pair 4 on a fresh sandbox. Compare launch times across five browsers, running the previous build first. |
| Lead | `bx_m7bt96dz` | Pair 5 on a fresh sandbox. Compare launch times across five browsers, running the repair build first. |
| Lead | `bx_hbs5gusn` | Pair 6 on a fresh sandbox. Compare launch times across five browsers, running the previous build first. |
| Lead | `bx_6x5sq56a` | Pair 7 on a fresh sandbox. Compare launch times across five browsers, running the repair build first. |
| OP27 | `bx_8zzxyet8` | Opus 5.6 High Final independent review of the whole gameplay repair since 28e6e9c2. Judge the combined player journeys, the fixes and rechecks, actual evidence, release claims and remaining risks. |
