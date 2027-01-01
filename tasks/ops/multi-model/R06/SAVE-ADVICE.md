# R06 · What happens when a pilot leaves

The flight menu and Account & saves pause the ship. A switch first asks
the existing writer to save. With a clean slot or a safe checkpoint there
is no extra loss warning. A blocked switch starts with “You’ll lose any
unsaved survey data and samples.” Other unsaved changes get “You’ll lose
flight progress since the last autosave.” The flight instructions below
come between “Cancel and return to flight” and “Wait for autosave before
leaving”. The reward status uses the same instructions. Cancel has focus.

The last column distinguishes game checks from component tests and rules
read in the code. A flight already beyond recovery, a dry ship, a damaged
archive or a pilot without write access cannot be promised a save.

## Flights tested from the warning

Both Chromium and WebKit flew these two Moon approaches in the game.
The test clock advances the game's normal simulation steps. The pilot
earns a survey and a sample, reviews New flight, presses Cancel and
follows the instructions in the game controls.

- At [500 m under Autopilot](hover-after.png), Engage instead handed
  control straight to the climb. The game saved both rewards in open
  space above the Moon. The pilot never cut thrust after the warning.
- At [25 m in a Rate hover](settle-after.png), the 320 × 480 touch
  controls let the pilot settle at −0.5 m/s. The gear reached stable
  support. Reload offered Launch and retained both rewards.

## Autopilot

Planning and coasting allow a checkpoint in clear space. Guidance loads
off. For all programs, idle, complete, refused and interrupted handovers
use the actual ship state in the next table. A high warp setting alone
does not block the writer.

| Program and phase                                                            | Advice when blocked                                                                             | Result of following it                                                                                                                                        |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fly to… · departure, correction, capture, including alignment and ignition   | Keep Autopilot on until the manoeuvre finishes                                                  | A clear coast or orbit permits the write. Unit check of the busy phase. An encounter or fuel shortfall can interrupt the trip.                                |
| Circularize · alignment and burn                                             | Keep Autopilot on until the manoeuvre finishes                                                  | The next clear orbit permits the write. Unit check.                                                                                                           |
| Change altitude · first or final burn, including alignment                   | Keep Autopilot on until the manoeuvre finishes                                                  | A clear coast or orbit permits the write. Checked with a survey and dust during alignment.                                                                    |
| Match plane · alignment and burn                                             | Keep Autopilot on until the manoeuvre finishes                                                  | The next clear coast permits the write. Unit check.                                                                                                           |
| Coast to · planning and coast                                                | No extra warning in clear space                                                                 | The writer can commit without waiting for the apsis. This program has no powered phase.                                                                       |
| Fly burn plan · alignment, ignition and thrust                               | Keep Autopilot on until the manoeuvre finishes                                                  | Between burns a valid plan can save. The pilot is responsible for the orbit chosen by the plan. Unit check.                                                   |
| Descend and hover · lowering or trimming the orbit                           | Keep Autopilot on until the manoeuvre finishes                                                  | The next clear coast can save. If guidance goes straight to braking, use the next row. Unit check.                                                            |
| Descend and hover · low coast to braking, align, brake, approach, hover      | Keep Autopilot on. At hover, choose Autopilot → Climb to orbit → Engage instead                 | The coast below the terrain bound uses this advice too. Verified by unit test on the coast and in flight at 500 m. Let any automatic reserve climb continue.  |
| Descend and hover · automatic return on reserve                              | Keep Autopilot on until the manoeuvre finishes                                                  | The climb runs under power and saves once clear and no longer steering or burning. Unit tests cover the reserve return.                                       |
| Climb to orbit · steering, alignment and circularization                     | Keep Autopilot on until the manoeuvre finishes                                                  | The writer waits for guidance to release the ship or coast clear. Verified on the Moon.                                                                       |
| Orbital Approach from Landing controls · powered descent into local Approach | Let Approach reach a low hover. Over clear ground, choose Landing controls → Rate → Settle −0.5 | Approach hands the ship to local guidance near the ground. Settle commands a slow descent on clear terrain. Inspected the handover in the landing controller. |

## Other flight states

| State                                                                                   | Advice when blocked                                                                                    | Result of following it                                                                                                                                |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free flight, manual thrust, steering, time warp or coast in open space                  | No extra warning                                                                                       | The writer records the current ship and journal. Unsafe flight conditions still take precedence.                                                      |
| Manual burn armed · waiting or aligning with a saveable hold                            | No extra warning                                                                                       | Countdown tests reload the survey and sample. The plan loads disarmed.                                                                                |
| Manual burn firing or pilot hold preventing a save                                      | Finish or abort the burn first                                                                         | Ignition tests follow the burn until the writer verifies both rewards. A pilot who aborts must still keep clear of terrain.                           |
| Over-budget draft                                                                       | No extra loss warning for rewards                                                                      | The writer omits the draft and keeps the flight. Other invalid plans must be corrected in Orbit.                                                      |
| Assisted landing, local Approach, Rate hover or launch brought to a hover               | Land or reach open space. At low hover over clear ground, choose Landing controls → Rate → Settle −0.5 | The lunar approach test follows this from a 25 m hover, confirms stable support and reloads the survey and dust. Hover alone continues to spend fuel. |
| Manual landing, free fall below the terrain limit, nonzero Rate, Level or local contact | Land under control on clear ground or fly back to open space                                           | A safe landing or a powered escape clears the block. This requires enough thrust and stopping distance. Waiting while falling is unsafe.              |
| Landing controls → To orbit                                                             | Let the climb finish in orbit                                                                          | Ascent keeps its thrust and can save once clear of the ground and air.                                                                                |
| Atmospheric flight outside landing assist                                               | Autosave resumes after landing or leaving the atmosphere                                               | Conditional on a controlled landing or climb and sufficient fuel.                                                                                     |
| Landing gear still gaining support                                                      | Wait for stable ground support                                                                         | Only stable, verified support is eligible. A launch or impact can interrupt it.                                                                       |
| Landed on stable ground, walking or boarding                                            | No extra warning                                                                                       | Landing and walking tests verify the saved state.                                                                                                     |
| Station approach or departure with controls open                                        | Close station controls or dock to resume autosaving                                                    | A closed panel in free flight or a confirmed berth permits the write.                                                                                 |
| Docked, including a berth with station controls open                                    | No extra warning                                                                                       | A verified berth is saveable.                                                                                                                         |
| Flight ended                                                                            | No switch warning                                                                                      | The crash card can recover an earlier save. It cannot recover rewards lost in the crash.                                                              |

## Account, recovery and storage

| Exit or condition                                                          | What the pilot sees                                                               | Effect                                                                                                                                                |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| New flight, Practice landing, Load, Earlier checkpoint or Earth Return     | Live advice above when a checkpoint is blocked                                    | Cancel keeps the flight. Changes to the risk require a new review.                                                                                    |
| Active-slot file import, cloud restore, previous local save or saved retry | Same advice before the replacement                                                | Cancel keeps the flight. A completed replacement ends it, so the subsequent Load does not offer to resume it.                                         |
| Replacement in another slot                                                | Your active flight will continue until you load the save.                         | No loss at this step. A later Load has its own review.                                                                                                |
| Guest sign-in, Switch to guest or Sign out                                 | Same advice before changing account or leaving the page                           | The writer gets another bounded attempt before the change. If the risk changes, Cancel has focus again and the account action requires fresh consent. |
| Storage failure                                                            | Cancel and check browser storage before leaving.                                  | A successful retry permits a save. A blocked writer cannot guarantee one.                                                                             |
| Unconfirmed write when switching flights or leaving the account            | Autosave has not finished. Then the loss and a choice to cancel or confirm again. | The timeout alone keeps the flight. A late receipt changes the review. An explicit second confirmation can leave without proof of a save.             |
| Pilot changed                                                              | Cancel and switch back to this pilot to resume autosaving.                        | Only the owning pilot may save. An intervening revision may still conflict.                                                                           |
| Another tab owns the newer revision                                        | This tab can no longer save. Cancel to stay here.                                 | Cancel keeps the running scene. It cannot reclaim the other tab’s slot.                                                                               |
| Visit log unavailable                                                      | Visit log unavailable                                                             | The writer cannot verify this flight. Cancel keeps the scene open but a damaged log cannot be repaired by waiting.                                    |
| Atlas jump and Sandbox service                                             | No separate loss confirmation                                                     | Unsafe departures are refused. The live journal travels with a successful switch.                                                                     |

The warning applies to in-game controls. Closing the tab, entering an
address and browser Back still use the existing interruption mechanism.
An unsafe snapshot cannot be captured on those paths.
