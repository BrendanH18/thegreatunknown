# R03 · Surface missions and the Great Unknown's targets

Three passes, newest first. Where they differ, the later one applies. The third
answers the recheck of `edc7f5bd` in [REVIEW.md](REVIEW.md).

# Third pass

Base `edc7f5bd` with `f16dcaf8` merged. Saves, mission IDs, merit, proofs, public
links, Autopilot quotes and jump arrivals are unchanged.

## The rule

`returnRoute` in `src/game/missionLaunch.ts` tries the usual estimate first. Where
that fails, `barely` asks whether an ideal pilot could still do it: one impulse at
the ground, the world's spin, the least possible drag, the lowest orbit clear of
the terrain, and the service, jumps and upgrades available in that mode.

1. The estimate fits: no warning.
2. Only the ideal fits, or it needs a refuel, jump or engine: a caution with the
   remedy, and the steps stay on screen.
3. Not even the ideal fits: "Don’t land", "No way back" or "Abandon mission".

## What changed

- **A. After the samples.** The landing warning shows only while the next step is
  a sample on this world. After that Missions lists what is left: jump away and
  back, refuel, fly to the world.
- **B. Low approaches.** `finalApproach` charges the present speed, the fall and
  the hover still ahead at 0.5 m/s, using the measured ground clearance. It runs out
  at touchdown. On the pads an engine the pilot can pay for is named, as in
  "Flights → Upgrades → Main engine 1".
- **C. One cut speed.** `climbTarget` sets it for the offer, the pads and the
  climb. A coast is no longer rejected over a rounded gap.
- **D. Null orbit.** `farSide` skips a child without an orbit. Real systems always
  have one, so play is unaffected.
- **E. Transfer dates.** Wherever the return jump ends elsewhere, the brief says to
  check the Autopilot estimate and wait for a better window if it is refused.
- **F. HUD.** The strip keeps "Coast clear" until Service opens. The hint asks for
  Level first when the ship is tipped or turning too fast. `canPointAscent` in
  `src/ship/landingAscent.ts` is now the one check for the command and the hint.
- **G. Hard orders.** Sandbox offers them with "Even a careful pilot may run out of
  fuel here". Exploration still hides new ones, but an accepted order gets outcome 3
  only from the ideal bound.

Seed 42 World 2 is offered in Sandbox again, **by a different route**. It no longer
mentions the jump. The pilot refuels above the terrain and burns into orbit there.

## Hidden worlds

[hidden.csv](revisit/checks/hidden.csv), full tank, 60 km orbit:

| Mode | In the inventory | Still hidden | Now offered |
| --- | ---: | ---: | --- |
| Exploration | 368 | 367 | 1, plain |
| Sandbox | 82 | 0 | 82, with the caution |

For an accepted order, 292 of the 367 get outcome 3. None of those was filed in
the recheck. The other 75 include all 15 that were, and get the caution.

Sandbox also offers 21 worlds that the first pass already hid. The recheck's
own fuel estimate puts 20 of them short, by 1 to 272 kg, and one 24 kg clear
([script](repro/pass3-bound.test.ts.txt)). I did not fly these. All 300 arrival
planets keep their offers, and in Sol no offer from orbit changed.

## Flights

The recheck's scripts, real ship, terrain and landing modules, following the live
instructions. Every row filed for +4 except the last.

| Flight | Fuel left at filing, kg |
| --- | ---: |
| Seed 291 World 4, 15 s and 60 s of extra hover | 866, 599 |
| Same site, stock ship, buying Main engine 1 and 2 as told | 675 |
| Service route: seeds 2, 43, 126, 149 World 2 and 149 World 5 | 1,132, 1,413, 1,111, 1,271, 1,027 |
| Jump route: seeds 10 and 263 World 2 | 1,136, 1,136 |
| Hard Sandbox orders: seeds 28 World 6, 52 World 7, 42 World 2 | 921, 626, 1,081 |
| Hard Exploration order: seed 37 World 2 | 80 |
| Seed 263, returning on day 360 | Autopilot refused as before, 6,860 of 6,654 m/s |

Seeds 37, 42 and 52 finished by scripted manual steering, because To orbit refused.
On the Moon, Callisto and Europa the tipped ship was told to Level first, and To
orbit then started.

## Saves in the running game

Chromium on the production build: [seed 10](pass3-10-aloft.jpg),
[seed 263 on day 360](pass3-263-day-360.jpg), [seed 291](pass3-291-pads.jpg),
[seed 2](pass3-2-pads.jpg), plus `263-aloft` and the finished seed 28 save. The
original Moon, pad, World 2 and Titan saves and the links for seeds 19, 20 and 42
were replayed too.

"Landing controls → Auto → To orbit" **does not fit on one line** at 320 or 360 px
after "Impact risk" ([picture](pass3-w320-wrapped.jpg)), so the strip keeps
"Landing → Auto → To orbit". The merged "Impact risk · Landing controls → Approach"
also wraps at 320 px. I left that one alone.

## Cost

Worst hint at a full tank, median CPU and sampled allocation
([script](repro/pass3-cost.test.ts.txt)): 189 µs and 60 kB, on the Titan pads in
Exploration. The same script on `edc7f5bd` gives 373 µs and 238 kB, in orbit. The
pads alone went up, from 93 µs and 29 kB before.

## Tests

With the final test files, 23 tests fail on `edc7f5bd`. Two of those are the merged
wording. The other 21 cover A to G: 8 in the new `tests/mission-routes/cautions.test.ts`,
the crash in `returns.test.ts`, 8 in `missionBrief.test.ts`, 3 in `m6-destinations`
and 1 in `surfaceSurvey`.

Older expectations changed where the text itself was the finding:

- Stock Mars, Io and Moon ships that To orbit refuses now read "Tight fuel" or "No
  way back", not "Low fuel · Check saved flights".
- In Sandbox the saved World 2 return reads "Out of range on this tank".
- The test ships now stand upright, because the hint checks that.

On the final source:

| Group | Result |
| --- | --- |
| Type checks, ESLint, Prettier, build | clean |
| `src`, `mission-routes`, `m6-progress`, `m6-destinations` | 2,392 passed |
| `surfaceSurvey`, in two halves | 36 passed |
| `autopilot`, `m4-ascent`, `m4-return`, `m5-navigation`, `m5-route`, `m5-travel`, `m6-guide`, `m6-onboarding`, `m6-flight` | 133 passed |
| Top-level `tests/*.test.ts` except `surfaceSurvey`, cloud and host, with the survey journey | 542 passed |
| mission-flight, mission-atlas, atlas, landing-flight, manual-coast in Chromium and WebKit | 36 passed, 2 skipped |

The specs skip those two landing-flight tests in WebKit themselves. Cloud, host and
the other browser specs were not run.

After the flights and save replays I made the ideal bound use the real ground height
and reworded two hints. I then flew seeds 2, 10, 28, 37 and 291 (15 s) again with the
same results. I did not repeat the other flights or the browser replays of the saves.

## Remaining limits

- The bound is generous by design. A caution can still end in a failed flight. From
  orbit it assumes ground at the mean radius, so a very high landing site could beat
  it slightly. On the pads and on a low approach it uses the real height.
- Exploration hides 15 worlds that a scripted pilot finished.
- The transfer check uses an ideal cost and 1.4 times that. It does not look up the
  actual date, so Autopilot has the last word.
- After a missed sideways burn in Sandbox the pilot has to refuel by hand again. The
  hint then only says to raise the low point.

# Second pass

Base `6950336a`. Saves, mission IDs, merit, proofs, public links and where a
jump arrives are unchanged.

## What changed

**1. Earth and Moon transfers.** `departureProblem` in `src/autopilot/orbits.ts`
holds the orbit limits that Fly to checks. Autopilot and the hints now call the
same function. In an orbit Fly to refuses, the hint reads "Autopilot → Change
altitude, then Earth", or "then Moon" on the way out. From the reviewer's save,
Change altitude quotes 624 m/s and is ready to engage.

**2. Only what is left is priced.** `routeWith` in `src/game/missionLaunch.ts`
charges the full descent from orbit, only the remaining speed on a low
approach, and nothing for landing on the pads. Where To orbit works, its own
estimate prices the launch. While checking this I found that a hover near the
ground used Descend's looser sum, so an offer could vanish after touchdown. A
regression test covers it.

**3. Two jumps only where they lead back.** `jumpArrival` is the arrival rule
taken out of `insertion`, which now calls it. The jump route is offered only if
it arrives at the mission body or a priced transfer from there fits one tank.
The transfer allows 1.4 times the ideal cost. Real quotes that fit a tank came
to at most 1.4 times.

- Sandbox has a new route: refuel above the terrain, then To orbit. On Titan the
  last step is a sideways burn at Ap, since To orbit won't work in its air.
- A pilot who already jumped away with samples reads "Out of range on one tank ·
  Abandon mission". Missions explains it and says the samples stay aboard.

**4. Low fuel on the ground.** The board uses the fuel aboard when nothing can
refuel the ship.

**5. Titan's throttle.** The gentle climb is chosen once, for the pads, and held
to 120 km.

**6. To orbit's speed limit.** The 60 m/s limit is now one constant used by the
command and the hint. The hint says "Slow to 60 m/s", "Coast below 20 km" or
"Rate → Zero rates" before naming To orbit.

**7. The impact warning.** `src/ui/index.ts` keeps "Impact risk" and adds the
step: "Orbit → Survey course" on small moons, and on longer climbs the refuel,
To orbit or sideways burn. While To orbit would still refuse, it gives only the
first step, such as "Slow to 60 m/s". The wording is shared through `climbSteps`.

## Offers, old and new

300 Great Unknown seeds, worlds other than the arrival planet, full tank, Jump
drive 1 for Exploration ([script](repro/pass2-offers.test.ts.txt),
[comparison](repro/pass2-offers-compare.py.txt)).

| State | Change | Exploration | Sandbox |
| --- | --- | ---: | ---: |
| Orbit | hidden, as before | 404 | 375 |
| | plain, as before | 934 | 966 |
| | warned jump → warned, better engine | 32 | – |
| | warned jump → warned, refuel aloft | – | 314 |
| | warned jump → hidden | 368 | 82 |
| | warned jump, as before | – | 1 |
| Hover at 25 m | hidden, as before | 404 | 363 |
| | plain, as before | 934 | 966 |
| | warned jump → plain | 294 | 314 |
| | warned jump → warned, other route | 52 | 5 |
| | warned jump → hidden | 54 | 77 |
| | hidden → warned jump and transfer | – | 12 |
| | warned jump, as before | – | 1 |

All 300 arrival planets keep the jump offer from orbit and from the hover. In
Sol with a full tank, only Mercury and Titan change. From orbit a stock ship
reads "Fit Engine 2" at Mercury instead of the jump. Titan is hidden in
Exploration, and in Sandbox it names the refuel. The Moon, Mars and the other
moons have no new warning on a full tank.

## Checked against real flights

These ran the real ship, terrain and landing modules and followed only the
hints, with 0.1 to 1.5 s of delay at Cut ([script](repro/pass2-hints.test.ts.txt)).
I flew six of them again on the final source, with the same outcome.

- **Offered, reached orbit with the hull intact:** seed 68 World 3, the heaviest
  flown at 5.9 km/s surface orbital speed, plus eleven other generated worlds. Also
  the Moon with 600 kg, Io 900, Mars 4,000, Mercury 3,000 and Titan 17,500 kg.
  Some of these are the Sandbox refuel route.
- **Hidden, checked at 19 km with a full tank** ([script](repro/pass2-hidden.test.ts.txt)):
  To orbit refused seed 58 World 2, needing 7,117 of 6,729 m/s. **Seed 28 World 6
  did start**, and ended at a 34 km low point with 787 kg and the message "Orbit
  not safe". Following the hints from its pads failed. It stays hidden, but a
  skilled pilot could probably finish it.
- Worlds offered a jump plus a transfer (four seeds, three dates each): Autopilot
  quoted every transfer as ready.

## Tests

17 tests in the four changed files fail on `6950336a`: 12 in guide, missionBrief
and m6-destinations, 5 in surfaceSurvey. A few are older tests whose expected
text was the behaviour under review. "Keeps a plain offer after settling" fails
there on Callisto only. With just that fix removed from this commit, it fails on
both the Moon and Callisto.

On the final source:

| Group | Result |
| --- | --- |
| Type checks, ESLint, Prettier on changed files, build | clean |
| `src` | 2,320 passed |
| `surfaceSurvey` | 36 passed |
| `m6-destinations`, `m6-progress` | 47 passed |
| `autopilot`, `m4-ascent`, `m4-return`, `m5-navigation`, `m5-route`, `m5-travel`, `m6-guide`, `m6-onboarding`, `m6-flight` | 133 passed |
| Top-level `tests/*.test.ts` except `surfaceSurvey`, cloud and host | 541 passed |
| mission-flight, mission-atlas, atlas, landing-flight, manual-coast in Chromium and WebKit | 36 passed, 2 skipped |

The specs themselves skip two landing-flight tests in WebKit. In an earlier run three
`landingReserve` tests ran over their 5 s limit while the sandbox was overloaded.
They passed alone and in the final run.

## Reviewer's saves in the running game

Chromium, `6950336a` against this build.

| Case | Before | After |
| --- | --- | --- |
| Moon return, `v03-moon-return` | [Fly to Earth](pass2-before-moon-hud.jpg) | [Change altitude first](pass2-after-moon-hud.jpg), [quote](pass2-after-moon-altitude.jpg) |
| Grounded, `v03-pad` | [no Ground truth](pass2-before-pad.jpg) | [offered](pass2-after-pad.jpg) |
| Wrong planet, `v03-world2-after` | [set target](pass2-before-world2-after-hud.jpg) | [abandon](pass2-after-world2-after-hud.jpg) |
| Titan coast, `v03-titan-coast` | [periapsis only](pass2-before-titan-coast-hud.jpg) | [burn at Ap](pass2-after-titan-coast-hud.jpg), [Missions](pass2-after-titan-coast.jpg) |
| Rising from Enceladus | [desktop](pass2-before-rising-1280.jpg), [phone](pass2-before-rising-390.jpg) | [desktop](pass2-after-rising-1280.jpg), [phone](pass2-after-rising-390.jpg) |

The shared approaches on seeds 19 and 20 offer Ground truth again. Seed 42
World 2 no longer does.

## Remaining risks

- **Exploration hides 368 worlds that were offered with a warning.** The old
  route ended at the wrong planet. The board gives no credit for a longer trip,
  such as refuelling in Sol first.
- A few hidden Sandbox worlds sit right at the limit, as seed 28 shows.
- From orbit the landing is still priced at its ideal cost, so a wasteful
  descent to a plain offer near the limit can leave too little to launch. The
  board and hint then say so on the ground.
- The refuel route needs To orbit started between the highest terrain and 20 km.
  The hints give the speeds, but it is a narrow window.
- Titan's last burn is planned by hand in Maps → Orbit.
- The 1.4 transfer allowance comes from sampled quotes, not a proof.

# First pass

Builder: Claude Opus 5.6. Base `891ea1cc`. Findings M07.1, M07.2, M07.3 and
M07.4 from [M07](../M07/FINDINGS.md), and M02.1 from the first-flight review,
added by the lead.

Saves, mission IDs, merit, proofs and public links are unchanged.

## What changed

**M07.1 and M07.2, the way back.** `returnRoute` in `src/game/missionLaunch.ts`
prices a landing and the way back together, and the board, the hint before
descent and the offers all read it.

- It first asks whether the ship can land, hover for 60 s and return to a
  parking orbit. This is the sum that Descend already used, moved to
  `visitCost` in `src/autopilot/surfaceThrust.ts` so both share it.
- Otherwise it asks whether any engine and drive can land, climb clear and pay
  two jump fares. This check uses an ideal landing, so it only rules out what
  nothing could fly. It includes drag.
- If neither works, field missions are not offered.
- If only the second works, the mission is offered with the existing "cannot
  return to orbit on one tank" warning, which now names the upgrades to fit.
  In orbit the hint repeats it: "No return to orbit on one tank · See Missions".
- Elsewhere in Sol, a low tank gets "Refuel at a station first".
- Venus is no longer offered to anyone.

Titan needs a gentle climb. Full throttle never leaves its air. 20% to 120 km
and then full does, with a nearly full tank. Sandbox can do this, so Sandbox
keeps the mission with that instruction. An Exploration ship cannot reach
Titan with enough fuel, so the offer is gone there. A mission already accepted
in an old save still loads, says "Don’t land" in orbit, and can be abandoned.
On the ground with too little fuel it says "No way back to orbit from here",
with what to do next.

**M07.3, small moons.** Where To orbit has no room (Deimos, Mimas, Enceladus,
Miranda), the return step now says Launch → Level → Cut → Orbit, then Maps →
Orbit → Survey course. That course already existed for Two bearings.
`src/ui/lunarDraft.ts` now also shows it for this step, titled "Low orbit".
In flight, "Auto → To orbit" appears only when To orbit's own fuel and room
checks would pass.

**M07.4, survey targets.** Survey targets now reads on through every star
already loaded. The first 32 and their order are the same. When all are used
it says "No new targets left · Try Regions". The objective becomes "Survey
targets or Regions" after 16 visited systems, before any sampled seed can run
out (23 at the lowest over 300 seeds). It is worked out when the journal
changes, not per frame.

**M02.1, the way home.** A ship bound to the Moon with Earth targeted and no
burn planned now reads "Autopilot → Fly to… → Earth", or "Check fuel ·
Flights → Space stations" below 9,000 kg. Half a tank is the limit
`fuelStation` already used, and gives 4,043 m/s. Autopilot quoted at most
3,975 m/s from 60 lunar orbits (100 to 30,000 km, several planes and dates) and
refused none. No route search runs in the hint. Ships leaving the Moon still
read "Track Earth range for return". From other planets the guide already
named Autopilot or a station.

## How many offers changed

Measured with the real `missionOffers` and `returnRoute` on a full tank and
stock engine, with Jump drive 1 ([script](repro/route.test.ts.txt)). "Possible"
compares each result with a separate near-ideal landing and climb.

| Sample | Unchanged | New warning | Removed |
| --- | --- | --- | --- |
| 300 Great Unknown starts, 2,039 worlds | 933 plain, 300 already warned | 408 | 398 (109 plain, 289 warned) |
| First Survey targets lists of 40 seeds, 240 arrivals | 1 plain | 79 | 160 (23 plain, 137 warned) |

- No world that the near-ideal flight could finish was removed. A stricter
  first version removed 6 of them, so I relaxed the bound.
- Pilots without a drive lose the 109 plain offers. The other 289 were
  already hidden from them.
- In Sol, every world except Venus and Titan is still offered. The Moon, Mars
  and the ordinary moons have no new warning on a full tank. **Mercury has a
  new one:** its landing and return need 6,486 m/s and the stock ship has
  6,117. Engine 3 has 6,729 and gets no warning.

## Tests

15 tests fail on `891ea1cc` and pass now: 14 new and one in `guide.test.ts`
whose expected text was the M02.1 bug. In one of the 14, the heavy-world
test, the old code fails because `returnWarning` does not exist there.

- `src/game/missionBrief.test.ts`: Titan, landing plus launch, four small moons
- `src/game/guide.test.ts`: the way home from the Moon
- `tests/m6-destinations/survey.test.ts`: past 32 stars, a world with no way back
- `tests/surfaceSurvey.test.ts`: flies all four small moons into orbit and
  Sandbox out of Titan by following the hints

Results on the final source: all of `src` 2,314 passed. `surfaceSurvey` 35
passed. `m6-progress`, `m6-destinations`, `autopilot` and `surveyJourney` 140
passed. Type checks, build, ESLint and Prettier on the changed files are clean.

Browser tests, Chromium and WebKit: mission-flight, mission-atlas, atlas,
landing-flight and manual-coast gave 36 passed. The specs themselves skip two landing-flight tests in WebKit. After that run I
changed the "Don’t land" wording and put a refuel stop ahead of buying
upgrades, then reran mission-flight and mission-atlas on the final build: 8
passed.

I also flew the whole mission on real modules with real samples on all four
small moons. Each filed Ground truth for +4 merit with over 16,600 kg left. In
the browser, the phone layout went from the climb above Enceladus to "File
report". The same script timed out at 100 s on the desktop size after showing
the course, so the burn there was not seen in a browser.

## Screenshots

| | Before | After |
| --- | --- | --- |
| Titan from orbit | [offered](before-titan-orbit.jpg) | [not offered](after-titan-orbit.jpg) |
| Down on Titan | [saved flights](before-titan-done.jpg) | [no way back](after-titan-done.jpg) |
| Heavy world, seed 42 | [no warning](before-unk-orbit-42.jpg) | [upgrades named](after-unk-orbit-42.jpg) |
| Down on Enceladus | [saved flights](before-enceladus-ground.jpg) | [launch steps](after-enceladus-ground.jpg) |
| Orbit planner | [desktop](before-orbit-1280.jpg), [phone](before-orbit-390.jpg) | [desktop](after-orbit-1280.jpg), [phone](after-orbit-390.jpg), [done](after-orbit-done-390.jpg) |
| Survey targets | [empty](before-targets-list.jpg), [objective](before-targets-hud.jpg) | [more stars](after-targets-list.jpg), [objective](after-targets-hud.jpg) |

## Remaining risks

- **The flight HUD hides the small-moon step while rising.** With the landing
  panel closed it shows "Impact risk · Check periapsis" instead of "Maps →
  Orbit → Survey course". Missions and the landing panel do show the step.
  Two bearings avoids this in `bearingAction` in `src/ui/index.ts`, which R03
  may not edit. Allowing `bearingSteps.plan` there without a first bearing
  should fix it.
- **Survey targets arrivals now offer far fewer field missions**, 80 of 240
  in the sample. The rest could not be finished, but it is a visible change.
- A warned world can still need careful flying. The warning promises that
  a route exists, not that every landing leaves enough fuel.
- The Titan climb leaves little fuel. The full flight above 300 km was flown
  once. The kept test stops at engine cut and checks the coast height.
- On Mimas above 30° latitude the planner offers no course. The hint gives a
  Normal speed to enter by hand, which I did not fly.
- The Exploration limit at Titan rests on my M07 estimate of about 8 t left
  on arrival from Shepherd. A pilot who somehow arrives nearly full, with a
  drive, is still offered the mission with the throttle advice.
