# R03 · Surface missions and the Great Unknown's targets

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
