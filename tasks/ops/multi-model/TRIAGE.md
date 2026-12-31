# Triage

The lead checks each finding against its evidence and the source before it
goes to a builder. IDs are the card and the finding number in its report.

| Finding | Decision | Reason |
| --- | --- | --- |
| M06.1 High contrast hides HUD icons, switch states and burn sliders | Fix | Seen in the captures. No stylesheet handles forced colours in flight. |
| M06.2 Text-only zoom ignored outside the homepage and privacy page | Fix in part | Scale the briefing, account and transfer pages. Rescaling the flight display is a design decision for the owner. |
| M06.3 Orbit loses its title and primary button after the lesson is skipped | Fix | Seen at 390 × 844. The rule matches the leftover Replay button. |
| M06.4 Time warp and entry readings lack a backplate | Reject | Both are legible in the supplied captures. The keyline is deliberate. |
| M06.5 Maps is announced as "Open map" | Fix | The visible label is missing from the accessible name. |
| M03.1 Phone objectives name Autopilot and Maps, which have no visible label there | Fix first | Seen at 360 × 640. Autopilot's own button is hidden below 1200 px and sits inside the planet icon. Affects every new pilot on a phone. |
| M03.2 Orbit, Landing, Missions, Upgrades and the landing deck hide their main action below the fold with no cue | Fix | Seen in the Landing tab at 844 × 390. Autopilot, station and target panels already show "More ↓". Reuse that. |
| M03.3 Disengage spills out of its button on 360 px phones | Fix | Seen in the capture. Two width rules conflict at 370 px and below. |
| M03.4 A quick tap on Walk forward or Thrust does nothing | Fix | The handlers release before a step runs. Say to hold, or give a short step. Never leave thrust latched. |
| M01.1 Switching flights drops unsaved rewards and the confirmation does not say so | Fix first | Confirmed in source. The dialog ignores the save state that the Flights menu already reports. Lost progress. |
| M01.2 Reloading under Autopilot turns it off with only "Flight recovered" | Fix | Confirmed in source. The warning shows only before the reload. Keep it off on load and say so afterwards. |
| M01.3 An imported old flight is dated now and becomes Continue playing | Fix | Confirmed in source. AGENTS.md asks for the real save date when known. |
| M01.4 An older tab writes back its whole settings copy | Fix | Confirmed in source. Merge the changed fields into the stored copy. |
| M10.1 The Execute burn key can never execute a burn | Fix | Confirmed in source. The action needs Orbit open, and input is suppressed while any dialog is open. |
| M10.2 The engine upgrade warns about the wrong Moon route | Fix | Confirmed in source. The manual Orbit course needs the stock engine. Autopilot does not. |
| M10.3 "Sol flight" and "stock Sol engine" remain in the Moon course | Fix | Five strings in lunarPlan.ts and orbit.ts. The start is called Exploration · Earth. |
| M10.4 "Recenter camera" | Fix | Use Recentre in visible and spoken labels. Leave identifiers alone. |
| M10.5 "Practice landing" | Reject | A noun phrase. Practice is the Canadian noun. |
| M10 suspicions: Import & restore and Landing controls named inconsistently, "maneuver" in a refusal | Fix with M10.3 | Check each on screen or in a test first. |
| M05.1 Steering with the mouse blocks the Cut key and drops keyboard thrust | Fix first | Confirmed in source. Input drops every flight key once focus leaves the view. The pilot cannot stop the engine by key. |
| M05.2 A second finger cannot pause or change view while thrusting | Fix first | These buttons only listen for a click, which a second touch does not send. Cut and Flights already handle it. |
| M05.3 Cut mapped to Escape closes the tray and leaves the burn armed | Fix first | Confirmed in source. The tray takes Escape before the pilot's binding. |
| M05.4 Execute burn shortcut | Same as M10.1 | Found independently by two models. |
| M05.5 A tipped lander is told a target speed while it cannot brake | Fix | Two crashes while following the cue. The risk check should allow for the turn back upright. |
| M05.6 Landing controls hide the reason for a refused warp or station | Fix | Confirmed in source. The flight log is hidden while the deck is open. |
| M05.7 Steering buttons look live after touchdown | Fix | Disable them and keep the liftoff protection. |
| M07.1 Ground truth on Titan strands every ship without a warning | Fix first | Confirmed in source. The return check ignores drag. |
| M07.2 Ground truth offered unwarned where landing and launch need more than one tank | Fix | Same check. It prices a launch from a full tank and leaves out the landing. |
| M07.3 Small moons point to To orbit, which refuses | Fix | The advice needs the same limit as the control. |
| M07.4 The Great Unknown runs out of Survey targets with the objective unchanged | Fix | Confirmed in source. The list always samples the same 32 stars. |
| M07 suspicions and preferences | Hold | Not shown to be reachable, or a design choice. Report to the owner. |
| M04.1 Time warp flies into airless ground without slowing | Fix first | Confirmed in source. Air, spheres of influence and burns slow the ship. Bare ground does not. The message also covers the impact warning. |
| M04.2 A burn for the whole budget is accepted, then dropped before ignition | Fix | Confirmed in source. Turning uses the same tank. Autopilot already keeps 25 m/s for it. |
| M04.3 Autopilot's height ignores the ground and the landed state | Fix | Confirmed in source. It measures from the mean radius. |
| M04 suspicion: impact warning on a bound orbit that leaves the sphere of influence | Check with M04.1 | Same code path. |
| M09.1 A transfer retry warns about one cloud version and removes two | Fix first | Confirmed in source. The retry text is always singular. |
| M09.2 A late upload undoes a confirmed restore | Fix first | Confirmed in source. The restore clears the upload markers while the request is still live. Both flights stay recoverable. |
| M09.3 Sign out fails after the session expires | Fix | Confirmed in source. It rejects an absent user before clearing the selection. |
| M09.4 An expired restore still says Cloud up to date | Fix | Confirmed in source. The error skips the session handling ordinary sync uses. |
| M09.5 Retry sync leaves an out-of-date message | Fix | Confirmed in source. The status is copied once and never refreshed. |
| M12.1 A burn far in the future is accepted, blocks the earlier burn without a reason and prints "pointLimit" | Fix | Confirmed in source. The draft is checked with no end time. Added to R04, which owns this check. |
| M12.2 After a practice landing crash, Try again describes a different restart | Fix | Confirmed in source. The note only knows the mode. |
| M02.1 A ship orbiting the Moon is told only to track Earth's range | Fix | Confirmed in source. The outbound trip names Autopilot and the return does not. Added to R03, which owns guide.ts. |
| M02.2 The tutorial hides a forecast that ends at the surface and says "Forecast ready" | Fix first | Confirmed in source. The teaching layout hides the forecast line, and a surface contact counts as ready. Added to R04. |
| M08.1 Practice landing on Ariel starts inside the distant view of the moon, hiding the ship | Fix | Seen in the captures on Low and Medium. The coarse sphere stays up until the ground loads, above the camera. |
| M08.2 The Great Unknown runs out of Survey targets | Same as M07.4 | Found independently by two models. |
| M11.1 Earth Return can never be prepared on a slow connection, and retries start over | Fix | Confirmed in source. A 20 second limit covers the whole download, even while data arrives. |
| M11.2 The loading screen says "You can wait", then gives up | Fix | Confirmed in source. The same kind of limit on each Earth map. |
| R03 gap: on small moons the flight view shows the impact warning in place of the Survey course step | Fix after R02 lands | Needs src/ui/index.ts, which R02 owns. Goes with M03.4 in R10. |

## R05 review (V05, Opus)

Approved at `13118140`. All six findings are fixed. Three minor problems:

| Finding | Decision |
| --- | --- |
| An old upload marker can publish over a flight imported on another device | Back to the builder. It is new with the repair, and it is the kind of loss the repair was meant to end. |
| Only the latest upload attempt is remembered | Only if the first correction covers it cheaply. It is older than the repair and needs two unresolved uploads. |
| Sync status is announced twice | Back to the builder. It is new with the repair. |

## R02 follow-up

- In Orbit, the Execute key also works from the burn list, tabs, buttons and
  sliders. Enter, Space and keys the focused control uses itself stay with
  that control, so a double press cannot arm a burn.
- M03.4 moved from R10 to the R02 builder, because it sits in the same input
  files. Astra reviews both together. The R03 gap goes with R03's corrections
  or the integration, so R10 is no longer needed.

Opus finished the last change at `a450fae7`: under a landing assist or an
Autopilot descent, Thrust takes over after a 100 ms hold, so a tap no longer
drops the ship. Its pass before had broken three older tests that lift Thrust
sooner than the new pulse. The tests were corrected and pass 40 of 40. A tap
on the Space key or the pad still ends an assist, as it always did. V02 (Astra)
now reviews all three passes and is asked about that.

### R02 review (V02, Astra, a450fae7)

Changes needed, five must-fix. The first is new with the repair.

| Finding | Decision |
| --- | --- |
| 1. The tray's Cut leaves a held Space key or trigger at full thrust | Fix. Every Cut takes one path through the input layer. |
| 2. Pad Cut is ignored while a button or slider has focus | Fix. |
| 3. A tap on Space or the trigger still ends an assisted landing | Fix. Same 100 ms rule as the button. |
| 4. The landing panel's Cut ignores a second finger | Fix. |
| 5. Typing N for New burn can arm the plan when Execute is on N | Fix. |
| A tap in Manual wipes a set hover throttle | Fix with 3. |
| 6 to 9 and the narrow takeover wait | Fix if small. |
| The longer manual-coast limit | Keep. Astra found it reasonable. |

Opus answered all of these at `95c6e484`. One Cut now stops every source of
thrust, and Space, the trigger and the button share one rule for taking over.
The landing panel's Cut no longer releases held steering. V02 decides on the
merge. It conflicts with R01, R04 and R06 in `actions.ts`, `play.ts`,
`landing.ts`, `orbit.ts` and `index.ts`.

### Recheck of 95c6e484

Changes needed, one blocker. All nine earlier findings are fixed.

| Finding | Decision |
| --- | --- |
| 10. "Cut first" costs a switch pilot the ship near the ground | Fix. Name who flies and Zero rates, never Cut. |
| 13. A hold is thrown away when the computer lets go by itself | Fix, small. |
| 11. A key held through touchdown fires on relaunch | Fix, small. |
| 12. Letters typed in the burn list can still arm a burn | Fix, small. |
| The panel's Cut acts on release, the tray's on contact | Fix. Both on contact. |
| A set throttle survives pause and resume | Keep. |

## R09 review (V09, Neon)

Neon reached its usage limit at 19:41 on 30 December, before a verdict. Its
70 related browser tests passed in both engines. Its fault probes timed out
on opening the first page in every case, including plain 404s, which points
to its proxy, not the game. They count as no result. Scripts are in R09/V09.
The review started again on Neon at 22:35. The proxy fault was one line:
Node marks every fully read request as destroyed, and the proxy then never
answered. The lead confirmed that and supplied a corrected copy.

**Verdict: changes needed at `30787fca`, one must-fix.** Both original
findings are fixed from 200 to 1500 kbit/s, and 40 of 40 stalled downloads
recovered.

| Finding | Decision |
| --- | --- |
| 1. A 404, 500 or 503 on the landing library locks Earth Return | Fix. `download()` never checks the status. The lead confirmed it. |
| 2. No test for that, or for a stalled forecast download | Fix with 1. |
| Damaged bytes with status 200 can be reused from the browser's cache | Leave. Older behaviour, rare. |

Opus fixed both at `a1f425f0`. **Merged**, pending Neon's look at the change.
A server error on another part of the return view still locks it until a fresh
orbit, as it always did. The first pass had added "Check your connection" to
that message, which is wrong for a server error, so the lead restored the
original words.

Neon approved the correction and the lead's wording edits from R07
(`20667f6b`, `2ece7fec`). **R09 and R07 are closed.**

## R06 last round (Astra, 21fd89f1)

Findings 1, 2, 4 and 5 are answered. V06 (Opus) rechecks them, mainly the new
wait inside the exit confirmation, and a test that once saw four uploads
instead of three.

V06 approved `21fd89f1`. **Merged.** The fourth upload was a real, slightly
newer save after a reload, not a duplicate. Two small items stay with the lead:
autosave stays off when a pilot starts over in the same slot after a save that
took over five seconds, and the lost-receipt test expects exactly three uploads
where four is also correct.

The lost-receipt test now accepts a fourth, newer upload with its own parent
(16 of 16 under load). The simulated hand climbs of R03 had the default 5 s
limit and failed on a busy machine, so they have 30 s. `surfaceSurvey.test.ts`
takes about four minutes alone and runs as fast as on `891ea1cc`. Give it its
own shard in the final run.

## R03 review (V03, Astra)

Changes needed at `6950336a`. M07.1, M07.3 and M07.4 are fixed, M07.2 and
M02.1 partly. I checked the three must-fix findings in the source.

| Finding | Decision |
| --- | --- |
| 1. Earth return names a transfer Autopilot refuses | Fix. `guide.ts` checks capture only, `departureCourse.ts` also refuses eccentricity over 0.9 or an apoapsis over 0.9 of the SOI. |
| 2. The board charges for a landing already made | Fix. `routeWith` adds the descent whatever the ship's state. |
| 3. The jump route can end at the wrong planet | Fix. `insertion` always picks Earth or the system's start world, and the route never compares it with the mission body. |
| 4. Low-fuel Sandbox pads offer impossible missions | Fix with 2. It is the same estimate. |
| 5. Titan's throttle advice flips halfway up | Fix. It costs 1,900 kg. |
| 6. To orbit is advised while climbing too fast | Fix. |
| 7. The HUD drops the Survey course step | Fix. This is the known R03 gap. R02 has finished its own edits to `src/ui/index.ts`. |

## R03 recheck (V03, Astra, edc7f5bd)

Changes needed. Six of the seven original reproductions are fixed and the
jump route partly. The lead checked A to D, F and G in the source. They share
one cause: a rough fuel estimate ends in a flat "Abandon mission". The rule
from here is that only a bound no pilot can beat may say a mission cannot be
finished. Anything closer gets a caution and keeps its instructions.

| Finding | Decision |
| --- | --- |
| A. After sampling and refuelling, 12 of 12 new jump routes say Abandon | Fix. The landing warning still shows once both samples are aboard. |
| B. A hover or an affordable engine turns a good order into Abandon | Fix. A fresh minute of hovering is charged at every reading. |
| C. Four of five service routes send the pilot to old saves | Fix. The offer and the pads aim at different cut speeds. |
| D. `tests/mission-routes/returns.test.ts` throws on a null orbit | Fix. |
| E. The return transfer can exceed a full tank on some dates | Fix with a line about the transfer window. |
| F. The HUD names Refuel and To orbit before either works | Fix. |
| G. 70 of 82 newly hidden Sandbox orders can be finished | Fix. Sandbox shows them with a caution. Exploration may keep hiding offers its own ship is unlikely to finish, but never tells an accepted order to abandon on an estimate. |

Opus corrected A to G at `e05cb7c4`. Every order Astra finished in Sandbox is
offered again with a caution. Exploration still hides 367 of the 368 as new
offers, 15 of which a scripted pilot finished. "Landing controls → Auto → To
orbit" wraps on narrow phones after "Impact risk", so that strip keeps
"Landing →". V03 rechecks, with two questions from the lead: whether the
remembered climb estimate can go stale between seeds, and whether 21 more
Sandbox worlds can be finished at all.

### Recheck of e05cb7c4

Changes needed, two must-fix. A to G are fixed on their cases, and all 21
extra Sandbox worlds can be finished, though only with precise steering.

| Finding | Decision |
| --- | --- |
| J. The printed cut speed leaves 4 of 21 ships below Service | Fix. Allow for the fuel burnt on the way up. |
| K. "Burn sideways" flies a full ship into the ground | Fix. Give a rule based on the Up reading and prove it with a slow, simple pilot. |
| H. A Sandbox refuel while braking beats the bound | Fix, small. |
| I. The Stormwatch tug reaches moons called out of range | Fix, small. |
| L. The remembered climb can cross seeds, staged only | Fix, small. |
| M. To orbit calls a clear low orbit unsafe | Fix, small. |

New Sandbox offers are limited to orders To orbit or that simple pilot can
finish. Existing orders keep their caution and instructions.

Opus fixed all seven at `2ff00c17`. The printed cut speed allows for the fuel
burnt. The hand climb has its own steps, and a pilot that reads Up once a
second and reacts a second late finished all 133 climbs with them. From orbit,
Sandbox offers 68 of the 82 and none of the 21, because the rest need a second
tank while braking. Accepted orders keep their steps. V03 decides on the merge.

Astra approved `2ff00c17`. **Merged.** One minor finding was left. The brief
sent samples from Io and Europa up with the Stormwatch tug, which cannot help
them. The lead fixed that: the lift is offered only where it brings the moon
within a tank. Io is cheap from the station's own orbit. Europa stays out of
range (ideal 7,226 m/s from the station, 5,925 from the lift orbit, 6,729 in a
full tank). A model other than Opus still has to check this change.

## R01 recheck (Astra, 727985f1)

Changes needed again, all in the "More ↓" cue and the forced-colour chart.
The tutorial result, landing header, Maps directions, resize and media query
faults are fixed. Neon wrote the corrections but reached its usage limit, so
Opus makes this last one. Astra stays the reviewer.

| Finding | Decision |
| --- | --- |
| The landing cue is clipped, or takes space from the mode buttons | Fix. The cue must never change the layout. |
| The Orbit cue causes a resize loop error in WebKit | Fix, same cause. |
| The landing cue creates its own overflow | Fix, same cause. |
| Chart ink in light forced colours, and after a theme switch | Fix. |
| Journal confirmation shows raw Autopilot directions once R07 lands | At integration. |

Opus answered all four at `a7f9c0f7`. More is now a floating tag that takes no
space, and the chart follows a forced theme. V01 (Astra) decides on the merge.
Three long onboarding flights ran past their limits in the builder's sandbox.
The lead times them on this build and on `891ea1cc`, each alone.
Alone in Chromium, none is slower: campaign 7.9 against 8.2 minutes,
Stormwatch 6.5 against 7.7, and the four tutorial sizes pass on both builds
well inside their limits. The overruns came from a busy sandbox.

V01 found one must-fix early: a tap on More passes through to the control under
it, and in Rate that set a climb of 9.5 m/s. The lead confirmed it. Opus makes
the tag catch the press and scroll its panel.
It also found that the sound button sits under the view button in short, wide
windows (1280×480). Opus fixes that in the same round.
V01's full recheck ended with 366 passes, three expected skips and that single
blocker. It rechecks the tag once Opus is done.

## R04 review (V04, Astra)

Changes needed at `99605e22`. M04.3, M05.6, M12.1 and M02.2 are fixed, M04.1,
M04.2 and M05.5 partly. All ten findings are accepted. The lead read the
guard before the review and missed the first one.

| Finding | Decision |
| --- | --- |
| 1. Warp still crashes a ship falling from a hover | Fix. The next sample ignores gravity, so a slow ship skips the ground. |
| 2. An unexecuted burn hides the slowdown | Fix. Only an armed burn may end the search. |
| 3. The original tipped lander still gets the wrong words | Fix. The estimate assumes the ship is already turning back. |
| 4. Very small tanks still arm burns that never light | Fix. Refuse them. |
| 5. The warning vanishes while climbing into a ridge | Fix. The repair caused this. |
| 6. One confirmation covers a later, different fall | Fix. |
| 7. A warp refusal hides the braking warning | Fix. The repair caused this. |
| 8. Deleting a burn from a tight plan is refused | Fix. A deletion that lowers the cost is always allowed. |
| 9. The confirmation and the 100x cap can be invisible | Fix. |
| 10. Cost near the ground at high warp | Reduce. 1.9 MB per check breaks the rule on object churn. |

Opus corrected all ten at `a7ab3823`. The ground search now steps by the most
the ship could fall and the ground could rise, so it no longer trusts the
present speed. V04 rechecks. Known limit: stopping dead from a grazing orbit
can still crash after the slowdown, 20 of 47 flown. Burning away from the
ground saved all 279. The merge conflicts with R03 in `src/ui/index.ts` only.

### Recheck of a7ab3823

Changes needed. All ten findings are fixed. Search and terrain bounds held in
4,158 falls and 700,900 terrain pairs, but the predicted path itself goes stale.

| Finding | Decision |
| --- | --- |
| A. Low coasts over small moons reach the ground at 100× | Fix. The path is reused for up to half an hour while the planet's pull moves the ship off it. |
| B. The same stale path stops a safe coast | Fix with A. |
| C. The 5 m/s reserve can block the second of two burns on an empty tank | Leave. It needs a plan that spends the whole tank. |
| D. A false turning warning past 180° for a third of a second | Fix if small. |
| E. Two browser tests enter a burn above the new allowance | Fix the tests. The new limit is intended. |
| Grazing passes: say which way to thrust | Fix if the words fit the alert. |

Opus answered A, B, D, E and the grazing advice at `3d688274`. Every check now
starts from the real ship and allows for the pull of the other bodies. All 201
contacts among 589 low orbits had a slowdown at least 67 s ahead, with 2 false
stops. High warp was not repeated after the last change, so V04 does that. The
planner component suite still crashes WebKit in about one run of five, as it
did before the repair.

### Recheck of 3d688274

Changes needed, one must-fix. No contact was missed at any rate, and all the
earlier cases are fixed.

| Finding | Decision |
| --- | --- |
| F. In close-in systems a clear orbit is told to thrust, 15 of 84 flights, and doing so can crash it | Fix. The worst-case drift only decides when to look closely. Warn on the path the ship will really take. |
| The drift bound fails beside a neighbouring moon | Fix with F. |
| A Mars save beside Phobos can warp into it | Older and staged. Fix only if small. |
| One confirmation can cover a second ridge | Keep. The standing alert stayed on in all 13 cases. |

## R07 review (V07, Opus)

Changes needed at `69955206`: two sentences, plus three minor wording points.
All five are accepted. Neon had no usage left, so the lead merged R07 and made
the changes in the reviewer's words. The retry note leaves out "25 m above",
which is not confirmed for shared landing links. Opus wrote and reviewed these
lines, so another model checks them with the combined build.

## R08 review (V08, Opus)

Approved at `1fe2788a` and merged. One minor point: no test covers the wait
between starting a terrain view and its first complete cut. The builder adds
that case, since a one-word edit there would bring M08.1 back unnoticed.

## R06 review (V06, Opus)

Changes needed at `07acde60`. All three original findings are fixed.

| Finding | Decision |
| --- | --- |
| "Disengage Autopilot" near the ground drops the ship | Fix. The repair caused this. |
| "Wait for touchdown" from a hover never ends | Fix. |
| Account & saves ends a flight without naming the rewards at risk | Fix. It is M01.1 by another door. |
| The Autopilot reminder outlives its use | Fix. |
| A "this flight only" setting reverts by itself | Fix. The repair caused this. |
| Same-tab links lose rewards | Leave. Not new, and the flight view warns beforehand. |

Astra corrected all five at `cfa1a622` and flew the new advice to a saved
flight from 500 m and from 25 m over the Moon in both engines. The lead read
the change and found nothing wrong. V06 approved it, and it is **merged**.
All five earlier findings are fixed. Its five new minor findings go back to
Astra on the merged code, where Sign out can be tried with R05's `clerk.ts`:

| Finding | Decision |
| --- | --- |
| 1. A failed edit later overwrites a newer choice from another tab | Fix. New with the repair. |
| 2. One touch of steering clears the Autopilot reminder | Fix. |
| 3. On phones the advice names a button that is not on screen | Fix at integration with `adaptAutopilotPath` from the R01 branch. |
| 4. Autopilot's coast to braking gets manual landing advice | Fix. |
| 5. A save that never finishes blocks signing out | Fix. After the wait, warn and let the pilot choose. |

The full browser runs on `727985f1` confirm the recheck. The 22 e2e specs
passed in Chromium (135) and all but one in WebKit (130 passed, 4 skipped).
The port panel passed (38). Five onboarding cases failed: four on the squeezed
mode buttons in both engines, one on the resize loop in WebKit.

## R05 recheck (V05, Opus, 9680c694)

Approved, no lost flights and no must-fix findings. One more small round:

| Finding | Decision |
| --- | --- |
| R1. A second restore forgets the unresolved upload | Fix if keeping the marker while the parent is unchanged is enough. |
| R2. One unreadable cloud file stops sync for every flight | Fix. New with the repair. |
| R3. A refused marker is checked again on every pass | Fix. New, up to half the request limit. |
| R4. A retry that fails again is not announced | Fix. New. |
| R5. The main late-restore test sometimes fails | Fix. It would make CI unreliable. |

Astra fixed all five at `6d355750`. Two limits stay: a third unresolved
upload displaces the oldest marker, and one unreadable cloud file still delays
retries. V05 does a narrow recheck before the merge.

V05 approved `6d355750`. No path lost a flight in 188 mixtures of head, queue
and reply compared with the previous build, 170 identical and 18 changed as
intended. **Merged.**

## Integration notes

- `leavingAction` in src/ui/index.ts (R03) says "Landing → To orbit". Use
  "Landing controls →" as in R07 if it still fits on one line.
- The journal confirmation needs `adaptAutopilotPath` for R07's engine warning.

### R01 press repair (`14536837`, Opus)

The "More ↓" tag now catches presses and scrolls its panel. The landing deck
has a constant 11 px foot on small screens, and the speaker is clear of the
view button at 1280×480 and 1320×510 (`891ea1cc` has that fault too). I read
the source changes and found nothing to correct. Astra (V01) rechecks the
delta on `bx_ggjsgjrq`.

Astra (V01) approved `14536837`: 257 passed, three skips, and 18 of 20 changed
cases fail on the old build. Left as they are: a Chromium touch 4 px inside the
+ corner at 320×480 goes to the tag, a pinch that starts on the tag scrolls,
and the tag can cover the far right of Execute partway through a scroll.

R01 is merged in `7c335393`. My integration on top: the Flights menu, account
and Earth Return dialogs and upgrade reviews now name the Autopilot button that
the toolbar shows, and follow a resize (`followAutopilotPath` in
`src/ui/readings.ts`). A model other than Opus still has to check this and the
Stormwatch change `94576f83`. Both specs plus `flight-menus` pass in Chromium
and WebKit (30 each). Neon (V10) reviews on `bx_xsz65xs9`.

### R04 ground warning repair (`86a91c15`, Opus)

The guard now follows the real path instead of a worst case. Builder's screens:
no false stop on 93 arrivals, none missed of 632 contacts, two false stops in
2,883 flights where the gear cleared by 0.1 m and 18 m. It also fixes a
confirmation that a slowdown could hide. Phobos stays as it is. I read the
source changes and asked Astra (V04) to look at the switch off rails, the
ephemeris sampling, repeatability and cost, on `bx_xn3a5ev2`.

## Review of the lead's changes (V10, Neon, 35812ebc)

The menu and dialog directions are approved: checked live in Chromium with
resizes, 692 unit tests, 41 browser tests in each engine. One defect in the
Stormwatch advice, confirmed with `leastTransfer`:

| Finding | Decision |
| --- | --- |
| The guide sends samples for Mercury, Venus and Pluto to the Stormwatch tug, which can't bring them within reach. For the first two it repeats that from high orbit. | Fixed. Mercury and Venus are out of range. Pluto needs engine 3 and a good window. Nobody in high orbit is sent back. |

Neon approved the fix (`8ac111f7`): every Sol world, engines 0–3, both modes and
heights from the station to high orbit, 541 unit tests passed. V10 is closed.

### R02 last corrections (`33c6d465`, Opus)

The Thrust label names what stays on, and Zero rates where that stops the
ship. Holds outlast a computer that lets go by itself, contact retires them,
the burn list keeps its letters and the panel's Cut acts on contact. My
question for the recheck: contact now cuts a held thrust, which could hurt a
pilot who climbs away while the pads bounce. Astra (V02) on `bx_6fee5n4p`.

Astra (V04) approved `86a91c15`: none of 84 clear arrivals warned, all nine
contacts and all 452 crossings around the Sun did, 3,535 unit tests and 208
browser tests passed. Merged, with the wrong time in one test comment
corrected. Left as they are: two grazes that cleared a ridge by 6 and 10 m
warned one orbit before the real impact, and the 5 m/s reserve can still
refuse a second burn on a nearly empty tank.

Astra (V02): the four earlier findings are fixed, 1,057 passed, four skips.
One new blocker and one small point, both fixed by the lead on the merged
build (`Let held thrust climb away from a bounce`):

| Finding | Decision |
| --- | --- |
| 14. On Deimos a fast touch bounces for a minute without landing. Contact had already cancelled a held thrust, so the climb never came and the ship was lost. | Fixed. Only a firm landing or Launch retires a hold. `tests/heldClimb.test.ts` loses the ship with the old rule. |
| 15. "Use Zero rates" stays for up to 2.5 s after the pilot puts that button away | Fixed. |
| The 5 km crossing test can read a stale height | Fixed, it waits for a fresh reading. |

## First full run on all nine repairs (`79fd5e8a`)

| Failure | Cause |
| --- | --- |
| `flight-warnings:87`, all browsers | Old wording. Below the terrain bound R06 says "Land to save rewards" on purpose. Test updated. |
| `landingReserve`, Venus | The 5 s default limit on a busy machine. Now 30 s, as in `handClimb`. |
| `manual-coast:298`, all browsers | The More tag covers the last 4 px at the corner of Fill draft at 320×480 until the pilot scrolls on, as accepted for R01. The test now scrolls on. |
| WebKit `entry-instruments:357` | The test pressed Pitch inside the 100 ms that a quick press on Thrust lasts. It now waits. |
| WebKit `survey-save:169` | The climb began to coast at 9.7 km, below the highest terrain, and the test stopped the clock there, too low to save. It now flies on for 30 ticks. |
| WebKit `notices:210` | `/play` without scripts took over 30 s to load, once. Six of six pass alone. Cause unknown. |

The other groups passed. Each corrected test passes alone. The complete run is repeated on `e26ce923`.

## Combined sign-off, first round (`e26ce923`)

Astra (V02) on the controls: still one blocker. Opus S1 (flying): block on one
line of advice. Opus S2 (saves, menus, phone): approve, one finding worth
fixing. The lead (Opus) made these repairs, so Astra and Neon review them and
S1 checks them again.

| Finding | Decision |
| --- | --- |
| V02.14, tray. A finger or mouse that holds Thrust through a bounce is dropped, because settling gear switched the tray off. The ship was lost. | Fixed. Contacts already down stay live while the gear settles, with the opposite button. A lift, Cut, pause, lost focus or firm landing ends them. `tests/e2e/held-climb.spec.ts` flies the Deimos bounce and fails on the old build. |
| V02, observation. New key bindings from another tab stop the engine but leave Thrust lit | Fixed. |
| S1.1. Execute in a hover says "Cut landing controls before planning a burn". Doing so loses the ship. The autopilot says the same. | Fixed. Cut is only advised in a safe orbit. Otherwise "Landing controls are flying · Reach orbit before …". |
| S1.2. "Press again to warp" outlasts a change to Rate | Fixed. |
| S1.3. Under thrust near the ground each press asks for another one | Fixed. It says "No warp under thrust". |
| S2.1. Above the Moon and Mars the guide sends a low tank to the ground, because it assumes that the station there has filled it | Fixed. The same estimate as on every other world. The Moon names Far Lantern. |
| S2, minor 4. Two Autopilot directions keep "Maps →" when the toolbar widens | Fixed. |
| S2, minor 1. On the pads without fuel to leave, the brief says Abandon and the HUD says Step outside | Left. Sampling still works. |
| S2, minor 2. No retry button if the very first script fails | Left, as in the original. A reload works. |
| S2, minor 3. Autopilot and System have no More tag | Left. Everything can be scrolled to and read. |

## Second full run (`e26ce923`)

| Failure | Cause |
| --- | --- |
| `planner`, twice | WebKit itself crashed while starting. All pass again on the same machine. |
| WebKit `flight-warnings:87` | The press on Space was shorter than 100 ms on a fast machine, and so left the set throttle alone, by design. The test now holds longer. |
| `landing-controls:295`, Chrome and Chromium | Its double tap took over half a second on a slow machine. The second tap met the empty panel. Both taps are now sent together. |
| Chrome `landing-holds:49` | It looked for a notice after the four seconds that it stays. It now reads that first. |
| Chrome `mode-start:722` | A second tab's change of target was not saved within 60 s, once. It passed in the first run, in the other browsers and three times out of three alone. Cause unknown. |

Neon (V10) approved the fuel advice in `2cb99ce1`: every Sol world with a
station, engines and jump drives 0–3, 300 to 18,000 kg. No mission disappears,
Sandbox is unchanged and 730 unit tests pass. Left: above 300 km over the Moon
with one sample aboard, the guide says to refuel and the brief leaves out how.

Opus S1, second round (`2cb99ce1`): S1.1 to S1.3 are fixed. Bounces, the pad
during a guided burn and a lunar mission with a low tank all work.

| Finding | Decision |
| --- | --- |
| S1.4. "Reach orbit before planning a burn" also shows where only a burn leads to orbit, on small moons and in a climb with the engine off | Fixed. Cut is advised in orbit and to a ship that rises above the terrain and air. On moons with no room for To orbit it says "Climb clear". |
| S1.5. During an Autopilot descent, Photograph, Observatory, Upgrades, Galaxy and the save notice say "Disengage the autopilot". That stops the engine. The original does the same. | Fixed. They say "Autopilot is landing · Wait for the hover", or "is climbing · Wait for orbit". The open landing panel shows the first two as well. |

Chrome group 5 of the second full run took 58 minutes instead of 25, on a
machine that lost a tenth of its processor time to other work. Seven tests ran
into their time limits. The third run covers them again.

Astra (V02), second round (`2cb99ce1`): the held climb and the rebinding are
fixed. Six points remain.

| Finding | Decision |
| --- | --- |
| V02.16. Pace chosen while the gear settles goes on after a bounce. The ship flies at up to 16×, the display says 1× and the Pace button is gone. The original does the same. | Fixed. Pace returns to 1× on the tick that ends settling, before the next powered one. |
| V02.17. Browsers report a press on a disabled button too, so a new press on a grey Thrust counted and fired after the bounce | Fixed. The press is ignored. The release still counts. |
| V02.18. "Cut landing controls before …" stays up to four seconds after a burn has spoiled the orbit | Fixed. It goes as soon as the ship can no longer coast. |
| V02.19. "Press again to warp" outlasts thrust by hand | Fixed. |
| V02.20. The open landing panel hides why Execute was refused | Fixed. It shows the reason. |
| V02.21. `held-climb` sometimes pressed one tick late, so the ship did not bounce high enough | Fixed. The test waits for a fresh reading after each tick and checks the height. It now also presses the grey button. |

Astra, on the wording in `99c63a6c`: Descend holds its hover for minutes, so
"Wait for the hover" leads nowhere once it is there, and the climb back on the
fuel reserve still said "landing". Fixed. It now says "Autopilot is flying ·
Wait for the hover", then "Autopilot is hovering · Land or climb to orbit
first", then "Autopilot is climbing · Wait for orbit".

Opus S1, third round (`99c63a6c`): approve. S1.4 and S1.5 are fixed.

| Finding | Decision |
| --- | --- |
| S1.6. A high hover in Rate drifts up slightly, and so still gets the advice to cut | Fixed. Outside an orbit, Cut needs half a minute of climb left. |
| S1.7. On a phone, Add burn answers below its buttons | Fixed with V02.27. |
| S1.8. Autopilot's Climb to orbit answers a hover with "Reach orbit before starting the autopilot" | Fixed. See V02.25. |

Astra (V02), third round, on the advice in `99c63a6c` alone:

| Finding | Decision |
| --- | --- |
| V02.22. During an Autopilot hover or climb, Execute says to disengage. The ship then falls. | Fixed. It gives the same advice as the other panels. A burn added in Orbit is refused there too, as under the landing controls. |
| V02.23. Cut is advised in a hover that drifts up, and during To orbit, which can't start again at speed | Fixed. Cut needs half a minute of climb left, and To orbit is left to finish. |
| V02.24. "Wait for the hover" in the hover and on the way back | Fixed, as above. |

## Third full run (`2cb99ce1`)

| Failure | Cause |
| --- | --- |
| Chromium `port-flight:67` | The test signs in with a token that the server takes for five minutes. On a busy machine the flight took 6.6. The test now renews it, as Clerk does. |
| Chromium `autopilot:181` | The notice stays for ten seconds. It ran out between two checks. They are now one, without a screenshot before them. |
| Chromium `orbit-lesson:429` | Eight screen sizes in the default 30 s on a busy machine. It now has 90 s. |

Astra (V02), fourth round (`90370552`): eight of the nine points are fixed, and
V02.23 in part.

| Finding | Decision |
| --- | --- |
| V02.25. "Choose To orbit there" also shows where To orbit can't start: falling fast, or in a high hover. Trying it costs the time to recover. | Fixed. It says "From a low hover, use To orbit". |
| V02.26. During To orbit itself, the advice is to start it again, or to cut in its last moments | Fixed. It says "Landing controls are climbing · Wait for orbit" until the climb is over. |
| V02.27. Orbit scrolls the reason for a refused burn out of view on a phone | Fixed. It scrolls to the reason and keeps the draft. |
| V02.28. The message says "descending" while the ship climbs to a higher hover | Fixed. It says "flying". |

Astra (V02) approved `1a58800e`. V02.25 to V02.28 are fixed. 134 unit tests, both
browser tests and 32 comparisons of accepted edits pass. Left, both minor:

| Finding | Decision |
| --- | --- |
| V02.29. The landing panel keeps "Wait for orbit" for three seconds after the climb ends by itself | Left. The orbit is safe by then. |
| V02.30. After a refused edit the keyboard focus is above the visible part of Orbit | Left. Tab brings it back, and Enter is safe. |

Opus S1, final sign-off (`1a58800e`): **approve** the combined pass, on top of
S2's approval. Its four corrections to the wording of HANDOFF and DECISIONS are
made. A thrust press one step later in the Deimos bounce still ends the flight,
as in `891ea1cc`, because the engine stays off while the gear settles.

## Fourth full run (`84deefdd`)

Started before the last four corrections. The 24 machines lost 20 to 30 percent
of their processor time, because they all ran at once. The final run uses
twelve at a time.

| Failure | Cause |
| --- | --- |
| Chrome `field-flight:10` | It ran past its eight minutes. It took four to five in each earlier run. |
| WebKit `first-flight:472` | The sign-up page was requested and never answered, once. The test usually takes three seconds, and 60 of 60 repeats pass. With `notices:210` in the first run, this is the second page load that WebKit never finished. Cause unknown. |
| Chrome `flight-warnings:87` and `held-climb` | They ran past two and five minutes. They took 25 s and one minute in the third run. `held-climb` now has eight minutes. |

18 groups passed. The other six were stopped to free the machines, and run again
on the approved build.

## Final run (`7c484534`)

The source is that of the approved `1a58800e`. 3,671 unit tests, 36 survey
tests, 50 database tests, the release checks and 21 of 24 groups passed.
1,767 of 1,769 browser cases in the main suite passed and 31 were skipped. Three tests failed:

| Failure | Cause |
| --- | --- |
| WebKit `cut-thrust:719` | The test waited for a displayed gap of 0.2 m. The panel writes every 100 ms, so it can miss that reading and let the ship land before the press. The test now steps to the last 30 cm, lets the panel catch up each time and checks that the ship is still in the air. Ten of ten pass in each engine. |
| Chromium `mode-start:341` | Earth saved once more on the way out of the page, after the test had read it. The test now reads it later. Five of five pass. |
| WebKit `mission-panel:223` | WebKit stalls while the test sets up its blank page, before any game code. 3 of 60 repeats do it, then 0 of 48. `891ea1cc` does it too, 2 of 72. Left. |

No source changed after the sign-off.

Astra (V02) read the three corrected tests. It approved `mode-start` and
`held-climb`, agreed with leaving `mission-panel`, and rejected the first
correction of `cut-thrust` because it began too late. It approved the second one,
described in the row above, at `ee36144a`.
