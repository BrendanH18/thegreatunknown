# Basic gameplay review

**Hold promotion of `af13e740`.** A new pilot can finish the opening
route in a ship that cannot reach fuel. A successful burn can count in the
physics and fail in the lesson. A sample can appear in the journal, then
vanish at the next launch. These are reproducible in the combined game.

The earlier fifteen Claude reviews covered individual changes. Twenty
fresh Claude Fable 5.2 High reviews examined the same candidate, including
unchanged systems behind the player journeys. See the [review record](../../../reviews/LOG.md#basic-gameplay-review--28-december-2026-utc)
and [file index](coverage.csv). The index covers all 190 paths changed
since `5066be86`, including the nine test files edited after the last
polish review. It documents reported review scope. It cannot establish
that every possible flight or device works.

## What to fix first

| Priority | Player experience | Check for the next build |
| --- | --- | --- |
| 1 | The opening round trip can leave an autosaved ship stranded. | Fly the stock ship home and demonstrate a reachable next objective, or a clearly offered way back to a usable ship. |
| 2 | Earned progress can disappear during a countdown or after a restore. | Preserve earned changes safely or explain the risk before accepting the action. Reload to verify. |
| 3 | A pilot who stops to read can be asked to burn twice. | Credit the one successful guided burn after both short and longer waits. |
| 4 | The game can open the wrong flight or conceal a stale copy. | Check the selected mode, seed, device, account and save after each transition. |
| 5 | Basic steering and keyboard recovery differ across inputs. | Stop a spin on touch and pad. Close Controls and fly immediately on keyboard. |

### 1. The first round trip can end the campaign

Start Exploration at Earth with a stock ship. Fly on your own. Scan and
collect at Earth. Use **Autopilot → Fly to… → Moon**, then scan and
collect there. The objective says to target Earth. Use the same Autopilot
control to fly back. This is an ordinary orbital transfer, independent
of the separate Earth Return experience.

* The [return quote](evidence/earth-quote.png) says “uses all fuel”
  and offers **Engage**. It budgets 2,212 of 2,212 m/s. The hint does
  not point to the lunar station.
* [After reload](evidence/earth-return.png) the ship still has 32 kg of
  fuel and 23.5 m/s of manoeuvring capacity. The objective says “Survey
  complete · Explore another world”. Both surveys survived. The flight
  menu offered no earlier checkpoint.
* [Meridian](evidence/meridian.png) required 4,691 m/s. The two surveys
  and samples earned 10 data and 4 resources. Buying the suggested drive
  worked. [Using it](evidence/jump.png) required 500 kg. Free in-flight
  service belongs to Sandbox. Neither the lead nor the independent
  recheck found an ordinary recovery from this save.
* The same ship flying straight to Mars arrived with 32 kg. [Aster
  Vale](evidence/mars.png) needed 2,501 m/s with 23 available. These are
  observed quotes, which vary with departure and arrival geometry.

Autopilot spends the available budget lowering the far side of the orbit.
The [transfer code](../../../src/autopilot/transfer.ts#L448) already
knows when the plan will drain the tank. The [objective](../../../src/game/guide.ts#L201)
accepts a bound orbit. The [reserve warning](../../../src/ui/jumpReserve.ts#L10)
depends on owning a jump drive. This exposure predates the polish pass.
A prior [Autopilot note](../autopilot/HANDOFF.md#L83) mentions the Mars
and Venus fuel cost.

**Recommended change.** Give the pilot a route to a reachable station
before the expensive leg. On a draining plan show the actual remaining
fuel, whether another destination is reachable and what to do first.
Keep a recoverable departure until the outcome is usable. Preserve the
option to choose a one-way flight deliberately. The steering reserve
alone cannot fund a jump.

#### The same journey with a fuel stop

In a second flight with the same start, the lead opened **Flights →
Space stations** at the Moon with 3,907 kg. The Far Lantern transfer
cost 2,100.95 kg. Guided approach and Capture left 1,777 kg. [Service
ship](evidence/refuel.png) restored the full 18,000 kg. After Depart
and Move clear the flight computer quoted 3,727 of 6,109 m/s for Earth.
The first attempt ended in lunar orbit. The reason was not captured.
After coasting clear and engaging again, the ship [reached Earth](evidence/via.png)
with 4,054 kg. The lead bought the same drive, jumped to Lalande 21185
and [reloaded there](evidence/jumped.png) with 3,554 kg. This is one
workable route, not a guaranteed outcome for every departure.

**Even this flight could not get service on its next visit to Sol.**
After the cooldown, jump back to Sol. The ship arrives in Earth orbit
with 3,054 kg. [Meridian's first offer](evidence/sol.png) needed
13,716 m/s with 1,815 m/s available. After two coasts at 1,000×,
quotes were 13,187 and [13,467 m/s](evidence/later.png). The ship
could still pay for another jump.

BA6 sampled 96 arrival times across a sidereal day in simulation.
With 17,500 kg aboard, 27% of those immediate transfers were affordable.
That sample is a check on the geometry, not a player failure rate.
BA18 also found large differences by arrival time. A [jump arrival](../../../src/flight/journeyOrbit.ts#L113)
uses a surface reference that turns with Earth while [Meridian's
orbit](../../../src/physics/ports.ts#L46) keeps its original plane.
Check the cost of service as part of the Sol arrival design. One option
is to arrive in Meridian's orbital plane with safe separation.

### 2. Saving can stop while rewards keep arriving

**Burn countdown.** In a new Earth flight, open Orbit, leave the default
60 seconds, set Prograde to 10 m/s, add and execute. Scan and collect
before ignition. The [reward](evidence/earned.png) appears normally.
[Flights](evidence/waiting.png) reports that autosave is waiting. Reload
before ignition and the game [offers Scan again](evidence/lost.png).
Repeat, abort the burn after collecting, wait for autosave, then reload.
[The sample survives](evidence/kept.png).

The lead also chose a 2,700-second delay in Chrome and WebKit. Warp was
locked at 1×. “Burn in progress” appeared while guidance said “Waiting”.
The [journal before reload](evidence/journal.png) showed one survey,
4 data and 2 resources. [After reload](evidence/after.png) all three
were zero. The earlier save was intact. This is a rollback of new
progress during an unsafe state. [Checkpoint eligibility](../../../src/flight/journeyRecord.ts#L91)
also applies to the interruption copy. The journal can show “Visit
history unavailable” in this state.

Keep an unarmed, resumable plan and persist completed rewards through
the wait. A reload must never ignite a burn without consent. If a state
cannot safely be recovered, say so on the flight screen before the player
commits time or earns progress. Allow a safe coast or explain how to
approach ignition without waiting at 1×.

**Restore while flying.** Save Earth with the Moon targeted. Start over,
target Mars and let it save. Restore the previous Earth save. The
[confirmation](evidence/restore.png) says to choose Load and warns about
paused autosave. Choose **Return to flight** instead. The old ship is
still targeting Mars. Target Earth, scan and collect. The reward appears,
but that flight is now a stale writer. Reload returned to the restored
Moon target with zero surveys. The protection against overwriting the
restored save is correct. Make **Load restored flight** the obvious exit
and keep a visible warning on any old flight that remains playable.
See [stale writer handling](../../../src/flight/flightProgress.ts#L96)
and the [restore message](../../../src/ui/flightMenu.ts#L979).

### 3. A valid first burn can lose lesson credit

Scan Earth, collect dust, open Orbit, use 10 m/s, add the burn, review it
and return to flight unarmed. Wait at 1×. Reopen the plan and execute
without editing it. Both trials reported “Burn complete · 0.000 m/s
remaining”, 7.683 km/s and 17,944 kg.

| Time back in flight | Lesson after the burn |
| --- | --- |
| [10 seconds](evidence/ten.png) | Step 3, far side raised by 35.4 km. Opening Orbit completes the lesson. |
| [20 seconds](evidence/twenty.png) | Step 2, “Dust collected”. Opening Orbit asks for a new 10 m/s burn. |

Desktop Chrome also reproduced the longer wait with normal browser
timing. [Planning again](evidence/repeat.png) started at the already
achieved 435.4 km and proposed 471.0 km. The second burn received credit.

The [lesson check](../../../src/game/tutorial.ts#L294) wants more than
45 seconds until ignition. The default plan has only about 15 seconds
of slack once flight resumes. Keeping the planner open pauses the clock.
Recognise the successfully flown lesson manoeuvre even if the player
backed out to read or skipped the comparison. Explain when a genuinely
late manoeuvre must be replanned.

**A different mistake.** Entering −10 instead of +10, adding and executing
changes the lesson to “Your flight plan” with Skip. When the lead then
followed the suggested correction, [station contact](evidence/station.png)
stopped the burn. The lesson offered Review saved burn while the flight
log advised Move clear. An immediate retry succeeded. The browser result
does not establish a faulty orbit solver. Point to Update or Clear while
the wrong burn can still be changed, and give one consistent next action
after contact.

### 4. A different flight can open without explanation

* **Guest refresh.** On the first briefing pick The Great Unknown, seed 42.
  Launch, then refresh before touching a control. [World 1](evidence/world.png)
  became [Earth](evidence/earth.png), seed 1. The same thing happened to
  a fresh Sandbox start. Pausing the distant guest flight first allowed
  it to save and correctly resume. A fresh simulated account also lost
  its selection on refresh in both engines. No existing slot was erased.
  Keep the selected start in that tab's history until a verified save
  can resume it. A new ordinary visit can still open the newest flight.
  See [entry state](../../../src/main.ts#L165), [preview rules](../../../src/flight/journey.ts#L411)
  and [coast saving](../../../src/flight/flightProgress.ts#L350).
* **Explicit Earth choice.** Save Sandbox, then as a returning simulated
  pilot open Account → First flight tutorial. [Select Exploration and
  Earth](evidence/choice.png). **Fly on my own** [reopened Sandbox](evidence/different.png)
  in Chrome and WebKit. The [account
  route](../../../src/cloud/account.ts#L249) sends that button to ordinary
  resume. Keep an explicit Earth selection distinct from Continue playing.
* **Expired sign-in.** Save a Moon target on one profile. On another,
  resume it, survey Earth and sync. Simulate expiry on the first profile,
  then choose Continue playing. Its [flight screen](evidence/stale.png)
  claimed a saved flight had resumed. There were zero cloud requests and
  zero local surveys. [Account](evidence/sync.png) disclosed that sync
  was paused. The other profile had one survey and reported up to date.
  [The sign-in notice](../../../src/flight/continueFlight.ts#L117) is
  conditional on having no device saves. Offer a clear device-only
  choice without taking away offline play.
* **Slow check.** On a clean second profile, delay the first save lookup
  and press **Continue without checking cloud saves**. It starts a new
  Earth flight. A target change followed by reconnect produced a
  [conflict](evidence/conflict.png).
  The cloud target stayed intact and reload offered a choice. Say that a
  new flight will start when no device save exists.
* **A new Earth orbit from Sandbox.** With a survey saved in Earth
  Exploration, load Sandbox in Sol. Choose Flights → Earth Return →
  Fresh orbit. The [prompt](evidence/prompt.png) explains the backup,
  but never names the change of mode. Choose Start fresh, then Back
  on the next screen. [Exploration is now active](evidence/entered.png)
  and the original Earth save still exists. Select Mars. The [new
  slot](evidence/switched.png) has no surveys. An independent storage
  read confirmed that the original Earth flight became the backup and
  the Sandbox save was unchanged. Label the action **Start Earth
  Exploration** and identify the save that will move to backup.
* **Recovery loop.** With an Earth save targeting the Moon, select Mars
  and navigate immediately to Sandbox before the verified write. The
  interruption copy targets Mars. Load Earth in Flights, then change
  the target and wait for autosave. On three ordinary entries the
  [same chooser](evidence/recover.png) returned despite choosing Continue
  and reaching revisions 2, 3 and 4. **Recover** opened the old Mars
  state and cleared the prompt. Provide an explicit way to keep the
  current revision and archive the interruption copy. A pending copy
  currently also [blocks new exit copies](../../../src/flight/flightProgress.ts#L248).
  Preserve genuine conflicts until the pilot makes an informed choice.

### 5. Controls should work where the player needs them

| Reproduction | Observed behaviour | Proposed check |
| --- | --- | --- |
| Open [touch Controls](evidence/touch.png), briefly press Pitch ↑, release. | Rotation continues with no on-screen Stop rotation. Keyboard Z damps it. The standard gamepad map also lacks this command by inspection. | Stop rotation and select a heading hold without borrowing a keyboard. Keep manual inertia. |
| Open Controls on touch. Use Recenter camera, then Frame target. | Recenter leaves the tray open. [Frame closes it](evidence/framed.png). | Keep steering available through both camera actions. |
| Click Controls on desktop and press Escape once. Hold Space. | Focus stays on the toggle. Flight is still at 1× and the engine stays at 0%. Space can toggle Controls. Three consecutive Escapes close, blur and finally pause. | One dismissal should return flight input. Preserve normal keyboard navigation for someone intentionally using a button. |
| Land on the Moon, step outside and [walk to a sample](evidence/field.png). | At 2.1 m the enabled Collect sample button worked. C left the field log at 0/4. The lead saw no visible explanation. | Match the advertised shortcut to the current context or display its replacement. |
| Launch after touchdown with Rate assist. | [The ship climbs at +3.00 m/s](evidence/climb.png) while the help says to aim for 0.5 m/s down. | Teach climb, hover and the route to orbit while going up. |

Relevant code includes [keyboard and pad maps](../../../src/core/input.ts#L6),
[touch controls](../../../src/ui/controls.ts#L4), [Escape handling](../../../src/ui/index.ts#L258),
[on-foot routing](../../../src/flight/actions.ts#L246) and
[ascent help](../../../src/ui/landing.ts#L313).

## Lower priority and open questions

* The same shared Moon approach offered **Open clean link** with
  `utm_source=example` and only an [Earth preview](evidence/tag.png) with
  `fbclid=example`.
  WebKit reproduced this. The [allowlist](../../../src/core/spot.ts#L59)
  is deliberate. Check real campaign links before promotion.
* Claude found a possible Jupiter-to-Saturn mission budget problem and a potential
  mismatch between the change in apoapsis and the height opposite a
  burn in an eccentric orbit. These were simulation findings. They need
  separate flights before changing physics or promising a fix.
* In synthetic probes, a stale
  second writer failed safely, an earned backup survived another restart,
  and a late cloud response preserved both versions. Re-importing the
  current file can still rotate a flight-only backup. A deliberately
  corrupt backup larger than 8 MB blocked saving a replacement. No
  ordinary flight was shown to produce that backup.
* BA10 verified that a device clock set ahead can leave a future date
  on a slot that continues to win [ordinary resume](../../../src/flight/continueFlight.ts#L30).
  BA14 found that the [transfer dialog](../../../src/cloud/transferDialog.ts#L146)
  can make an older guest flight current while transferring another slot.
  It labels the replacements and requires confirmation. Check whether
  the player needs to decide per slot.
* The throttle shows the commanded value even with an empty tank.
  BA5 verified zero acceleration with a 100% command. An empty-tank
  cue would help. The [subtitle setting](../../../src/ui/settings.ts#L20)
  has no current dialogue to control.
* The earlier clear-view measurement applies to the sampled flight
  frames. [Short landscape](../flight-polish/evidence/short-powered.png)
  leaves very little room for shield and fuel readings. The sample
  does not establish an overlap. On the [Earth Return frame](../flight-polish/evidence/return.png)
  the distance to the decision limit at the shown rate is about 16
  seconds. Check how long an uncoached player has to read the options.
  A documented resume from Pause, a destructive unpowered fall
  after Cut and sound requiring a gesture after focus loss are design
  choices. None establishes a simulation failure.

## How this was checked

The lead used the bundled candidate on Boat with isolated guest profiles,
desktop Chrome and Linux WebKit, software WebGL2 and touch emulation.
The lesson delay was first reproduced in real time, then compared at
10 and 20 seconds with the project's [test clock](../../../tests/lunar/clock.ts).
Long transfers also used that clock. It advances animation timestamps
while the game's flight computer and physics run. Fuel, rewards and ship
position came from the game. The [storage helper](../../../tests/e2e/flightStorage.ts)
read browser saves independently of the on-screen descriptions.

The account journeys used a local host, isolated storage and the project's
simulated identity provider. No production players or saves were involved.
Real Clerk expiry, Dev registration, physical controllers, native Apple
hardware, real audio and an uncoached playtest remain open. The review
changed no game code and deployed nothing. The earlier test suite
includes [preservation on restart](../../../tests/e2e/m4-flight.spec.ts#L46).
It does not establish whether the mode change is clear to a player.
