# S1 · Flying half of the combined sign-off

**block**, on one line of advice (S1.1). The fix is a change of wording.
Nothing else I flew blocks.

Reviewed `a7be0164` against `891ea1cc`, 31 December 2026, in Boat sandbox
`bx_tbb8r7cj`. Both builds were served side by side and flown with the same
scripts. Reviewer: Claude Opus 5.6.

## Blocking

### S1.1 · Pressing Execute during a hover tells the pilot to cut the engine

`src/flight/actions.ts:427`

**Steps**

1. Open the Moon landing practice. Rate holds the ship at 25 m.
2. Close the landing panel. Rate keeps flying.
3. Press Enter (Execute burn).
4. Do what the flight log says: press X (Cut).

**Expected:** an answer that is safe to follow, such as who is flying.

**Actual:** the log says **Cut landing controls before planning a burn**.
Cut stops the engine at 25 m. The ship falls, and the flight ends with
**Hull 0% · Hard landing**. **Impact risk · Thrust off** does show on the way
down, so a quick pilot could still save the ship.

| Build | Mode, browser, size | Answer to Enter |
| --- | --- | --- |
| `a7be0164` | Rate, Chromium, desktop | Cut landing controls before planning a burn |
| `a7be0164` | Level, Chromium, 390×844 | Cut landing controls before planning a burn |
| `a7be0164` | Rate, WebKit, desktop | Cut landing controls before planning a burn |
| `891ea1cc` | Rate, Chromium, desktop | Use the orbit planner in free flight |

All three runs of the new build lost the ship after X. The same words appear
while Autopilot flies an Approach at 3 km, falling at 21 m/s (headless run).

**Does `891ea1cc` do the same?** No. Cut drops the ship there too, but the key
never advised it. The old first test was `session.panel !== 'orbit'`, so this
line was only reachable inside the Orbit chart. `f6e2be06` (M10.1) let the key
through in flight, and it now reaches the older line. No test covers the text.

This is the case TRIAGE.md already decided for warp, finding 10: "Name who
flies and Zero rates, never Cut."

**Suggested fix:** reword line 427, for example **Landing controls are flying ·
Reach orbit before planning a burn**, and test the key in Rate, Level and
Approach. Don't just move the line below the next one. That one says
**Disengage to fly your own burn**, which also drops a ship during a descent.

Line 313, **Cut landing controls before starting the autopilot**, gives the
same advice. It is the same at `891ea1cc`, so it doesn't block, but it is worth
changing together with this one.

## Minor

- **S1.2 · A stale warp prompt after choosing Rate.** Near the ground, press
  warp in Manual, then choose Rate. **Ground ahead · Press again to warp**
  stays for up to 4 s, but the next press answers **Warp locked at 1×**.
  `groundPrompt` in `actions.ts` has no check for this, unlike `assistLock` and
  `escapePrompt`.
- **S1.3 · Warp can't be confirmed while thrust is held near the ground.**
  Every press repeats **Press again to warp**, because thrust clears the
  confirmation each tick. Releasing thrust fixes it.

## What works together

| Journey | Result |
| --- | --- |
| New pilot | Homepage, lesson, scan, first burn. The burn ended at 0.000 m/s remaining and raised apoapsis by 35.4 km, as forecast. A second burn 1,500 s ahead coasted at 100×, returned to 1×, aligned and completed. |
| Earth to Moon | Autopilot captured at 107 km with 3,909 kg left. |
| Descent | Approach flew from 49.5 km to an 8 m hover, said **To land · Rate → Settle −0.5**, and doing that landed the ship. A headless run from 104 km ended the same way on both builds. |
| On the ground | Land in Rate, accept Ground truth, walk, sample, return, board, launch, To orbit, **Orbit reached**. Passed in Chromium desktop and WebKit 390×844. |
| Warp towards the ground | A shallow pass stopped at 4.4 km and a steep fall at 121 km. Following the advice recovered both. Warping on is allowed after the warning, up to 100×. After a deorbit burn, 1000× crashed `891ea1cc` and now stops in time. |
| Taking over | A tap leaves the assist flying and a hold takes over, by key, pointer and gamepad, in Level, Rate, Approach, To orbit and Manual with set throttle. Cut stops each one, even with the key still down. |
| Guided burn at 4 km | By key and pointer, a tap keeps guidance, a hold aborts and thrusts, and Cut works while held. |
| Touchdown | A tap at 0.4 m is harmless. A key held through touchdown does not fire on relaunch. Thrust pressed just before contact matched `891ea1cc` in 27 of 27 headless cases on the Moon, Deimos and Enceladus. |
| Station | Guided approach, capture, service, refit (Cobalt and Relay), depart, move clear, close, warp to 100×, thrust back to 1×. |
| Hard moments | Empty tank, refused warp, abort mid-burn and pause with thrust held all behave as the game says. Turning the phone with thrust held keeps thrust and Cut working. |

I found no page errors and no overlapping controls in the eight screenshots I
kept in `shots/`.

## Not tested

- The journeys were flown in legs from prepared flights, not as one unbroken
  flight. The descent and surface legs started with a full tank. With the
  3,909 kg left after the Autopilot trip, Approach refuses with **Not enough
  fuel to hover and return**, so I did not land on that fuel.
- A bounce with thrust held, in a browser. Headless runs cover it.
- A gamepad during a guided burn near the ground.
- Real phones, real gamepads and real frame rates. The browsers used software
  rendering at a few frames a second with a stepped clock, and the gamepad was
  simulated.
- WebKit covered taking over in Rate and Level, S1.1 and the surface journey
  only. At 390×844 I flew S1.1, the surface journey, taking over in Approach
  and Manual, and turning the phone. The lesson, the Moon trip, the station and
  the warp stops were flown on desktop Chromium only.
- The full test suites, which the lead runs.

Several of my first runs failed because of my own scripts or sandbox load. I
fixed and reran those. None is counted as a game fault.

The scripts are in `probes/`. No source file was changed.

`bx_tbb8r7cj` was stopped at the end of the review.

---

# Second round (2cb99ce1)

**block**, on one line of advice (S1.4). It costs no ship. It blocks because it
is a regression that a player would notice. The fix is small, and a check of
the diff and its test would be enough for me.

S1.1, S1.2 and S1.3 are fixed. The bounce, the gamepad and the low-tank mission
work.

Reviewed in Boat sandbox `bx_v982yny7`. Its `src`, `tests`, `public` and `tools`
match `2cb99ce1`. Headless comparisons used `e26ce923` and `891ea1cc` there.

## Blocking

### S1.4 · "Reach orbit" is given where only Cut gets the pilot to orbit

`src/flight/actions.ts:310-315`, `assistRefusal`

The repair for S1.1 advises Cut only when `inOrbit` holds. Otherwise it says
**Reach orbit before planning a burn** or **… before starting the autopilot**.
My first report suggested those words, and they are wrong for a ship on its way
up, because the burn or Autopilot is how it reaches orbit.

**Steps, Deimos (Chromium desktop)**

1. Open `/play?seed=1&body=deimos&lat=15&lon=0` and climb in Rate.
2. Choose Auto → To orbit. The deck says **No room for a safe orbit**. Rate
   keeps flying.
3. Open Maps → Orbit and choose Add burn.
4. Open Autopilot, choose Mars and press Engage.

**Expected:** the step that works, which is Cut.

**Actual:** step 3 says **Landing controls are flying · Reach orbit before
planning a burn**. Step 4 offers Fly to Mars with a price and an arrival time,
then says **Reach orbit before starting the autopilot**. See
`shots/r2-autopilot-deimos.jpg`. After Cut, Engage works at once.

| Where | `2cb99ce1` | Before |
| --- | --- | --- |
| Deimos, Enceladus and Mimas, climbing in Rate | Reach orbit before … | Cut landing controls before … (`e26ce923`, `891ea1cc`) |
| Moon, 50 km up, rising at 299 m/s in Level with the engine off | Reach orbit before … | Cut landing controls before … (`e26ce923`) |

The add-burn answer on Enceladus also reproduced in WebKit at 390×844. Phobos
and Miranda have no room for an orbit either, by the game's own check.

In the Moon case Cut is safe: the ship takes 11 minutes to come down. During
Two bearings on the small moons, the mission guide says **Cut thrust → Orbit**
above the terrain, so it contradicts this line. Without a mission nothing
points to Cut.

**Suggested fix:** use three answers instead of two.

- In orbit, or rising above the terrain and any air: keep **Cut landing
  controls before …**.
- Lower but rising, or on a moon with no room for an orbit
  (`needsSurveyTurn`): **Landing controls are flying · Climb clear before …**.
- Otherwise, as now.

Test a hover at 25 m, a Rate climb on Deimos and a Level coast over the Moon.

## The three repairs

| Finding | Result |
| --- | --- |
| S1.1 | Fixed. In Rate, Level, Approach and Manual with a set throttle at 25 m, Execute, Add burn and Engage never name Cut, and the ship flies on. Confirmed in the browser in Rate (Chromium desktop) and Level (WebKit 390×844). In an Autopilot-flown Approach, Cut is named only while the orbit is still safe (low point 104 km). |
| S1.2 | Fixed. The prompt goes as soon as Rate, Level or Approach flies. Browser and headless. |
| S1.3 | Fixed. Under thrust it says **No warp under thrust**. The line goes on release, and then two presses warp. Headless. |

## Newly covered

- **Bounce with thrust held, in the browser.** The fast Deimos arrival, held
  from 0.13 m, by key and gamepad (Chromium desktop) and by mouse on the tray
  (WebKit 390×844). All three stayed at 0% while the gear settled, then climbed
  away at 100% and stopped on release.
- **Gamepad during a guided burn at 4 km.** A tap keeps guidance, a hold takes
  over, and Cut works while the trigger is held.
- **Touchdown, walk, sample, board, launch, To orbit.** Chromium
  desktop and WebKit 390×844 both passed, through to **Orbit reached**.
- **Ground truth with 4,000 kg.** The offer says to refuel first, and the guide
  says **Refuel at Far Lantern before descent**. I followed it: transfer, dock,
  service, depart and move clear. The guide then gave **Change altitude to
  104 km**. Autopilot flew it, Approach reached the hover, and the ship landed
  in Rate with 7,496 kg left. The guide then says **Step outside**.

## Other advice that could cost the ship

I searched the player texts that name Cut, Disengage, Abort, Close or Release.
One more is unsafe to follow. It is the same at `891ea1cc`, so it doesn't block.

- **S1.5 · Photograph, Observatory and Upgrades during an Autopilot descent.**
  They say **Disengage the autopilot before …** (`photos.ts:167`,
  `observatory.ts:45`, `journeyPanels.ts:684`). Disengage stops the engine. Left
  alone, the ship hit the ground 66 s later from 3 km, 25 s from 1 km and 14 s
  from 300 m (headless). Suggested: **Autopilot is landing · Wait for the
  hover**. With the landing panel open, Photograph and Observatory show no
  message at all, so the button seems dead.

These are safe where they appear, from the code and the runs above:

- Execute while Autopilot lands now names the landing controls, not Disengage.
- Closing the landing panel leaves the assist flying.
- **Cut thrust before jumping** did not appear from a hover. Galaxy said
  **Eligible for jump**.
- The mission and low-fuel lines that name Cut check first that the ship is
  rising, high enough or able to brake. I read these but did not fly each one.

## Not tested

- The low-tank mission was flown in two legs. The second started from a prepared
  flight at the station's height with 17,953 kg, as the first leg had ended.
- S1.5 was followed to the ground headless only. In the browser I saw the
  missing message at 49 km, not low down.
- The low-tank guide on Mars, and new key bindings from another tab.
- Losing the window's focus or pausing during a bounce. Astra checks the tray.
- Real phones, gamepads and frame rates, and the full test suites.

Probes added: `small.mjs`, `bounce2.mjs`, `advice.mjs`, `mission.mjs`,
`s2.unit.ts` and `unit2.sh`.

`bx_v982yny7` was stopped at the end of this round. No source file was changed.
