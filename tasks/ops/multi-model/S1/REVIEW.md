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
