# Shared interfaces v1

[world.ts](src/core/contracts/world.ts), [measurement.ts](src/core/contracts/measurement.ts)
and [runtime.ts](src/core/contracts/runtime.ts)
are normative for M0–M2. Import types from src/core/contracts. The lead owns
these files. For changes propose units, consumers, migration and tests first.
Only the named public exports may cross streams. The composition root injects
dependencies. Use typed fixtures while implementations are in progress.

## Coordinates and precision

- SI metres, kg, seconds since J2000.0 TDB, kelvin, pascals and radians.
  Vertical FOV uses degrees. Specific energy is J/kg. Use authoritative
  GM in m³/s², mass for information and mass ratios. Relative orbits use
  parent.mu + child.mu. The ship is a test particle. Rings use centre
  radii. Colour is packed sRGB 0xRRGGBB. Density at zero height is kg/m³.
  Atmosphere.top is the explicit cut-off altitude in metres.
- Right-handed J2000 ecliptic axes, +X equinox, +Z north. Transform published
  equatorial or Laplace-plane elements first. Use Rz(node) Rx(inclination)
  Rz(argument). Unit quaternions xyzw map local to parent. Camera and ship
  look down local −Z with +Y up and +X right. Angular velocity is body-local.
- W1 bodyRotation maps body +Z to Body.pole, the unit axis in the northern
  ecliptic hemisphere. At zero angle +X maps to the normalized projection
  of ecliptic +X onto the body's equator. Project +Y instead if that length
  is below 1e−8. Complete the right-handed basis, rotate about the pole by
  primeMeridian + spinRate × time. Convert source meridians to this reference.
  Signed rad/s gives retrograde rotation with negative sign, zero for static.
  W2, W4 and the root use this same function for rendering and surface state.
- Frame axes remain inertially parallel. W4 owns one stable ephemeris tree
  per system, a second for presentation and a third for prediction. Each owns a
  zero root 'galaxy', stellar offset from Sol, planets and moons. Each
  GravitySource.frame.id equals body.id. Ephemeris.frame resolves only in
  that tree. Dispose on system change. The ship and path points use body IDs.
  W1 owns short-lived 'local/<body>/<index>' surface origins with spin
  velocity, attached below a body while a ground tile is active. Rotate
  tangent axes only after translation. Never put tile IDs in saved states.
- W1 relativeState sums offsets up to, excluding, the lowest common ancestor
  and rejects disconnected or cyclic trees. Never subtract two absolute
  galactic coordinates for local distances. W2 owns its 1 km cached-origin
  rebase and always sends camera-relative floats to the GPU. Reset motion
  history on frame discontinuity. Simulation and numerical job data remain
  JS numbers or Float64Array. Rapier only supplies local contact impulses.

## Tick, trial and render

1. W1 uses a fixed 1/60 s wall tick. At most eight ticks per callback.
   Drop excess whole ticks, keep the fractional part, report dropped time.
   On hiding, reset elapsed time and backlog. On return start a new baseline.
   Alpha = remaining wall time × 60 in [0,1). Warp affects simulation only.
   Ordinary play opts into `LoopCallbacks.betweenFrames`. If a native
   animation callback is 50 ms late, this services physics, input, audio
   and instruments on the same clock until the display returns or the
   last frame is one second old. At that limit suspend service. On return
   apply the ordinary eight-step cap and report dropped ticks. A late
   frame cannot count a timer interval twice. Only an animation callback
   can draw. Manual ticks, standby and the device test do not use this timer.
2. The root retains previous/current simulation states. Limit the requested
   duration to the next burn, and to 1× for active propulsion. Pilot.plan
   freezes propulsion inputs and never mutates the ship. W4 may sample
   accelerationAt repeatedly at any elapsed time in the trial. Advance
   writes translation only up to the first event. Commit attitude and fuel
   exactly once via Pilot.commit for StepResult.seconds. Advance absolute
   time with compensated summation, change frame and sample the sim tree.
   On an approach, SOI, atmosphere, surface or burn boundary, discard unused
   warp time and show a drop to 1×. Do not catch up that remainder. A zero
   interval requires an event and consumes no fuel. The event must change
   state so that a second zero interval is impossible. A changed frameId
   denotes an SOI crossing. The root owns the burn boundary. No retry loop.
3. The root computes renderTime = previous.time + alpha × (current.time −
   previous.time). Stamp Dynamics.presentation at renderTime. Re-express both
   ship endpoints in one body frame at their respective epochs, interpolate
   translation using cubic Hermite with the endpoint velocities, and slerp
   attitude. Sample a coast analytically if curvature at high warp would
   defeat this interpolation. Reset both snapshots on a jump.
   Renderer.draw gets this presentation Session with flight.time = renderTime,
   the matching camera, and sources from the presentation tree. Use that
   time for WorldVisual.update, spin and lighting. realSeconds is wall delta.
   Never stamp simulation objects for presentation. HUD and audio read the
   presentation session. Gameplay sees tick state.
4. Numerical state and scratch outputs are distinct. Reuse objects in hot
   paths. Compute predictions from copies on demand. Debug samples are
   bounded and off the hot path. Dispose all subsystem resources. On device
   loss the renderer resolves lost with a reason. The root restarts graphics
   from current state or presents recovery instructions.

Finite positive q and mu. For e = 1 advance Barker's variable at sqrt(mu/(2 q³)).
For e > 1 use q/(e−1) as the positive magnitude of a for mean motion. Never
wrap unbound anomalies. Check matched periapsis passage across e = 1.
Burn components in m/s use the pre-burn velocity unit v, angular momentum
unit h, and v × h in the dominant body's frame at the node time. Reject an
undefined basis. Use an ordered list of manoeuvres. Null marks unbound
apoapsis or period, or no target.

## Public entry points

| Owner | Named exports                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W1    | createLoop(callbacks: LoopCallbacks): Loop, relativeState(from: Frame, to: Frame, out: State): void giving from minus to, bodyRotation(body: Body, time: number, out: Quaternion): void, createRandom(seed: number): Random, createInput(canvas: HTMLCanvasElement, dispatch: Dispatch, settings: Settings): Input, createJobs(makeWorker: WorkerFactory): JobPool, serveJobs (worker only), defaultSettings, readSettings, writeSettings (A003) |
| W2    | createRenderer(canvas: HTMLCanvasElement, worlds?: WorldFactory&lt;Object3D&gt;, debris?: { belt: Belt, random: Random }): Promise&lt;Renderer&gt;. Object3D is from three/webgpu. Omit factory for an empty scene.                                                                                                                                                                                                                              |
| W3    | solarSystem(): StarSystem, createUniverse(random: Random, jobs: JobPool): Universe, starsJob: JobHandler (worker only)                                                                                                                                                                                                                                                                                                                           |
| W4    | propagate(orbit: Elements, mu: number, time: number, out: State): void, describe(state: State, mu: number, out: Orbit): void, createEphemeris(system: StarSystem): Ephemeris, createOrbitStepper(system: StarSystem, surface: Surface): OrbitStepper, createDynamics(system: StarSystem, surface: Surface): Dynamics                                                                                                                             |
| W5    | createWorldFactory: CreateWorldFactory&lt;Object3D&gt;, surface: Surface, terrainJob: JobHandler (worker only). W2 places and rotates the root. Camera and sun direction arrive in unscaled body axes.                                                                                                                                                                                                                                           |
| W6    | createPilot(): Pilot, createShip(frameId: string, initial: State): Ship                                                                                                                                                                                                                                                                                                                                                                          |
| W7    | createProgression(mode: Mode, seed: number, saved?: Journal): Progression, createSaveStore(): SaveStore                                                                                                                                                                                                                                                                                                                                          |
| W8    | createHud(root: HTMLElement, dispatch: Dispatch): Hud                                                                                                                                                                                                                                                                                                                                                                                            |
| W9    | createAudio(random: Random): CockpitAudio                                                                                                                                                                                                                                                                                                                                                                                                        |
| W10   | mountDeviceTest: MountDeviceTest&lt;HTMLElement&gt;. Test public exports and browser controls. Only the opt-in self-test uses a lazy production diagnostics module.                                                                                                                                                                                                                                                                              |

## Jobs, data and trust

The root injects worker factories. Module-worker entries connect W3 stars and
W5 terrain JobHandlers with W1 messaging. Copy params on submission, transfer
the fresh private result buffer once, never transfer shared. Shared slots
have a single writer with atomic ready flags. An abort rejects and retires
the slot until acknowledged. Handle errors and unavailable shared memory.
Use DOM or WebWorker library declarations for AbortSignal.

Use uint32 seeds, one explicit random tree and independent stable keys.
Identity and serialized fields use integer operations, +, −, ×, ÷, sqrt
or a specified deterministic approximation. No engine-dependent math at
branch or rounding boundaries. Canonical bytes must match across browsers.
Stable IDs include sun, earth and moon. Floor signed 10 ly cells from Sol,
9,460,730,472,580,800 metres per ly. Stream real data within 100 ly.

Only the composition root applies actions. Expose deep borrowed state.
Fuel and dry mass use kg. Scale multiplies backing resolution. Heat, hull,
scan and volume use [0,1]. W1 persists settings separately. Bind only known
action names to validated KeyboardEvent.code strings. Clear on blur, suppress
flight keys during text input, unlock audio on gesture. Use textContent,
never HTML, for user and catalogue text. Normalize names to NFC, 1–48
letters, digits, spaces, apostrophes, periods or hyphens. Validate saves
including generator version before creating progression. Cache separately.

## Boundaries for later review

M3–M8 signatures are previews. Before more dependent implementations, approve
the detailed changes for contact mass, attitude, drag, heating and damage,
autopilot and multiple-node UI, binary barycentres, additional
upgrade effects, save migrations and advanced diagnostics.
No feature is removed by staging these reviews.

## Opt-in device measurement

The root lazily imports W10 diagnostics only for `?selftest`. Its adapter
exposes `read(): Session`, `metrics(): FrameSample`, restricted public dispatch and
`onFrame(callback: (stats: FrameSample) => void): () => void`. Samples are borrowed
counters for the current frame, including timings, LOD events and validity.
Use the same flight code in a fresh memory-only Sandbox with deterministic
start and input replay selected by the root. Never open player storage or
provide a privileged state setter. W10 consumes public controls and read-only
samples. See tasks/w10/MEASUREMENTS.md for pass conditions.

A003 provides the typed adapter ahead of device implementation.
W10 exports mountDeviceTest(root: HTMLElement, adapter: DeviceAdapter):
DeviceTest with dispose(). The root owns scenarioVersion and deterministic
replay controls begin(scenario): Promise<void> and end(): void, restricted
to high, low, heap, terrain and native in tasks/w10/MEASUREMENTS.md.
FrameSample refines Stats with frame and gpuFrame indices, timestampMs,
simulationMs, submissionMs, synchronousMs, gpuMs, gpuDisjoint, heapBytes,
terrainCrossing, terrainLevel, terrainMaxLevel, terrainDirection, phase,
loopIndex, routeComplete, valid, backend, width and height. Pass the
exact build sha, startupMs, startupBytes and cold flag as adapter fields.
Read-only applies to state and counters. Dispatch uses public controls only.
There is no mutation interface for the starting state.

### A003 · Diagnostic counters

The exact adapter in src/core/contracts/measurement.ts refines Stats. W10
exports mountDeviceTest: MountDeviceTest<HTMLElement> from src/diagnostics/index.ts.
The root takes one cold navigation reading before importing diagnostics.
Set cold=false if response timing data is incomplete, a resource came from
cache, the page resumed, or the tab was hidden. Use -1 for unavailable
numeric samples. Units are milliseconds, physical pixels and bytes.
timestampMs is the unmodified requestAnimationFrame callback timestamp. simulationMs includes
all ticks for the frame. submissionMs is CPU time spent in Renderer.draw,
and synchronousMs covers the entire synchronous frame. gpuFrame identifies
the delayed timestamp result, never count a duplicate. Negative gpuFrame
means no result, and gpuDisjoint invalidates the pass. terrainCrossing marks
a committed LOD change. routeComplete signals the full scripted traverse.
valid=false for loss, a discontinuity or a replay error. W10 additionally
watches visibility, dimensions, navigation, long tasks and owner aborts.

Only the root chooses states. begin() is a closed scenario selector, with
no arguments for position, inventory, seed or storage. end() stops the
replay, restores normal sizing and discards test inputs. These functions
exist only on the isolated test page. No test messages on window or DOM
events. Export only the permitted aggregate fields. Record actual capabilities
and mark unfinished scenarios unavailable. A probe-only measurement
library may land independently ahead of the loader and full flight route.

### A003 · Flight controls and jobs

W1 owns createInput, defaultSettings(): Settings, readSettings(): Settings
and writeSettings(settings: Settings): boolean. defaultSettings never opens
storage. Keep the optional player store independent of all SaveStore calls.
Bindings map action names to unique KeyboardEvent.code strings. The initial
layout is pitchUp W, pitchDown S, yawLeft A, yawRight D, rollLeft Q,
rollRight E, strafeLeft J, strafeRight L, liftUp I, liftDown K, forward U,
backward O, thrust Space (momentary main engine), cut X, holdDamp Z,
holdPrograde P, holdRetrograde R, holdTarget T, scan F, orbit M, system N,
galaxy G, view V, recenter Digit0, settings Comma, pause Escape, debug
Backquote, slower BracketLeft and faster BracketRight. Rebindings use
the same closed keys.
Roll left, pitch up and yaw left are positive about local +Z, +X and +Y.
Positive strafe, lift and surge point right, up and forward. Never interpret
a held key as a repeat toggle. Overlay panels intercept their own close keys.
The root merges momentary Input.read axes with touch and throttle controls
from Dispatch, saturating once. Input dispatches actions for toggles. The
root interprets repeated panel requests as close, cycles cockpit and chase
on cycleView and applies slower/faster through [1, 2, 5, 10, 100, 1000,
10000, 100000], clamping at the ends. Bind view to cycleView. Absolute view
and warp actions remain available to the HUD. Single letters denote codes
KeyW etc. Use holdManual KeyH, execute Enter, collect KeyC and capture KeyB.
Cut dispatches abortBurn, then control throttle 0, and releases momentary
thrust, so it stops a planned burn and takes over from the autopilot. The Cut
key works from any focused flight button and before any other use of the same
key, including Escape. Text fields, lists and dialogs keep theirs, and a
focused button keeps Space and Enter. On-screen steering never takes focus
from the flight when pressed. Execute runs only in Orbit, as a press of
Execute next burn. Buttons, lists, sliders and summaries there pass the key
on, except Enter, Space and the keys that they use to move or to pick by number
or name. The burn list keeps every letter in its items' names. Escape always
closes Orbit. Execute on Escape works by its button only. Number fields, lesson
notes and other dialogs keep every key. In flight it names the next step.
A quick tap on a steering or Thrust button lasts at least 100 ms, and a
walking step 150 ms, the same as one switch press. A longer hold ends with
the finger. Cut, pause, menus, a cancelled pointer, lost focus, a firm landing
and new key bindings end it at once. Under surface controls or within 5 km of the ground a tap gets
no such pulse, because a kick upward can return faster than the gear's 2 m/s
limit. Thrust then reads **Hold to thrust** for a moment.
While Level, Rate, Approach, To orbit or an Autopilot descent flies the ship,
or Manual carries it on a set throttle, a press on thrust takes over only
after 100 ms. The Thrust button, the bound key and the right trigger share
this rule (`createGate` in core/takeover). Near the ground it also covers any
other autopilot program or guided burn. A shorter tap changes nothing. Cut, a
release, lost focus, pause, touchdown and a mode chosen by the pilot drop a
press that still waits. Looking around, steering and a computer that lets go or
hands over by itself do not. With nothing to protect, thrust starts at once.
Cut never waits. A switch press on Thrust changes nothing under the rule and
says what still flies, as in **Level stays on**. In Rate with a speed set it
reads **Rate on, use Zero rates** and brings that button into view, for as long
as the button is there. It never advises Cut. `createActions.helm()` says who flies, and counts the pilot's own
orders.
Every Cut (tray, landing panel, key, pad, switch or second finger) also calls
`cut()` of createInput. A held key, trigger or button then stays off until it is
released and pressed again. A firm landing and Launch do the same. A bounce does
not, because a pilot who holds thrust through it wants to climb away. While
the gear settles the tray is off, except for a button already held and its
opposite, so that the pilot can still let go or cut. Cut
on the tray and on the landing panel act on contact, once per press. Letting go
of one of two holds leaves the other firing. Beside a focused flight button or
slider the pad still cuts, and its other buttons stay off.
A steering key tapped between
two reads still counts in the next one. A hold binding dispatches its named
hold. In flight, look adjusts yaw and pitch in radians, independent of ship
attitude. The Recenter camera button, its binding and a canvas double-click
send recenter. Clear the offsets and Frame target bearing, retaining the
current view, target, flight controls and pause state.

Advice to cut the engine or disengage must be safe where it shows. Execute and
Engage say **Cut landing controls before …** only in orbit, or with half a minute
of climb left above the terrain and air, and never during To orbit. Otherwise
they name the way up. Autopilot refuses a burn while it steers a
descent, hover or climb. Any other accepted edit still takes the ship back. While
an Autopilot descent or climb flies, `autopilotFirst` names the wait or the
choice that keeps the engine on. The open landing panel shows refusals sent
through `actions.refuse`. Pace returns to 1× on the tick that ends settling.

**Controls → Stop rotation** requests damping. **Holds** also offers
Manual, Prograde, Retrograde and Face target. On a standard pad use the
left trigger for damping, the left stick click for Manual, D-pad right
and left for Prograde and Retrograde, and the right stick click to face
the target. Respect the active deck, pause and landing assist before
applying an orbital hold. Frame releases held axes and leaves the tray
open. Escape closes Holds first, then the tray and restores canvas focus,
unless the pilot has mapped Cut to it. The momentary keys are disabled, with
the reason in their description, while the gear holds the ship down.
In orbit South scans and Back / Select (button 8) collects dust. On
foot, D-pad down samples or boards. The Collect binding requests the
current field sample even with Shift held for brisk walking. Ignore
pad flight axes and holds while walking, including while a menu covers
the walk. Require neutral before returning to flight controls. When a
manual landing has nonzero trim, Stop rotation selects Level if the
landing controller can fly. It leaves the pilot's throttle in place.

JobPool.submit sends a Job and receives {id, result: Float64Array} or
{id, error: string} from one handler per Worker. W1 exports
serveJobs(handler: JobHandler): void from src/core/jobs.worker.ts for use in
dedicated module worker entries. These entries import terrainJob and starsJob
from src/planet/terrain.worker.ts and src/universe/stars.worker.ts respectively. Do not import
browser or renderer code in a worker. The caller supplies a uint32 seed.
SAB word 0 is the Int32 ready flag at offset 0, payload starts at offset 8,
Float64 aligned. The writer stores 1 with Atomics.store only after filling
the buffer. The handler is the sole writer, returning the shared payload
view. serveJobs posts it as {id, result} without transfer. The caller owns
the zeroed SAB. Do not recycle before a response or worker termination.
The lead owns src/workers/{terrain,stars}.worker.ts entry modules. Each
imports serveJobs and its handler and calls serveJobs(handler) exactly once.
Do not re-export worker endpoints through browser indices.

### A003 · Staged flight and journal transactions

W6 Pilot.plan receives one shared propellant pool. engineLevel is an integer
0–3 and node is the next planned burn. The root starts or cancels execution,
supplies the normalized inertial targetDirection in parallel frame axes
(or zero when unavailable). During execution use burn direction. The root
limits throttle to residual delta-v. The pilot never fires merely because a
future node exists. Terminal guidance, contact and drag remain separate gates.

W7 advances scan and cooldown by unpaused realSeconds. A second scan toggles
cancel. Pause, missing target, change of target or range loss cancels without
reward. A first discovery is keyed by stable full body ID, and sampled IDs in
Journal prevent repeated collection. Keep Sol IDs fixed. Validate stored fuel,
time, IDs, names, progression and strictly ordered finite node times before
use. Save.version and generatorVersion start at 1. SaveStore.load returns
null only for no save. Surface incompatible versions and I/O errors to the
root. Do not delete the player's snapshot during recovery. An accepted rename
or purchase updates the journal synchronously. All upgrades are capped at 3.
Sandbox starts with all upgrades and a separate optional cheat menu.

A jump is a two-phase operation. The root resolves a different known star,
prepares its system and safe orbit, then calls Progression.act once with a
current Flight. W7 rejects unavailable drive, cooldown, invalid destination,
insufficient fuel or unsafe state without cost. For an accepted jump only,
return Outcome.jump, apply its 60 / level second cooldown to the journal
and cancel scans. Charge 500 / level kg from the shared pool in the root
once, synchronously adopt the prepared system, call Pilot.refresh, clear
nodes and target, reset presentation and return to 1×. Do not autosave
until these operations finish. No physics between jumps is bypassed.

### M2 clarifications after A001

The Sol StarSystem contains one parentless luminous Body. Its id equals
star.id ('sun'), orbit is null, kind is star, and its SOI is positive
Infinity (runtime only). Every massive object in a system has a Body.
All planets and moons follow their parents in bodies. W3 supplies Sol.belt
with limits, central body and RMS inclination in radians. W2 owns instanced
tracers and accepts an optional third createRenderer argument
{ belt: Belt, random: Random } from the root, derived once with
random.fork('belt/' + system.star.id). Keep orbital motion in simulation
time and evaluate the tracers relative to the central body. A belt is never
a single massive collision object. W10 verifies the Earth Greenwich ray
at J2000 and a flipped-pole orientation against independent reference data.
Validate a belt's parentId against bodies before accepting the system and
reject unknown parents. Prepare the new belt's renderer on the replacement
canvas before committing a jump. Guard the preparation with a generation ID.
On failure, rejection or supersession, release the temporary renderer, its preparation jobs,
canvas, handlers and all system resources even after an asynchronous return.
Leave the old flight and controls intact. On acceptance detach old listeners,
dispose Input, clear all held controls, swap canvases, attach resize and loss
handlers and createInput with the current settings. Do not restore pointer lock without a fresh gesture. Restore focus to the
new canvas. Dispose the old renderer and system only after a successful swap.
Implementation reviews check for mutable aliasing of borrowed records.

A003 freezes inputs for W6 pilot (excluding node execution and autopilot),
W7 survey, W8 flight HUD, W9 mix and W10 measurement collection. The
remaining M3–M8 interfaces await their detailed reviews. W9 treats chase
and photo as external views. Without atmosphere they carry no engine or
environment sound. Allow music and UI cues. W8 uses the public read-only
Session, dispatches Action and leaves all simulation mutation to the root.

### Replay sequence

W10 subscribes before beginning a pass. begin resolves after the isolated
world and prerequisites are ready and before the first warmup frame. Reject
on missing scene, concurrent begin or unsupported mode. Automated passes
suppress input and W10 dispatch. W10 may dispatch public actions only in
native manual mode or while idle. The root sets phase=warmup during the
15 s lead-in, then measure at the route's first tick. Each begin is one
pass. W10 requests three separate High, Low and terrain passes. Within
a heap pass loopIndex advances from 0 through 9 without reset. Else use 0.
The last measured frame has routeComplete=true only after all transitions
and required workload. Use drain for pending GPU samples with original
frame IDs. Keep increasing frame IDs until end, which cancels any pending
begin. Missing telemetry is still unknown after drain. When measuring
terrain, terrainLevel and terrainMaxLevel cover 0 through maximum at the
camera's ground point, or −1 if unavailable. Mark every tile level crossing
with terrainDirection +1 for descent and −1 for ascent, 0 otherwise.
Reject jumps over levels, missing transitions and inconsistent directions.

### Integration sequencing

One active assignment per stream. W1 clock precedes controls then jobs.
W2 empty precedes viewport then vehicle. W4 conics precedes ephemeris,
then ship dynamics. W10 host precedes metrics then device. Resolve
boundary conditions once per step. An SOI switch changes the ship's frame
and sets reason=approach. For atmosphere and approach the root changes
warp to 1 and disables rails. W4 must not retrigger on the same side of the
boundary at 1×. On contact the root enters landed/contact resolution and
does not reissue the same free-flight request. Reason thrust describes an
active force. Only the root owns planned burn timing.

## A006 · Navigation and presentation

The lead may import W4 createEphemeris from src/physics/ephemeris.ts for the
M1 10 m to 1 AU return test. Normal play uses the W4 index for createEphemeris
and createOrbitStepper. The latter
returns the OrbitStepper subset of Dynamics. Its presentation tree is never
used for prediction. Keep createDynamics for the full predictor. Before
that arrives, trajectory stays null and the burn planner stays unavailable.

- Use a non-rotating frame centred on primary p. With ship position r and
  body positions r_k relative to p at the same trial epoch, gravity is
  `−μ_p r/|r|³ + Σ_k μ_k [(r_k − r)/|r_k − r|³ − r_k/|r_k|³]`.
  Include every other massive body once, in system order. Use the simulation
  ephemerides, including the indirect term even for moons with no modelled
  reflex motion. Resolve position and velocity continuously at frame changes.
  The acceleration need not be continuous because our prescribed conics
  omit perturbations on the bodies. This limitation is visible in flight
  model notes. Test energy on a single-primary numerical oracle.
- W6 Pilot.plan computes cutoffSeconds from the frozen profile, including
  any change in flow after the end of a torque pulse. It must expose the
  shared pool's exhaustion time even when that lies beyond the request.
  An empty tank gives 0 and active=false. Without depletion use positive
  Infinity or omit the property. For nonnegative finite elapsed seconds,
  accelerationAt must write exactly zero at and after depletion and while
  inactive. W4 may sample either side. Before mutating state, W4 rejects
  NaN, negative cutoffs and an active profile with a zero cutoff with
  RangeError. W6 migrates its A003 private cutoff in the follow-up card
  before root integration. Non-depleting analytic test profiles may omit it.
- When propulsion has a finite cutoffSeconds inside a trial, split force
  integration there. Use one-sided acceleration limits, or interior stages.
  Do not give a last-stage value at cutoff weight over the powered interval.
  An omitted cutoff means a continuous profile. Only Pilot.commit debits fuel.
- Set allowRails only while coasting at warp ≥1,000. A true value permits
  but never forces analytic motion. Keep numeric force evaluation for thrust,
  atmospheric flight and near encounters. With allowRails=false, always use
  numerical integration. At warp=1, never repeat an approach boundary where
  there was no transition. No silent ship teleport or skipped impact.
- M2 integrates without aerodynamic forces and ends free flight at a surface
  contact. M4 adds atmosphere, heating and full rigid-body landing. Label
  previews accordingly. Pick the first crossing within a trial, including
  enter/exit during one long accelerated tick. Transform both state vectors
  at the accepted instant, preserving inertial position and velocity.
- Map predictions use patched conics on a third tree. No prediction call
  may change a presentation frame, a running trajectory or simulation time.
  Points are labelled with local frame and absolute time. At an SOI change
  include endpoints at the same time in both frames. Mark closest approach
  to the requested target by centre distance. Null when it is unavailable.
  Apply manoeuvres in order, using the pre-burn orthonormal frame at each.
  Never apply any prediction impulse to the flight. Raise RangeError for
  singular bases, non-finite nodes or nodes not in strict future order.
- Input look is a delta. Positive yaw turns left, positive pitch up.
  Accumulate yaw modulo a full turn, pitch limited to ±89°. Clear the
  offsets on view change. A settings patch replaces only specified keys.
  A bindings patch supplies a replacement mapping completed from defaults.
  Swapping two assigned codes is the resolution for conflicts. Provide a
  reset to defaults. Do not leave the previous key pressed after a change.

### Native test isolation

The adapter accepts DeviceAction only. The root also checks at runtime and
discards new, load, save and jump actions from every source in the test.
Explain blocked actions to the owner during the manual flight.
Settings changes never escape this in-memory flight. Reject any pending
begin with AbortError when end is called. During native manual testing use
phase=measure and routeComplete=false throughout. W10 records the owner
confirmation separately. Native results cannot replace
scripted ones. On all other runs use a 60 Hz simulation tick schedule.
Reject dropped ticks during an automated run. Keep increasing frame indices
for the entire pass even if two frames bracket the same tick. Count a
terrain crossing at the ground point only, level 0 coarsest. Outside the
terrain route set both levels to −1, direction 0 and crossing false.

The heap route runs High at 2560×1440. Repeated scans complete as ordinary
requests with no duplicate reward, or are rejected by gameplay as already
recorded. Do not clear the journal to induce a new reward. The root supplies
the same inputs each loop. An interrupted or incomplete workload cannot pass.
Use numeric Stats keys tickIndex (completed fixed ticks since begin, 0 on
first warmup frame, unchanged on zero-step frames, final count after catch-up)
and droppedSeconds
(per pass). A measured failure such as a >50 ms interval remains a failure
when dropped ticks also invalidate route completion. Absent evidence stays unknown. All automated replay inputs use
60 Hz fixed wall ticks, with 1× warp throughout version 1. Begin the J2000
orbit over the illuminated hemisphere, 400 km above Earth.

## I111 · Orbital flight

The first playable build uses the planning interfaces in
src/core/contracts/planning.ts. Forecasts take a snapshot. Later requests
supersede earlier ones. Execution belongs to the live controller. A plan
alone cannot debit fuel. Ignition and cutoff consume only accepted time.
A positive partial step with StepResult.rails set must be interpolated
along its accepted analytic arc. The displayed policy can already be back
at 1×. The navigation display and step replay therefore have separate
sources. Unit vectors and velocities remain in parent-relative SI doubles.

The ordinary flight can reuse an unchanged paused image. Every measured
route submits every sample. After drawing, fixed-size tests must match
the requested physical canvas dimensions. Ordinary flight may reduce the
backing resolution and reports this in settings. The orbital composition
provides a star worker only. Voyage types describe future consumers and
do not enable archive writes, travel or a terrain worker in this build.

## I111 hosted capabilities

The root path opens flight. The isolated graphics and self-test routes
are preserved. The host serves the immutable output corresponding to the
embedded build ID. The graphics probe additionally compares every released
file. Neither an available Galaxy key binding nor a stars worker file
establishes a live star feed. The assembly uses C109 audio and no archive,
contact runtime or galaxy action. The release record adds no runtime API.

## Earth return in the game

Flights asks the live source for a paused publication. Preparation is
cancellable. The ticket is valid once, for the same source, root and
publication. Reject stale claims before leaving orbit. The verified map,
coast and star payloads travel with that claim. The receiving display owns
its dedicated workers and retires them with the flight. The orbital renderer
supports an optional `pumpHiddenEarth()` for staged uploads. Returning
false leaves the current allowance untouched. True or a promise consumes
one capped opportunity. The promise signals validation settlement, while
the owner's status determines success. A consumed slice yields a browser
task before continuing. Poll at 16 ms when validation stalls or the queue
has nothing to do. Cancellation and the startup deadline stay in force.

The mapped Earth reserves three textures for orbital optics when its maps
arrive. Both shells keep their materials when the verified detail packet
arrives. The optional fetch still waits two animation frames after flight
activation. Until then, and throughout fallback, the mix stays at zero.
`reservedMaps` counts the three unfilled textures separately from live
`maps`. Admission counts their storage and checks upload versions on fill.

The flight keeps SI state and 60 Hz ticks. Fast assist batches bounded ticks
and stops at each pilot decision. Each published picture supplies the camera,
instruments, sound and `window.readReturn()`. The last visible page can lag
the committed guide during a draw. Never infer the final bill from a stale
picture. Land switches to local contact. Depart preserves body state, mass,
time and real gear reaction through the 5 m air handoff. The subsequent
ascent stops for input at 60 ticks. Hover ends after 1,800 ticks total.
The unpowered alternative ends at 60. The sunset view withdraws the
publication and re-stages the same ship on exit. Only its preview clock moves.

Restart, Return to menu and Fresh orbit keep the pathname and unrelated
query options, including during transfer recovery. The restart helper
carries `flightStarted` through reload so the briefing check recognises
the active flight. Earth Return sends `#fresh-orbit` together with
`history.state.earthRestart`. Only this pair skips ordinary resume and
consumes a valid shared location so that Sol starts with launch history.
Startup consumes the one-use confirmation. A copied fragment alone
follows normal entry.
On `/play`, a confirmed restart leaves a plain Earth request in
`pendingStart`. Removing `#flights` or `#fresh-orbit` keeps that request.
After Stay in orbit or Restart, reopening checks the Earth slot again.
The request cannot reopen the descent planner or authorise replacement.
Once flight is active at `/play`, startup sets
`flightStarted` again. The original Railway address also accepts `/`,
where ordinary resume is disabled. A query can select the game at the
public root.

Hold the descent decision until the pilot chooses. Show the estimated
time to 830 m using pad clearance and vertical speed. Wait releases the
hold. A pause stops the clock and refreshes the estimate before Resume.

### Ordinary flight near a surface

The frozen orbit claim selects a 4096 or 8192 map set. Acquisition, texture
loans and rendering use that same width throughout the return. Outside
Earth Return, flightGround(seed) supplies body-fixed heights for both the
renderer and flightSurface(seed). The latter supplies a conservative
relief bound to flight and prediction. Near terrain both check intermediate
points along the rotating surface. A finite sample can miss very thin
tangencies. Retire the previous terrain visit before changing bodies.
Stop the viewport before disposing the common terrain queue.

## M5 · The playable galaxy

- The atlas route owns its voyage and each live request. `AtlasSample.seed`
  and `.time` are the paused voyage's seed and TDB seconds. Optional
  `inspect(id, signal)` resolves a verified `AtlasInspection` with a
  destination and a system when available. Replacing the atlas invalidates
  requests. Inspecting never submits a jump. Travel always uses the real
  quote and revalidates the destination.
- `Voyage.canVisit(star)` tests a star issued by that voyage against the
  same primary rules as system generation. The optional `AtlasSample.canVisit`
  lets the list filter stars without generating systems. A preview with
  `JumpQuote.preparation` requires `AtlasSample.prepareJump(id)` on review.
  This rechecks the destination and departure conditions, sets the return
  to flight to 1× and obtains a fresh quote. The atlas stays paused.
  Only a confirmed, revalidated jump can debit fuel.
  `JumpQuote.freeService` is true for Sandbox, where the pilot can refuel
  after the jump. In a paid flight to a star other than Sol, warn before
  spending the last affordable fare. Compare the unrounded fuel left to
  a second jump at the current fitted cost.
- `AtlasQuery` accepts `{kind:'binaries'}` for a bounded, lazy sample of
  generated addresses with two stars. `profile(dialog)` in
  `src/ui/atlas/profile.ts` returns `open(sample,id)`, `close()` and
  `dispose()`. The nested detail view can preview orbits without advancing
  the ship. Generated estimates remain distinct from measurements.
- The galaxy texture is computed off the main thread from the same
  population model as the sky. `galaxyChart(seed,signal)` in
  `src/universe/galaxyChart.ts` resolves `{width,span,pixels}`. A square
  of width pixels covers span light-years around the Galactic centre with
  +u right, +v up, Sol left of centre, top row first and RGBA sRGB bytes.
  `plot(canvas,view,schedule)` redraws on completion. Its methods are
  `draw(points,here,selected,survey,seed)`, `hit` and `dispose`.
  The texture represents diffuse light. Only real catalogue and generated
  entries are selectable.
- Some generated non-home systems have a widely separated companion.
  `StarSystem.star` identifies the original address and barycentre.
  `companions[0]` has suffix `/binary/b`. A matching star body is appended
  with a primary-relative orbit under combined GM. Existing planets and
  moons keep their original IDs, masses and orbits. The sky uses the
  observer's actual position, stars move around the barycentre, and game
  flight and forecasts share the same moving gravity sources. Primary
  lighting is the approximation for widely separated systems. There is
  no independent jump to the secondary or implicit change to the HYG data.
- The atlas merges the authenticated voyage home with visited system
  addresses. This is a read-only view, including for old saves that
  recorded only the starting planet. The initial system gets no separate
  arrival event. The drive quotes and rechecks fuel, level, eligibility,
  departure time and cooldown before the new flight takes ownership.
  Cooldown counts unpaused real seconds, independent of warp.

## M6 · Guided campaigns and a pilot-controlled Moon course

- W1 reads the committed session for W7's existing campaignHint immediately
  before entering Flights and checks it again on display. The argument home
  is voyage.home. Sol and The Great Unknown can offer advice. Sandbox keeps
  its free services. The W8 export createSurveyGuidance(host, returnTo) in
  src/ui/surveyGuidance retains I205's update(hint | null, note?) and dispose().
  A suggestion cannot spend, navigate, mutate a journal or resume a flight.
- W3 extends the AtlasQuery discriminant with surveys, using the same
  browse result and ownership contract as binaries. It suggests primaries
  by checking their actual insertion and the current survey record. Only
  the unchanged fresh quote and confirmed jump can authorize travel.
- W4 exports lunarPlan(session: Session) from src/physics/lunarPlan.ts.
  The optional result is { title: string, detail: string, burn?: Burn } or
  null. Burn.time is absolute TDB seconds. W6 presents the suggestion on
  demand inside Orbit and may populate a clean draft at the pilot's request.
  Forecast, burn commitment, arming and propellant debit stay separate.
- W2 reads the active target and journal in the existing HUD. W5 renders
  the selected verified entry. W9 retains the existing opt-in sound ticket
  through scene replacements. No extra save fields, duplicate authorities,
  new control dispatch types or changes to physics, prices or generation.

## M7 · Observatory and polish

The production reference is `src/observatory/contracts.ts` on
`feat/ops/m7-release`. The eight keys in order are hole, nebula, pulsar,
ocean, ring, rogue, jupiter and sun. Flights → Observatory opens a
separate, labelled remote science view with the current flight paused.
The title of the native dialog is Observatory. It defaults to Black hole.
No new flight action, panel ID, entitlement, jump exception, persistent
profile or gameplay event. Sun and Jupiter come from a separate Sol
system in Sandbox 0. Other entries are exact addresses in the fixed
Sandbox expeditions identified by the contracts. Show the seed and the
distinction between observation, model and flight. A model is never a
claim that the crew travelled there. Keep the admission rules intact.

- W1 supplies `src/observatory/index.ts` and the lazy integration.
  Pass an optional `observatory?: () => void` as the last parameter
  of createHud and menus. Install the Flights item under the same
  conditions as Photograph. Cancel held input and stop live simulation.
  Restore manual pause, focus and the original flight on exit. Preserve
  all previous controls. W1 owns rendering, scheduling, one optional
  renderer, job and voyage lifetimes, diagnostics and visibility loss.
  W1 passes a display canvas to W8. Size it to its parent and manage
  the buffer separately. After mount W1 selects hole, sends loading,
  then ready or error. Selection invalidates older work immediately.
  Dispose the previous instrument before installing another. Use the
  existing createObservationIndex, page exact and select at TDB 0.
  Require current identity and the exact address. Pass null proof only
  for Jupiter and Sun. For the pulsar, allow only a remote beam diagram
  derived from the profile, including when the arrival is refused.
  No station, travel, resource or landing claim for that illustration.
- W8 exports `createDeck: CreateDeck` from `src/ui/observatory/index.ts`.
  Mount one native modal. Never send requests during construction.
  Update on selection, optical readiness or explicit errors. W8 handles
  aim, alternate mode, play/pause and the keyboard and pointer bindings.
  The initial aim is x=0, y=0, zoom=1, alternate=false. Reset it on
  selection and on Reset view. Motion starts if the instrument supports
  it and reduced motion is off. The owner schedules draws only as needed.
  The accessible name of the view buttons is the exact target name.
  Close observatory and Escape send close. Use Zoom in, Zoom out, Reset
  view, Pause motion and Play motion where available. Reflect the choice
  with aria-pressed. Preserve keyboard focus during loading and selection.
- Each instrument exports `open: OpenInstrument` with the same interface.
  W2 owns `src/observatory/hole.ts`, W3 `nebula.ts`, W6 `pulsar.ts`, W5
  `worlds.ts` for ocean, ring and rogue, W6 `sol.ts` for Sun and Jupiter.
  W1 imports these modules lazily. Each receives the exclusive renderer,
  draws directly to its canvas with the current aspect on every call,
  and sets its own tone mapping and exposure. Restore any changed clear,
  viewport or output state. Call check after awaits. Dispose abandoned
  resources on error and abort. The owner supplies elapsed model seconds
  and the current aim by reference. No DOM, external assets, animation
  loops, index mutation or transactions in an instrument. Keep a clean
  centre and room at the edges for labels. Reply with a concise caption
  and only real optical options. The lead builds and verifies the
  2,113,536 byte optical table served at `/v1.r32f` for W2.
- W7 owns the spacecraft surfaces. W9 owns photo, settings, audio and score.
  Neither changes the HUD menu contract. W10 verifies from the normal
  production root. Launch using Flights → Observatory and select by
  exact target button name. W8 sets data-target and data-phase on the
  dialog using the Reading key and phase, and uses a single display
  canvas. A ready phase requires a successful first draw. W10 uses
  `OUT` for native screenshots and receipts, `M7_PREVIEW` for a public
  origin and a local production preview by default.

W8 requests a fresh frame for PNG export. W1 dispatches a synchronous
`observatory-draw` event on the display canvas after a successful draw.

## M8 · Production performance and release

Start from `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c` on feat/ops/m7-release.
This includes the G008 shipping assets, the M6 R2 fixes and the ten
integrated M7 product changes. The lead brings later M7 fixes and
handoffs into integration. The ordinary root retains all game features.
No device or synthetic harness is a substitute for the real flight.

The hosted `/?selftest` remains opt-in and local. Keep the production
`DeviceAdapter`, `Scenario` and `FrameSample` contracts. The version
for the real workloads is **2**. W1 emits it. W8 owns the validator and
the v2 protocol. The reader must refuse v1 as evidence for v2. Native
device use needs no tools or installations. No identifiers, telemetry
uploads or automatic submission. Measure only user-selected actions.
Make the page useful even without all browser counters.

- W1 owns `src/flight/{boot,view,device,deviceAllowed,viewQuality,replay,journey}`
  and integrates the measured scene. Reuse the normal renderer, HUD,
  jobs, settings and world layers including the galaxy. Prefer the same
  startup path to opening a separate scene. Sharing initialization does
  not authorize any access to saved game data by the lab. Keep the normal
  page free of telemetry overhead. Manual checks are usable on touch.
  W1 owns tests/perf/flight-bridge.test.ts. Tell W8 if a fixture changes.
- W2 provides `src/render/frameTimer.ts`. Export
  `frameTimer(renderer: Renderer): FrameTimer | undefined` using the
  core Renderer contract, and type `FrameTimer` with synchronous
  `begin(frame: number): void`, `end(): void`, `read(): Timing | undefined`
  and `dispose(): void`. Timing has numeric `gpuFrame` and `gpuMs`
  and boolean `gpuDisjoint`. Undefined means no sample available.
  W1 calls begin immediately before flight submission, end immediately
  after in finally, read at most once per frame including drain callbacks.
  Dispose on release. Associate delayed measurements with their original
  frame exactly once. Use -1 for unavailable frame and duration. Never
  use wall time as GPU time. Keep the timer optional outside the lab.
- W3 owns the sky and catalogue. W1 retains orchestration in view and
  journey. W3 coordinates any new setup arguments with W1, otherwise
  preserves the existing sky and voyage APIs. W6 owns allocation and
  retention work outside those paths. W6 may suggest measured fixes
  in a neighbour's file. Check ownership before landing one.
- W5 owns `src/flight/terrainReplay.ts`, the terrain visit, depth signal
  and renderer instrumentation in surfacePass and ground. W1 imports
  and routes the opt-in visit. W1 and W5 agree the small opening
  function and measurements before editing the call site. W5 supplies
  `terrainLevel`, `terrainMaxLevel`, `terrainDirection`,
  `terrainCrossing`, validity and completion from the actual submitted
  cover. Crossings are about displayed geometry. Count changes in
  either direction, including jumps. W8 checks the capture and long
  tasks, including the adjacent frames. Do not invent intervening
  frames or suppress a pause in order to pass a budget.
- The original proposed Earth scene predates the split between Earth
  Return's fixed registered ground and the live quadtree in ordinary
  flight. Use a representative approach and climb on real supported
  terrain for the quadtree measurement. Prefer a seeded lunar pass.
  Describe any controlled camera path as such and keep it isolated
  from gameplay and flight saves. Preserve Earth Return as a separate
  real regression. Do not claim a physical landing from a camera pass.
- W7 owns compact styling and onboarding copy. W9 owns flight sound
  and physical input. W8 owns diagnostics and W10 consumes its
  validated results. W4 packages the authorised hardware profile from
  a release build using a dedicated Boat. No worker operates a paid
  service. W10 owns the ordinary CI and cross-browser matrix.
- W10 checks actual cold wire bytes and elapsed time. Use the existing
  flight-ready mark. The 15,000,000-byte limit is from navigation through
  the first playable frame including worker traffic. Count every asset
  requested on the critical path. All later loads are still subject to
  streaming and lifetime limits. A local software renderer can establish
  delivery and detect regressions, but cannot certify the hardware targets.
  A real budget overrun must fail the matching check. Unsupported or
  incomplete counters remain visible and cannot give a green release.

### M8 adjustments, December 16

W1 holds the isolated device path in play, the two decoder files for
worker byte evidence and the former standby assumption in the flight
spec. W6 retains ticks, photos, scene budgets, viewport and vehicle.
W8 holds tests/fixtures/device.ts and tools/manual-evidence/checks.ts
for v2. The signed-off v1 runs remain historical. Their scene is
different from the full product and cannot pass the v2 release gate.

### M8 release corrections, December 16

The lead approved the following changes to the finishing assignments.

- W1 may pass an optional AbortSignal through readExact in
  src/core/images/encoded.ts. Close, retarget and the real deadline
  can cancel even a stalled reader. The existing callers keep the
  previous behaviour. W2 owns the related texture allocation work.
- W3 may change conditional request handling and the matching host
  checks. Body integrity and release identity checks still apply.
- W4 owns the display resolve in tools/worlds/surface-sunset/index.mjs,
  the meadow coverage in gate-relief/chart.mjs and the filtered relief
  in low-relief/index.mjs. The longer physical test uses SURFACE=1.
  Terrain heights, collision, time and the solar angular radius agree
  with the flight. The preview never advances the live ship.
- W6 can reuse propagation staging on each private ephemeris and read
  the same relative positions directly from src/core/frames.ts when
  velocity is unused. No changes to force law or public coordinates.
- W7 may substitute the atlas candidate during the read-only admission
  scan and check the indexed corners in tests/m7-craft/atlas.test.ts.
  Storage, upload limits and success stamps have the same meaning.
- W10 owns the final cold-start collector in tools/perf/release/browser.ts
  and its regression tests. It waits for both High promotion responses
  and refreshes worker observations before judging completeness.
  The flight-ready mark, byte limit and timing budget stay fixed.

## M8 terrain reports · Full traversal

The schema 2 report belongs to its exact game revision. A terrain
result object includes `traverse` with `finalIntervalMs`, `syncSamples`,
`syncMs` and `taskMs`. Other scenarios keep their existing format.
`longestMs`, `elapsedMs` and `intervalP95` still describe the intervals
between measured callbacks. `finalIntervalMs` runs from the last
measured callback to the first drain callback. Later drain work
falls outside the measured traversal.

Record the count and maximum duration of synchronous submissions
and the longest observed task overlapping the traversal. A zero
task maximum requires continuous observation with no qualifying
task. Use −1 for an unavailable duration. The `crossings` verdict
covers the whole trip and each original three-frame window. Keep
any measured miss over 50 ms even on an interrupted route. Missing
coverage without a known miss yields unknown. The browser and the
strict evidence reader must recompute this same verdict.

## Autopilot

The contracts are in src/core/contracts/autopilot.ts. `AutopilotRequest`
names one of eight programs: `transfer`, `circularize`, `altitude`,
`plane`, `coast`, `plan`, `descend` and `ascend`. Altitudes are metres
above the mean radius of the current primary. `createProgram(request,
bodies)` in src/autopilot returns one `AutopilotProgram` per request. Its
`quote()` and `next()` generators yield between small steps, hold no
resources, can be abandoned at any yield and give the same answer however
they are sliced. The computer aims at 2 ms a slice in flight and 8 ms in
the dialog, which pauses the flight. It can overrun by a few, most on
first use. The debug row shows `worstMs`. The instance may
remember its own search, so an engage that matches the dialog's draft
reuses that instance.

A `Situation` is an owned copy: time, ship, engine level, the pilot's
nodes, the computer's private ephemeris tree and the flight terrain.
`next()` returns one leg from the state actually reached:

- `coast` ends at `until`, or earlier on any change of primary. Below
  1,000× other bodies pull on it. Once a minute the computer looks at a low
  point that is less than 6 hours away. Once only a quarter of its height
  above the highest ground is left, the coast ends early and the program
  plans again.
- `burn` carries a node and the predicted state at its time in the
  ship's frame. A burn is handed over at least `lead` (60 s) before
  ignition. Coasts towards it end `approach` (90 s) before, so the
  program can refine the burn from the real state. A burn less than twice
  that away is handed over at once. Local programs and the burn plan use
  `brisk` notice instead, 40 s and 55 s.
- `steer` supplies a `Steering` whose `plan()` returns the same
  borrowed `BurnTrial` as burn guidance, every tick, at 1×.
- `done` and `stop` end the program with a message. Whenever the computer
  hands back on a path that comes down by itself, it adds that to the message
  and uses the alert tone: "the path meets Moon", or after a steering leg the
  height that the ship falls from.

`createTicks(…, surface, system?)` gains a trailing `StarSystem`. With it,
`t.autopilot` is the flight computer from src/flight/autopilot.ts.
Without it, `t.autopilot` is null and fixtures behave as before. Each
tick the computer finishes, requests and starts legs before
`planning.prepare`. A steering trial is used only when no burn guidance
is active. The computer's coast margin replaces the planner's while
engaged, so a warped interval ends exactly at the event. It chooses the
largest rate in `warpRates` that is at or below the pilot's cap and still
leaves 0.5 s of real time at 10,000× and above, or 0.1 s below that. One
encounter tick runs at 1× before it warps on. Burns go through
`planning.fly(now, node, before, level, limit)`, the existing burn
guidance and HUD. It needs no chart or pause. The pilot's later nodes
stay behind the computer's own node. The chart names that node "Autopilot
burn" and shows its numbers to one decimal. A `burn` action that returns it
unchanged does not adopt it: the pilot's own next burn takes its place, if
there is one. A changed one is the pilot's. `PlanningDisplay.own` holds the
pilot's plan behind it, and `pilotPlan` in src/core/burns.ts is the one rule
for what an edit leaves. The chart uses it too, so a draft is only charged
for burns that would stay. `planning.clear()` drops a plan.

Actions: `{type:'quote', request|null}` only while the `autopilot` panel
is open, `{type:'engage', request, target?}` from that panel or flight,
and `{type:'disengage'}`. `target` is selected only once the program
engages, so browsing destinations leaves the target and a burn alone.
Opening the dialog pauses the flight, which ends a scan as any pause does.
`abortBurn` also disengages. Any steering axis, Cut, a hold change, a
plan edit or arming, contact, destruction or disposal disengages at once.
The pilot's input on that tick still applies.
Target changes, other panels, pause, scans and view changes do not.
`[` and `]` normally set a warp cap while engaged. For a transfer
coasting on rails at the top cap and rate with more than ten real
seconds to the next event, `fastCoast` becomes `available`. Another
`]` or **Fast** opts in. While `active`, `pacedSteps` repeats ordinary
solver steps with a limit of 96 and a 4 ms time check. Stop batching
on pause, an unaccepted step or loss of eligibility. With two real
seconds or less left at that rate, and through burns and frame changes,
Fast stays `armed` for the next eligible coast. The first `[` cancels
either state and leaves the warp limit unchanged. A numeric speed
choice, disengagement or reload also clears Fast.

`Session.autopilot` is the
reused `AutopilotDisplay`. The debug overlay has an `autopilot` row with
programs, legs, burns, slices, lastMs, worstMs and disengagements.

**Execute next burn** flies one manual node. When ignition is more than
90 s away and coasting is safe, quote a rate that leaves at least two
real seconds to intervene. End the coast 40 simulated seconds before
ignition and use 1× for alignment and firing. A warning on approach or
entry into air ends the coast and disarms the plan. The saved copy of
an unfired countdown has no guidance or temporary attitude hold.
Before arming, rehearse the turn with the real guidance on a copy of the
ship, from its attitude and spin when alignment will start. Refuse a burn
that couldn't settle by ignition and keep the chart paused. Offer a later
time only when more time would help. Autopilot hands its burns straight to
live guidance.
Editing the armed plan cancels its countdown. Require another explicit
execution after review. Orbit can display an elapsed delay with ≈
and show the exact delay in Flight model and units. Keep the original
epoch for component edits. Only deliberate time edits change it.

Autopilot state is not saved, and the notice of a save made while it coasts
says so. While a burn or steering leg is active,
autosave waits for the manoeuvre to finish. Jumps, upgrades, photos,
the Observatory and the atlas require disengagement first.
Coasting allows what coasting allowed before.
Any tick flown by the computer makes the flight ineligible for Earth
Return. The binding `autopilot` is `KeyY`, giving 33 bindings. Older
stored layouts gain it, and a stored layout that already uses Y keeps
it and moves the autopilot to the freed key.

Shared limits live in src/autopilot/orbits.ts. `floorRadius` clears the
atmosphere by 20 km, 1.25 times the relief bound, and 20 km in any case,
or 3 stellar radii. `ceilingRadius` is half the sphere of influence.
`strays` tells whether an orbit goes too far out to stay in: past that, or
near enough to a large moon to be carried off. The dialog and the transfer
share it, so a ship falling home from the Moon can still be captured.
Ring particles have no mass, so orbits may cross rings. `parkingRadius` is
the usual low circular orbit, or null where none fits. `descentRadius` is the
highest apoapsis to descend from. It only applies before the descent begins. Transfers and the climb to orbit keep a
25 m/s reserve for guidance errors, listed as its own leg. Margins come
after the burns with a null `QuoteLeg.time`, shown as "if needed". Quotes say
"may use all fuel" when a capture could spend the rest. Show the far side
as a range when both rehearsals preserve the same reserve tier. A climb left with too
little for its goal raises periapsis as far as it can, and stops if that does
not clear the ground. `RoutePlan.excess` is signed,
negative on a path already bound to the target, and counted as `arriving` does. Inside the target's sphere
the quote flies the program's own legs on paper instead of estimating. So it
does for a planet from a path that is leaving one of its moons. That paper
flight starts where the moon lets go (`release`), 1.25 spheres out, with both
pulls counted up to there. A ship that has just left the moon's sphere is still
on its way out, so its approach is aimed while it climbs. A path that does not
come down to the usual orbit there is refused, with the program that helps. So
is one that only gets there with a push, unless the tank covers 140 m/s more
than that push costs on paper. So is an escape so slow that the body's own pull
brings the ship back before it is two spheres away. Every other flight that
starts beside a moon just left is planned from `release` too. If the target is
that moon and it takes the ship back, the quote and the flight are the fall
back, approach and capture.
The speed of an arrival counts the target's pull from 1.25 spheres out
(`arriving`), as the flight feels it. Allow 50 m/s for corrections,
or 140 between moons, when leaving a moon or drifting in. For new
interplanetary departures use the larger of that allowance and 1.5
times the estimated speed loss from one to 1.25 departure spheres,
rounded up in m/s. This empirical margin can still fall short. Warn
when the wider allowance puts a fare or capture at risk. Omit an
unreliable high point.

When resuming a solar coast towards an unbound encounter, include the
next known push in the minimum cost. If the ship can still steer and
capture but cannot cover a fresh correction allowance on top, quote
the remaining margin and require the pilot to accept the capture risk.
Drifting encounters and new departures keep their full minimum reserve.

Prefer a safe capture retaining 1,100 kg, then 500 kg, then a capture
using the remaining budget. Reconsider all three choices from the actual
approach before braking, whether or not the player reloaded. Corrections
that could change the reserve tier make the high point uncertain. Keep
the fuel warning and omit the range. `fuelAfter` estimates kg after margins.
Compare against the current jump fare or the first drive's fare,
including fitted discounts. Warn below two fares. In Exploration require
specific consent below one fare. A quote carries `captureRisk: true`
when corrections could leave too little fuel to enter orbit. Name that
risk in the warning and consent and make any destination fuel stop
conditional on reaching orbit. A possible change in the high point
alone does not set the flag. `underway` distinguishes refuelling
after capture from a stop before leaving. An estimate cannot guarantee
the final orbit or fuel. The legs and totals scroll together. A compact
display can fold the legs without hiding the decision behind them.
The optional `needsFuel` flag on a refused route, quote or draft means
the solver found a departure or capture shortfall. `shortfallDeltaV`
records the unrounded deficit in m/s including required margins. Only
suggest fuel if a refill could cover it and add at least 100 kg. Use the
fitted engine and allow for the shield mass restored at a station and
Stormwatch's lift fee when applicable. The orbit and time change on a
station visit, so ask for a new estimate. Sandbox offers free in-place
refuelling in Flights. A navigation failure alone never requests fuel.

After a reload, `moonReturn` recognises a safe bound approach whose high
point is in a moon's orbital band and low point is within 4% of parking
radius. Keep the planet in the picker over the last 1% of the orbital
period before apoapsis, with a minimum window of 30 minutes. On a climb
`moonReturn` gives the estimated seconds to the high point. The quote
explains how long to coast using time warp. The separate Coast to
program may reject the close departure from the moon. On descent
`moonReturn` gives `approach`. No prior program is restored.
Only a descending ship can accept a quote. Both rehearsals must lower
the high point by at least 10% before the next apoapsis. When no such
burn fits, one additional estimate with a full tank can distinguish a
fuel shortfall from a missed pass. This does not change the live flight.
An instantaneous burn can fit the budget while the simulated burn
would exceed it. A rejected correction or capture can supply an
internal `brakingShortfall` in m/s. A null value means the ship tried
the manoeuvre but could not obtain a usable price. Before suggesting
a refill, check the entire approach on the same pass at full mass.
An affordable first correction alone is insufficient. If even that
ship is too late, keep the missed-pass reason. Never persist a
hypothetical burn or offer it for execution.

Inside the target's sphere the approach is
corrected to end up as quoted while the tank still holds the whole capture.
Otherwise only when the push costs less than the same change of a circle would
later, or when the pass is too low or above every orbit that holds.

A coast to a capture that is longer than two hours is looked at again
halfway, and the approach corrected, because other bodies pull on it below
1,000×.

`hazardRadius` is the top of the air or the highest ground. No program
waits on an orbit that dips below it, and `towards` in legs.ts hands over no
burn whose own arc does. A departure keeps a quarter of the way from there to
the floor in hand. A chosen departure is kept as long as its orbit holds and
stays above `hazardRadius`.
Past the top of a path that comes down, `circularize` at apoapsis and
`altitude` burn as soon as the ship can turn. On a path that leaves the body,
`escaping` names Fly to that body, which works on the way in and out.

A pass within `nearby` (1.25 spheres of influence) bends a path in ways that
a conic does not show. A departure does not count when the target passes that
near before the arrival, or any body does during the wait. If none is left, the quote
says which body is in the way. A ship already on a path to its target, or
past it within reach of a push, is taken up without a departure. `passage`
returns the first pass that near, so the push aims at that one. It never
takes the way out from a body for an arrival. The quote sets aside the push
and the usual allowance for corrections, more when the ship drifts in slower
than the planet's escape speed. Then it also says "in up to".

Before an orbital Approach takes control, `descentProblem` checks the
site and available Δv against braking, one minute at hover and a climb
back to parking orbit. It assumes dry mass for the climb and does no
search. Refusal leaves the current controls and burn plan intact. A
later `stopAlert` survives consumption of the flight log message so
the landing deck can explain a failed approach on its next tick.
Impact and low fuel warnings take priority.

After a burn or a long coast has changed the way in, a descent flies the
rest on paper again from the real state, once, 15 s before it turns to brake.
If the fuel no longer covers half a minute of hover and the climb back, it
returns to orbit and stops there. A hover left alone lasts until only the climb
back is covered. Its quote counts one minute, shows that as the Δv of each
minute, and gives the time until the climb. A climb that coasts to its last
burn makes it on time, even when the tide has moved the top of the orbit, and does not refine an orbit
again that the tide has spoiled once.

Fly the burn plan keeps the same 25 m/s for steering and counts it in the
total. It follows each arc as a conic about the current primary up to the
lowest moon's sphere, or the edge of its own, with every burn flown at its
real length between them. A path that drops below `hazardRadius` before
then refuses every later burn, and so does a burn that dips below it. After the last burn the summary warns
instead. The program checks again from the real state before each leg, around
each new primary and on falling back within reach. Past that height the check ends and the summary
says from which burn on. Its arrival is the end of the last burn. A pilot
burn cut short by a change of primary stops the plan with the Δv left, and
later burns stay on the map.

## Flight performance

Ordinary play may defer drawing when the driver is busy. The debug
`presentation` row reports current pending draws, the queue limit,
deferred callbacks and whether completion tracking is active. Normal
capacity is three. When two hidden camera preparations precede activation,
let the first visible frame finish before adding more. Two successive
waits for space, each lasting at least 100 ms and four missed callbacks,
reduce the limit to one. Keep that limit after a slow opening until
a shorter wait restores capacity. On WebGPU the browser can withhold
callbacks during a stall. Also drain the queue when its newest pending
submission has waited 100 ms. Refused draws
consume no slots. Each draw receives the elapsed time since the last
submission opportunity. The HUD, sound and fixed-step clock continue
independently. Laboratory and standby views keep their previous schedules.

When an opening draw stages data without submitting, repeat that hidden
camera and coasting state once before changing views. A staged table
does not qualify for the `sky-submitted` mark. Keep the upload cap and
require submission of the available catalogue before `flight-ready`.
Only the hidden, inert, pre-adoption cockpit warmup can restrict shading
to 8 × 8 pixels. Restore the full target even on errors. Present a full
chase view before activation. A visible cockpit always draws normally.

An ignition, cutoff or camera switch invalidates the HUD sample interval.
An analog change between nonzero levels keeps the existing interval.
Discovery and sample lists are replaced on edits, including renames.
The HUD can reuse an index until list identity or length changes.

The Observatory may reuse one optical sample per flight, at most 16,384
stars for the same fixed Sandbox generator, seed and eye. Every visit
requires a fresh verified catalogue and route proof. Only publish after
admission. No context, worker, voyage or navigation rights are cached.
For an exact match, verify the fetched HYG bytes against the same digest
used before decoding. A failed fetch, digest or cancellation fails the visit.
Drop the optical sample after five minutes with the Observatory closed.
Reopening the panel cancels that deadline. Closing starts a new one.
Closing detaches the controls immediately. It also retires the renderer
after any pending initialization. A disposed owner rejects further
renderer requests even when the original initialization succeeded.

A Voyage can discard its decoded catalogue, cell and search indexes and
previous generation plan after five minutes without a sky query. Keep the
authenticated compressed image, issued star identities and last published
field. A request at the same eye can return the same field. A synchronous
system lookup on a previously issued star retains its original eligibility
and requires no decode. A later catalogue read rebuilds the index from the
private image. Share that read between callers, including after a one-use
handover. Defer retirement while a sample or shared read is pending.
`cacheTrims` counts completed retirements in the debug overlay.

On promotion the compact globe stays hidden and accounted for until
the full globe submits, letting Three reuse the programs. The next update
or disposal releases the old globe if submission was interrupted.

A detailed world can implement `WorldVisual.clip(sides)`. After
`update`, the viewport supplies four borrowed inward unit normals in
body axes. The planes pass through the current camera. An omitted call
must leave the full visual available. Flight terrain's `reliefBound`
is an upper bound over the entire body and the lifetime of the tree.
Without such a bound the full encounter solver remains available.

The paused autopilot can use one additional idle slice per frame, up
to the browser's remaining budget less 1 ms and at most 8 ms. The
ordinary frame still advances the search. Only the last three complete
transfer estimates in one dialog can be reused, with the corresponding
program, unchanged ship, time, engine and burn plan. Retargeting and
closing the dialog clear this history.

An accepted human burn edit in the paused chart gets a first forecast
slice with a 3 ms budget. The HUD resamples the paused view immediately.
The usual 0.7 ms slices finish longer forecasts on later frames. Each
slice checks time every 16 probes and stops after at most 2,048 probes.
Only an explicit Execute action can arm the burn.

When a chart's lazy import finishes, populate its fields from the current
paused presentation before accepting the first input. Resample on an
autopilot radio change to display an already computed route immediately.
The dialog and panel must still be current. Never hold a borrowed Session
across the import or the interval between gestures.

Within the existing four pending live cell reads, the stars worker
can receive two sparse cells per `sky/1/` job. Check the seed, job
identity, addresses, counts, order and checksum before publishing.
The ordinary cell and catalogue paths retain their individual keys.

An ordinary orbit step can take a single full numerical trial of at
most two seconds when the entire step is clear of all encounter guards.
Keep the original force stages. The relief bounds, orbital parameters
and frame parent links are fixed for the flight. Uncertain trials and
cutoffs inside a step use the full sweep from the original state.
Presentation can copy the live tree's complete private solve at the
identical time. It still owns its own published and staged vectors.

## Orbital light · 19 December 2026

- The optional `orbit` on a `new` action accepts `moon`, `mars`,
  `jupiter` or `saturn` only for a new solar Sandbox. Omission keeps
  the original insertion path in every mode. The initial exterior
  reference is inertial. The cockpit uses the live ship attitude.
  Loading a Sandbox or servicing the ship also frames the primary
  at 2–10 radii from one of those four worlds. Target, attitude, jumps,
  save format and travel costs are unchanged.
- A photographic `CameraPose` can supply `exposureEV` in stops
  (−2 through +2) and `hideVehicle`. A 12–120° vertical field of view
  is local to the composition. A paused frame must match its position,
  rotation, field of view, exposure and subject visibility before the
  shutter can use it. Closing discards these overrides.
- `SkyFeed.distant()` publishes a verified, immutable optical table.
  See the [binary schema](public/catalogue/README.md). A renderer can
  append points up to 16,384 total after local stars, in Sol only.
  The flight delays publication while composing a photograph.
  `skyStars` counts local points and `skyDistantStars` counts the
  supplement. `skySubmittedStars` counts both after view culling.
  The High, Low and heap device replays require the complete Sol
  field and its fade before measurement. The standalone terrain
  measurement skips the optical supplement.
- The optional fourth argument to `MapDecoder.decode` is called when the
  map's turn starts and, at most once a second, while its bytes arrive.
  Pass it to a `stallLimit` from `src/core/stall.ts`, which ends a
  download after a silence rather than after a total time. Transfers
  that share a connection share one limit. `reason` turns a silent or
  lost connection into `ConnectionError`.
- The optional third argument `'mip-tail'` to `MapDecoder.decode`
  selects levels two through the last of the compact day, lights or
  cloud map. The worker applies the same filters before transferring
  only those levels. `decodedBytes` counts bytes returned to the caller.
  The matching fourth argument to `MappedWorldFactory` requires borrowed
  Earth maps at 1024, 1024 and 512 pixels wide including every mip.
  The stream retains ownership. The
  128-segment globe uses the fitted atmosphere without optional optics
  textures. `earthDetail` distinguishes `preview` during handover
  from `distant` for a secondary Earth of at most 64 px radius. A
  pending promotion survives a return to 48–64 px. The primary always
  upgrades out of preview. Normal compact and full sets keep their
  existing validation and optics. `earthStatus` and `earth` in the
  overlay follow the committed visual through replacement and
  cancellation. Only a set with `opticalTables` can have a bake fade
  pending when Photograph opens. `earthPromoting` holds the shutter
  while a visible distant Earth is being replaced. A paused, unchanged
  view can stream a hidden replacement for a distant or compact Earth
  under the normal frame cap. `pausedMapTransfers` counts these transfers
  without a scene draw. The full globe still requires a submitted frame
  before the renderer releases its compact predecessor.
- Read `hdrFormat` together with `sampleCount` and `targetBytes`.
  A packed target stores RGB with four bytes per sample. The shader
  still outputs four components. A stalled presentation queue needs a
  timely completion before it can return to three outstanding frames.
  For Earth Return, `presentationQueue.slow()` also covers a pilot who
  opens Flights before the moving view has enough samples. Count a
  completed batch over 100 ms once the queue drains. Each prompt
  completion poll lowers that count, even if the next frame is already
  queued. At three or more (maximum six) use the existing 112,000 pixel
  fallback during the transfer. Idle polls have no effect. This changes
  neither simulation time nor the saved graphics preset.

## Pilot accounts and save transfer

- `createPlayer(openStored)` owns one verified archive and its sync work
  for the whole flight journey. Dispose the player before the job pool.
  The optional `Passage.player` exposes transfers to the flight menu.
  The hosted device test never enters this path.
- `src/core/cloudProtocol.ts` defines the three modes, metadata validation
  and the existing 128 MiB uncompressed archive bound. Guests use the
  original database. Each selected account has its own archive namespace.
  A verified write stores one pending request alongside the new slot and
  revision. A receipt can advance the base without clearing a newer write.
  `['uploading', mode]` records the last attempted request and its parent
  so a lost response can be reconciled even after the next edit. Match the
  uploaded digest, parent and earlier revision before advancing the base.
  During continuous flight, wait 20 seconds after a successful upload
  before sending another routine change. Coalesce edits made while that
  upload was in flight. Milestones and pauses flush the queue. Honour
  retry and rate limits. An undated backup restored from earlier cloud
  versions stays undated in both the device slot and its pending upload.
- `MenuSample.autosave` reports local progress. The account status
  reports cloud progress and issues across modes. Only an adopted scene
  can write. It pins the revision before launch, carries it across jumps
  and refits, and advances it only after a verified commit. Another tab
  or an import changing the slot stops the stale writer.
- The first eligible edit schedules a write after 900 ms. Continuous
  manoeuvres trigger a write roughly every four seconds and an advancing
  coast every 30 seconds. Pause, a hidden tab, an accepted mission,
  journal changes, landing, docking, refits and jumps flush eligible progress.
  Save a manual burn's node while aligning or counting down. Clear
  guidance and its temporary heading hold in the copy. Reload at 1×
  with no ignition armed. Keep the last safe copy during firing,
  autopilot guidance, an unsafe approach or loss. Tell the pilot when
  guidance prevents saving a survey or collection.
  A failed storage request leaves changes pending and reports the problem.
  Changing flights preserves one displaced version under
  `['before-transfer', mode]` when the first new autosave commits.
- `pagePath` maps `/` to the public introduction and `/play` to the flight
  document. The old Railway root, `?selftest`, `?graphics` and `?sound=check`
  keep their flight entry points. Both hosts serve the script-free
  `/about.html` and `/privacy.html` pages from the release inventory.
- Both entry documents publish the same static Open Graph and Twitter
  card for `https://thegreatunknown.space/`. The preview uses the
  2080 × 1300 Earth capture. The host serves `/manifest.webmanifest`
  as `application/manifest+json`, plus `/icon-192.png`, `/icon-512.png`
  and `/apple-touch-icon.png` (180 px). The standalone app has origin
  scope, root identity and a `/play` start URL without a mode or pilot.
- On the configured origin the header links to `/account` for sign-in.
  Both **Get started** links open `/account?signup` for registration.
  `/home-session.js` uses the issuer-specific selection key to update
  the header, both sets of launch links, their keyboard order and the closing
  note without calling Clerk or the API. Only this configured homepage
  shows the cloud save note below the first launch group. The GitHub link
  and flight mode links are native anchors on both versions of the page.
- The two signed-out Clerk forms use hash routing. Switching forms passes
  the email in memory. Clerk sends registrations to `/account?welcome=1`.
  A validated flight request appends its mode and any public distant
  seed to preselect the briefing controls. Pilots can change that choice,
  learn at Earth or resume a transferred save. Ordinary sign-ins
  go to `/account` for **Continue to flight**. The launch
  action verifies the session and the original device selection before
  selecting an archive. A one-use tutorial request in session storage
  names the issuer and selected pilot. Only the matching live Sol opening
  starts the lesson. Local dismissal and completion use the same scope.
  Guests keep the existing `tgu.firstOrbit.dismissed.v1` key.
- The ordinary guest launch and Sol card use `/play?intro=1`. The other
  cards add exactly one `mode=unknown` or `mode=sandbox`. The choice
  starts a fresh flight with seed 1 using the existing archive selection.
  A missing, repeated or unrecognised mode means Sol. Only ordinary
  `/play` accepts the mode, with or without the briefing. Keep device
  tests and the Railway compatibility root independent of these links.
- On an ordinary `/play` visit or with `intro=1`, a selected pilot or a
  remembered tutorial dismissal or completion skips the briefing. An
  existing guest slot or recovery copy also skips it. **Switch to guest**
  opens plain `/play` for a returning guest. Check only the four guest
  slot keys without creating a database or reading saved flights. An empty
  database still permits the briefing. An explicit guest choice starts a
  fresh flight even if another tab saved while the briefing was open.
  On a failed first launch, Restart can retry a guest choice once.
  Recheck the selected pilot and keep the choice out of shared URLs.
  The entry's requested start remains separate from that retry and
  from any permission to replace a slot. An entry without a choice
  keeps its ordinary save lookup. Once the flight is active, mark that history
  entry with `flightStarted`. A reload can offer the lesson in flight
  without showing a second briefing. **Switch to guest** clears the
  pilot's active-flight flag before navigating, including when the new
  URL is identical. Choosing independent flight dismisses the lesson
  invitation immediately.
  New guests choosing Unknown or Sandbox may opt into the live
  Sol lesson instead. The page consumes `intro` and `mode`, keeping
  unrelated query parameters and the fragment. Explicit restart
  retries a failed cold opening. Once in flight, restart checks for
  recovery. No guest path needs a Clerk session.
- The lesson may highlight and fill one draft component at a time.
  Only **Add burn** commits the plan and only **Execute next burn** arms
  guidance. **Review burn** is optional. The measured result requires
  the matching safe forecast, accepted commands, firing, fuel use and
  successful completion. The planner reports radii in metres internally.
  The lesson subtracts Earth's radius to display heights in kilometres.
  An aborted burn keeps any thrust applied. The pilot decides whether to
  discard a draft or clear the plan before retrying from that orbit.
- Both homepages check only guest slot keys when there is no selected
  account. **Continue playing** opens `/play`. Plain `/play` inspects
  the selected archive and checks for a different cloud head. An
  unambiguous latest flight goes through the same verified scene exchange
  as **Load**. A clean device can follow a newer cloud head at launch.
  An interrupted download leaves the device copy available. Offer a choice
  for tied or missing dates, a clock more than a minute ahead when
  comparing flights, unrelated copies and conflicts. Show distant
  seeds and seconds for otherwise ambiguous same-minute choices.
  Mark a known save time more than a minute ahead as **Future date**
  in the chooser, transfer and saved flight history. Use the original
  save time when available, including an explicit unknown date.
  Matching summaries do not establish identical flight contents. A remote head
  never replaces an offline edit without an explicit resolution.
  A requested mode checks only its own slot. Location and test links
  bypass ordinary resume. A remembered pilot at `signIn` gets a direct
  **Sign in** action even with a device copy. Explain that this copy may
  be older. Carry only the validated launch mode and optional distant
  seed through sign-in. Recheck the pilot and slot before playing.
  A slow cloud check offers the appropriate local action after 3.5 s.
  Distinguish empty storage from a failed read. An ordinary offline
  launch can resume a clear device save or linked interruption, with a
  local play notice. Keep the choice for ambiguous saves, conflicts,
  storage warnings, pending sync decisions and explicit requests. For
  the latter, the only offline exception is this history entry's own
  verified, committed interruption, as described under `startCommit`.
- Keep the four-field `SlotHeader` and original v3–v7 bytes. Each device
  write stores `{digest, savedAt, commitId?}` under `['saved-at', mode]` in
  the same transaction. Ignore dates and IDs for other bytes. The optional
  UUID belongs only to the observed local header. Use epoch milliseconds
  for ordering across modes. Derive the location and count from the
  saved primary, berth, expedition and survey log. A guest transfer carries
  its verified date into the account's device slot. Commit the matching
  cloud receipt directly. A file import instead queues a new upload.
- `['autosave', 1]` holds a structured clone of
  `{id, savedAt, record, baseRevision?, replacing?, pendingCommit?}` in
  the pilot's own slots store.
  This interruption copy has no upload queue of its own. The game can
  resume it automatically over the observed revision. Older copies without
  a parent need a choice if a slot already exists. Verify and adopt a
  recovered state before committing it as the current flight. A successful
  writer can retire only its own committed or recovered ID. A new flight
  that interrupted its first edit sets `replacing` to preserve the prior
  version on recovery.
  On hide or flush reserve one local commit UUID for the edit and its
  observed parent revision. A copy follows a completed write only when
  the mode, next revision and digest-bound `commitId` match its
  `pendingCommit`. This allows a later edit to resume without rotating
  the backup again. A different writer or a missing ID cannot prove
  that relationship. A refresh of an interruption must match the
  previous commit ID, even if the clock moved backwards. A pilot
  claiming an older record without that field must still match its
  exact record ID and mode. Other writes delayed by opening the database or by
  an earlier insert compare dates within the transaction so an older
  capture cannot replace a newer checkpoint. A warm connection can queue
  the write and commit inside the page lifecycle event.
  A mode, briefing or shared launch reserves an existing recovery copy
  for its original flight.
  When a device flight competes with an interruption in the same
  slot, **Keep current flight** preserves the interruption and any
  distinct launch pose as exportable files before retiring that ID.
  Check identity, revision, bytes and preservation keys together.
  **Continue without archiving** leaves that decision for next time.
  **Flight ended** presents a local **Recover** action with the location,
  survey count and date. Recheck the displayed checkpoint ID when
  it is chosen and again before adopting the flight. A retry protects the prior copy even during the initial read.
- `OpenTransferWorld` supplies the seeded authority, `verifyStart` and
  disposal. Verify an incoming file or guest copy against the original
  layout before changing the destination. Check the orbit or berth,
  affordable manoeuvres, terrain, ship support and walker as applicable.
  Use the ship-derived site for the walk even when stored coordinates
  are rounded. Live contact still opens with the flight. A bad current
  pose cannot prevent restoring a playable backup. When a first edit,
  import or cloud transfer would displace an existing backup, only
  promote a flight with a verified start to that backup. If the archive
  is readable but its pose is invalid or cannot be checked within four seconds,
  keep the backup and store the displaced flight under `['preserved', mode, digest]`
  in the same transaction. This key uses the digest of the exact JSON
  file. Export checks the bytes again before returning that file.
  Older raw originals still use the fingerprint of the complete encoded
  row and retain their binary export. Cancellation, a failed archive
  read, a concurrent edit or failure to preserve the original aborts
  the replacement. Show the pilot where to find **Preserved copies**.
  The four-second deadline applies only to deciding whether an outgoing
  flight can take the backup slot. Incoming flights require verification.
  For a remote replacement, compare the expected cloud base and any
  existing preserved file in the same transaction as the slot write.
  Reject a different preserved row. An identical file can be reused.
  Reimporting the current verified file, including one renumbered on
  an earlier import, leaves its save, backup and upload queue alone.
  The 8 MiB damaged-row limit includes the complete preservation
  encoding. A successful replacement of the active slot keeps the
  displaced scene paused. Offer **Load restored flight** only for the
  confirmed replacement. Recheck the slot if it changed again.
- The `account` panel pauses flight. Both it and the transfer menu share
  the same player. `/account?manage` opens Clerk's profile in a separate
  tab. Session changes invalidate cloud access in the flight tab.
  **Transfer browser flights** is optional at registration and in account
  settings. Verify the active pilot, guest data and expected account
  versions before replacement. Keep the original guest archive intact.
  Scan current flights, backups and the interruption record. Compare
  both the verified archive digest and a revision-one fingerprint.
  Skip modes with pending account work or their own recovery record.
  A verified guest interruption follows its own parent or matching
  pending commit, even after a clock correction. Recheck the source
  before transfer. Leave an unrelated revision for local review and
  allow other modes to transfer. Legacy copies without a parent use dates.
  For a mixed batch with replacements, preselect only safe additions.
  An unchecked mode sends no files and gets no receipt. Include the
  mode's history impact in the decision. When an in-flight review
  includes the active mode, tell the pilot if the checked transfers
  will end that flight and lose any unsaved progress. Remove the warning
  when the active slot is deselected. A single replacement still requires
  confirmation.
  Commit `['browser-transfer', 1, mode]` fingerprints alongside the new
  account slot and cloud receipt. Remember batches already in the cloud
  without changing newer account progress. Keep at most three fingerprints
  per mode. Import the latest guest mode last for cross-device resume.
- Only the configured game origin serves `/account` and the save API.
  Requests require a Clerk session bearer token and a matching `X-Player`.
  The server derives ownership from the configured issuer and verified
  subject. Responses are private and uncached.
- A rejected session or retired account returns 401. A different player or
  disallowed origin returns 403. A signing-key service failure returns 503
  so the pending sync can retry without prompting for another sign-in.
- `GET /health` on the deployed server reports HTTP 200 after verifying
  the release inventory. It does not access player data. The pre-deploy
  command tests private PostgreSQL and bucket access using a disposable
  owner. `TGU_GUEST_ONLY=true` overrides the configured key in both the
  runtime and pre-deploy check. The initial guest build opts into a
  storage check with `TGU_CHECK_STORAGE=true`. Rollback leaves that off.
- `GET /api/saves` returns `CloudHistory` newest first. Each record has
  an opaque UUID, SHA-256 digest, byte count, seed, simulation seconds and
  server time in epoch milliseconds. Uploads may include `X-Save-Date`
  with the original device time in epoch milliseconds, capped at receipt
  time, or `unknown` for an undated backup. Return it as `sourceSavedAt`
  (a number or null). Use this date for resume and display. Fall back to
  server `savedAt` only for versions without the field. A retry still
  returns the same receipt. Neither date controls history positions.
  New clients may send a URL-encoded
  JSON `X-Save-Preview` on upload. Its bounded `location` and `surveyed`
  fields are optional display hints returned as `preview`. They have no
  role in validation. `GET /api/saves/{mode}/{id}` returns
  the exact archive bytes and `X-Save-Digest`. A restore choice must match
  the ID and digest in the current history for its mode. The server keeps
  a transfer slot until a download finishes or closes. It closes any
  response still writing after the shared two-minute transfer deadline.
- `PUT /api/saves/{mode}` takes an uncompressed v3–v7 flight archive as
  `application/octet-stream`. The body must match its declared
  `Content-Length` and stay within 128 MiB. Send `Origin`, `Idempotency-Key` (UUID v4),
  `X-Save-Digest` and either `If-None-Match: *` for creation or
  `If-Match: "<current UUID>"` for replacement. A 409 means refresh the
  list and let the player choose. A 429 delays retries. The database
  publishes the version only after object storage acknowledges the upload.
- `PUT /api/saves/{mode}/earlier` adds a browser backup behind the current
  flight. Use the same body, receipt and authentication, with `If-Match`
  for the current head. `X-Save-History` gives the full ordered list of
  comma-separated version UUIDs. `X-Save-Position` is 1 or 2, counting
  from the head at 0. Check history again under the slot lock. Retain
  three versions including the unchanged head. If other play moved a
  flight beyond this history, leave its older backups in the browser.
- `POST /api/clerk` is a separate webhook. When configured it checks
  the original request bytes, signature and timestamp with Svix. A verified
  `user.deleted` retires the matching issuer and account before scheduling
  the private files for removal. Other signed events have no effect.

## Ordinary flight · surface operations

Use [the shared types](src/core/contracts/landing.ts). These operations run
in the ordinary journey with the same ship, star system, seed, navigation,
60 Hz clock and archive. Preserve the guided Earth Return and the device
test. The ship thrust axis is local −Z. The four pads on +Z extend to 8 m
below its centre. Axes are parallel inertial except at explicit conversions.
Longitudes are east-positive degrees in [−180,180] and latitudes are
planetocentric degrees in [−90,90]. Slopes and tilt are degrees.

- `src/planet/landingMap.ts` exports `createLandingMap(surface): LandingMap`.
  Use the same analytic flight surface for height, navigation, contact and
  rendering. Ordinary Earth uses the spherical datum and the real coast mask
  for dry land. The separate Earth Return terrain is unchanged. The map
  reports terrain safety independently of speed or attitude.
- `src/ship/landingPilot.ts` exports `createLandingPilot(sources?): LandingPilot`.
  Pass the live ephemeris sources for room above the ground and below
  the sphere of influence and any inner moons.
  A command returns a borrowed solution for the next tick. Manual uses
  the pilot's controls. Level keeps manual throttle. Rate damps surface
  drift and tracks the requested velocities. Approach flies to a low
  hover for the pilot. Its local target speed `v` in m/s satisfies
  `distance = v² / (2 × brake) + 2.25 × v` with distance to the target
  height in metres and braking acceleration in m/s². The extra distance
  gives the pilot time to act after a takeover. Ascent aims for a safe orbit. Ship attitude, engine,
  propellant and heating remain part of the simulation. A non-null aim is
  an inertial direction for target hold. No assistance invents fuel.
  Steering takes over immediately. Retain the manual trim from Level.
  A valid `canTrim` solution lets Manual or Level take over at upright
  hover throttle for the current mass and local gravity. The ship must
  face sufficiently upwards for the controller to allow thrust. This
  includes coasting and braking in both Rate and local Approach.
  Orbital descent under the flight computer and Ascent remain separate.
  Changing to Rate sets all target rates to zero. Gear support,
  settling, preparation and empty tanks still prevent a powered takeover.
  Do not inherit a braking burn. Cut or explicit thrust takes priority.
  In Manual the fixed trim no longer compensates for fuel burn or tilt.
  A held key or trigger supplies temporary power. Switching between
  Manual and Level retains only the trim set on the landing panel.
- `src/physics/landingGear.ts` exports `createLandingGear(ship, surface): LandingGear`.
  The integrator calls enter once on safe approach at a nominal pad gap
  of 3 m or less, or to restore a supported save. Local contact owns ship
  state through support and powered separation. The orbital pilot never
  bills the same tick. An asynchronous preparation cannot advance time.
  At rest retain body rotation. Publish landed only on stable support.
  The player explicitly releases support for launch. Hand control back
  to orbital integration above 4 m of pad clearance on the way up.
  Before adopting a loaded ship use `restoreLandingGear` to prepare and
  check support, retaining the same gear and ship through activation.
- `src/ui/landing.ts` exports `createLandingPanel(root: HTMLElement,
send: (command: LandingCommand) => void)` with `update(display: LandingDisplay,
visible: boolean, assignment?: string)`, `dispose()` and `stats()`. While
  the main HUD objective is hidden, the active assignment appears beside
  the readings. Terrain and gear warnings remain separate. The panel
  owns its styles and touch/keyboard commands. The host owns its toggle,
  pause, normal flight inputs and visibility. The panel is nonmodal. Pilot
  input takes priority over assists. A marker indicates bearing and distance
  only. Validate a new guidance request before releasing the active
  controller. A refused request keeps the old mode, trim and thrust.
  `LandingDisplay.refused` flags an explanation in `message`. A rejected
  command yields to the running pilot after five real seconds. If orbital
  Approach fails after starting, keep the reason through closing and
  reopening the deck. A new mode, guidance, thrust or change of primary
  retires that result and any engine-off notice. Committed transfers,
  docking and service invalidate the old result. Cancelling a station
  quote preserves it. Safety warnings take priority. Above 5 km an
  explanation may replace a distant terrain warning while the site's
  own caution remains visible.
  At up to 5 km in Manual and Level, the fast descent cue allows
  ten seconds at the current vertical acceleration (ignoring net lift)
  before full upright braking. This is an estimate for choosing Rate.
  It does not model terrain ahead, drag, fuel exhaustion or the time
  needed to turn upright.
- In a fresh Sandbox, an optional `approach` on the `new` action chooses a
  solid body and coordinates instead of a starting orbit. The UI owns the
  choice. The lead passes it through the journey to
  `src/flight/practiceApproach.ts`'s async
  `practiceApproach(system: StarSystem, request: PracticeApproach, map: LandingMap,
signal: AbortSignal): Promise<{ship: Ship; time: number}>`.
  Start aligned over the chosen site, within 40 m of the ground at rest
  relative to it. The lead activates rate hold there. New Earth approaches
  start with 16,000 kg, Venus with 9,000 kg and the others with 18,000 kg.
  Only the Sandbox starting state is prescribed. Takeoff uses the remaining
  fuel. Existing flights retain the fuel stored in the record.
- The normal view receives the physical ship and primary as before.
  `src/flight/arrival.ts` and the view are responsible for a ground-safe
  chase camera and a readable transition between terrain and orbit.
  The lead passes `surface` and a current time to the landing systems.

### Save migration

The v4 flight record adds `surface`, null away from support, otherwise
the body ID, rotating latitude and longitude and centre altitude. A v3
flight in free space gains a null surface in memory. Local and cloud revisions,
bytes and conflict bases remain unchanged until the next verified change.
The snapshot stays v1 and voyage log v2. Unknown versions are protected
from automatic replacement. A landed record requires a matching
landable primary, no pending burns and an intact ship. Restore must
verify the actual pose and terrain before replacing the live journey.
Cloud upload accepts versions 3 through 7 with the same 128 MiB limit, exact
digest, revision, signed zero and per-account retention rules. Check
the server admission test every time the outer record version changes.
Additional features will version their own state when introduced.

### Pilot and presentation

An ordinary flight owns its landing controls even with the panel hidden.
The pilot can disengage with Cut or X. Closing the panel restores normal
pacing. Touch, keys and sticks can take control immediately. Hide the panel
for menus, pauses and ended flights. Supply the current presentation flight
to the camera at all times. Use the visible deck flag only to reserve space
around the vehicle. The camera measures eye clearance, HUD pad gap measures
the feet and the ordinary AGL instrument measures the centre. Terrain
scatter, lamp light and shadows are visual cues. Only contact geometry,
rotating pose and the checked footprint determine support.

`{ type: 'night' }` toggles the night view. `LandingDisplay.nightRings`
is the ring spacing available over dark ground and `Flight.nightRings`
the spacing to draw, zero while the view is off, the panel is closed,
the pilot is outside or the flight has ended. The viewport drops it for photographs.

An explicit **Frame** preserves the pilot's chosen bearing until a view
change. The clearance check can raise the eye without rotating that
bearing. Cockpit view retains the ship's lights and projected shadow.
A photograph with the ship hidden suppresses both. Only the current
body's latest terrain preparation may publish a failure. A failed import
of the surface renderer or landing view wakes a paused backdrop once
after two seconds to retry if it is still needed. Repeated failures
double the delay up to 30 seconds. Gear retry remains pilot-controlled
after an entry failure. Some browsers remember rejected imports.
For terrain, the landing view and the gear runtime, retry only a
matching asset path from the current build, with a fresh query.
Earth Return's standalone programs keep their dependencies inline.
The forecast never touches down, so `createTicks` takes `createLanding`
from its caller and the forecast passes null. That keeps Rapier out. The
build fails if the forecast exceeds the 1 MiB the page accepts. After
**Begin return** a `clearing` stage uses the jets to leave Meridian's
fender before the deorbit burn.

Fetch the gear runtime below 5 km on an eligible body. An interrupted
or timed-out import before contact sets `offline`. This is free flight,
with no support claim, no automatic retry every tick and no fictitious
crash. Retrying arms the gear again. A stored landing still requires
positive verification before replacing the current flight. Surface
support uses real time. In the final four metres only loaded, settling
gear may request extra short steps.

## Surface expeditions

Use the types in [expedition.ts](src/core/contracts/expedition.ts) and
the limits in [field.ts](src/core/field.ts). A v5 flight has a surface
checkpoint or null, plus an expedition with a walker or null and up to
2,048 field samples in collection order. Keep the voyage and snapshot
versions. Reading v3 or v4 gives a null walker and an empty field log in
memory. Preserve old bytes, signed zero, digests and revision bases until
the next verified change. All local, streamed, recovery and account paths must
round-trip v5 through v7 and protect unknown future formats. The streamed
codec serves parity tests only. Validate finite coordinates,
ground altitude, heading, distance, sample kinds, time, uniqueness and
body identity. Only a verified landed ship can have a walker. Verify
the boots against the loaded terrain before exposing the new flight.

Use planetocentric coordinates in the rotating frame. Latitude and east
longitude are degrees, altitude and distances are metres. Headings and
bearings run clockwise from north. [footing.ts](src/planet/footing.ts)
owns the short ground arc, destination and bearing functions. The ship
stays on the gear in real time. Walking is a constrained ground motion
model with a 1 km radio limit, a 5.1 m keep-out radius for the feet, an
8.5 m boarding range and a 2.5 m sampling radius. Do not spend ship fuel,
apply flight controls or jump during a walk. Pause and overlays clear
held input. Restoring a walk starts at rest.

The lead owns the excursion lifecycle, target, collection and ship locks.
Expose a borrowed ExcursionDisplay on Flight while outside, and on the
landing deck together with the field log. Guide selects a site by index
or the ship at -1. Face turns the walker without moving. A sample records
the actual site, body, kind and simulation time. The walker is the
observer while the ship remains the source for ordinary flight telemetry.
Render each ground point with the presentation clock's body rotation.

On demand, `LandingDisplay.sampleReport` resolves the world and field
note from the seed, body, sample kind and coordinates. This works after
boarding and departure within the same system. Entries from unloaded
systems retain the body ID and measurements. Calendar labels use the
simulation's TDB scale with J2000 at noon. The precise numeric time
remains available even if a date exceeds the browser's calendar range.

The on-foot display keeps current survey sites separate from stakes
left on earlier outings. Saved coordinates anchor the nearest twelve
additional outcrops within 110 m of the pilot. Refresh this set every
4 m of walking. Suppress markers under the landing gear and those
already drawn by the active route. These stakes never receive guide
indices or collection actions. Rebuild these marks from the saved samples.

## Station flight

Use the [port types](src/core/contracts/ports.ts), [shared
measurements](src/core/ports.ts) and [integration card](tasks/expansion/stations.md).
The port pose is inertial relative to its primary at the flight clock.
Local positive Z points away from the receiving collar. The ship's
nose is negative Z. Measure range from centre to collar, projected
gap from the mating plane and speeds relative to the rotating frame.

A v6 FlightRecord extends v5 with a ShipLog for the current outfit,
optional capture and one chronological call summary per port. Preserve
the expedition and its samples. A legacy load constructs an empty log
in memory. The archived voyage and existing cloud versions remain
untouched until the next verified change. Verify the inertial berth at the saved
epoch before admitting a replacement flight. Ordinary flight, landing,
surface exploration and the other modal tools must not take simultaneous
control of the ship.

Outside local guidance, `DockReading.rangeRate` is the change in distance
to the station in m/s. Positive means opening. Project the relative
inertial velocity along the line from station to ship. At zero range
report zero. This value is for display only and is never stored.

The collar extends 8.4 m ahead of the ship centre. Measure gap from
the collar along the rotating port axis. Positive `closing` reduces
that gap regardless of which way the range is changing. The gate accepts a gap
of −0.30 to 0.85 m, closing from −0.08 to 0.30 m/s, offset up to
0.65 m, transverse drift at most 0.16 m/s, nose error at most 5° and
relative spin up to 0.9°/s. Roll is free. The port panel controls
translation in the port frame, including while Align turns the ship.
A confirmed quote recomputes the transfer at the held epoch before
charging the tank. Capture is explicit. Departure applies 0.55 m/s
outward and clears the berth without clearing the log.

Paid jump arrivals at Earth use Meridian's plane, 20 km ahead along
the orbit. For a safe station transfer outside 1 km, if both burns and
the approach reserve are unaffordable, offer a separately confirmed
tow. Recheck the quote at the held epoch. The tug pays for both burns
and brings the tank up to 40 kg if necessary. The pilot still flies
from staging at 160 m and chooses Capture. Inside 1 km, a free ship
with an empty tank can request 40 kg without a transfer. Recheck range
and fuel, release held jets and leave the trajectory unchanged.

Keep Cancel available when quoting a transfer, tow or high-orbit
departure. Delay Confirm for 450 ms when the quote appears, since it
can occupy the same spot
as the previous button on a phone. A double tap must not spend fuel
or accept the journey.

The optional sixth `planMeeting` argument `'highOrbit'` selects
Stormwatch's high departure. Require a verified berth and a full
18,000 kg tank. Confirm the distinct quote again before billing
500 kg, advancing the two-burn tug journey and releasing into free
flight 6,000,000 km above Jupiter. Cancellation keeps the berth.
At a berth, **Missions** opens the board for filing and **Saves**
opens the flight archive. Only filing pays out the report.

Flight records can be saved aboard a verified berth. Close station
controls before saving in free flight or requesting a jump. The
spectrometer scales scan range and rate by 1.5. The relay scales
new jump costs and cooldown by 0.8. The ship still requires a drive.
Neither fitting changes the stock mass or rewrites purchased levels.

**Move clear** selects `DockMode.clear` during local piloting. Use the
existing fuelled translation jets to move out past the nearest face and
away from the axis, targeting 125 m of offset. Hold relative speed near
zero. The pilot's `clear` flag returns pace to 1×. Closing station controls
is separate. A free-flight fender deflection at 1× interrupts the active
burn or flight computer, cuts throttle and releases held controls. It
retains the ship's deflected path. The fender models the local hull and
arrays. It cannot check a future manoeuvre or a pass at high warp.

## Missions, rank and return surveys

[Mission types](src/core/contracts/missions.ts) define one ledger per
flight. The [v7 plans](src/core/missions.ts) define the order of events,
merit and unlock thresholds. A `MissionOrder` identifies a kind and
anchor by body and star ID. Preserve these IDs across renames and jumps.
An active mission stores the origin primary, acceptance time in TDB
seconds, any reference sample index and up to three ordered proofs.
A report also has a filing time. Only a completed assignment can be
filed. The board rechecks offers at acceptance. A return requires a
different current primary and a known visited destination. Resolve each
route against the voyage before selecting the target or opening Galaxy.
An active assignment can also point home to a visited world the pilot
has yet to scan. Verify its star and body, then use its canonical name.
This navigation link earns no discovery or Return signal eligibility.
The player confirms any jump separately. Keep the list filter disabled
while the atlas is still loading its first sample.

The tracker primes its cursors on adoption and observes committed
steps and actions. Discoveries use their recorded scan time. Only
consume rows through the current flight time and keep future rows
pending. Use field-log indices and collection epochs for
samples, station call numbers for captures and the actual payload for
departure. A qualifying orbit is bound to the correct primary with
periapsis above terrain and air. Readings use the ordinary scanner at
1× in free flight. Recheck the target, primary and range at completion.
Store inertial unit direction, altitude, speed and elevation of the
local star. The Two bearings cutoff is 45° in inertial space. Second
camp measures at least 0.25° on the rotating world from the latest
sample here at acceptance. Closer samples remain in the field log.

Each kind and anchor earns credit once. Read `Flight.merit` from
filed reports. Use that same value for ship markings, scanner range
and speed, quotes, fuel charges and cooldown. Multiply fitted benefits
by rank benefits. Repeated measurements cannot mint discoveries or
dust. In flight, show the current task beside the active instruments.
On foot, use the walking hint for site instructions. Terrain warnings,
field findings and an explicit route to the ship take priority. Keep
the paused office separate from the flight clock. Loading the office
or routes can fail or be cancelled without replacing a running flight.

### Flight record v7

Extend v6 with `missions: { active, reports }`. The active assignment
and filed reports occupy at most 1,024 rows together. Reserve 3 KiB
per row in advance and reconcile the captured count. Stream reports
in batches of 128. Detach and validate the ledger before reading the
large lists. Check the evidence against the same verified history,
expedition, ship log and seeded authority. Reject malformed envelopes.
Keep contradictory or unverified history out of the live flight.
Verify rank from the reports rather than trusting a stored balance.

Reading v3 through v6 supplies an empty ledger in memory. Keep old
bytes and versions on export and upload. A new save writes v7.
Both local and account paths retain the 128 MiB archive limit, digest
and conflict checks. An import gets a device-local revision. Keep the
voyage at v2 and snapshot at v1. Protect unknown newer formats.

## Shared locations and public discovery

Only `/play` accepts a location query. Use exactly one `observatory`
key from the instrument catalogue, or an unsigned decimal uint32 `seed`
and a canonical `body` ID with optional paired `lat` and `lon` in
body-fixed degrees. Latitude spans −90 to 90 and longitude −180 to 180.
Accept up to 12 fractional digits. Copy at 10 digits at most. Reject
duplicate or additional keys, missing halves, mixed modes, exponents
and queries over 256 characters. Keep mode, intro, sound and self-test
handling independent. Remember a rejected location before consuming
mode or intro. Clear the mixed location keys so a refresh cannot activate
the rejected link. Leave unrelated parameters and fragments in place.
If startup fails after that cleanup, **Restart flight** carries the
preview flag in the current history entry for one retry. Do not
reconstruct the rejected location. A normal reload still resumes
the last flight.

Startup drops known campaign tags before `parseSpot` and replaces the
address with the clean one. Only the exact names in `src/core/spot.ts`
qualify. An unfamiliar extra still invalidates the location, and
`untaggedSpot` may offer **Open clean link** for it. The pilot must choose
that one. Every key has to be unique, and a game option never counts as a
tag. Inspect at most 512 characters. The clean location still has to pass
the original 256-character limit and the usual world, terrain and saved
flight checks. Never show, store or send a tag's value.

Resolve bodies through the seeded authority. Share a circular orbit
clear of air, rings and child spheres or a validated site 25 m above
local terrain with the landing controls active. When offering or opening
a sloped site, check adjacent footprints for movement as the gear settles.
Keep the exact coordinates and the original contact limits. Reject unavailable
destinations and unsuitable ground before replacing the flight. A
rejected location opens the fallback as a preview. Opening either a
valid or rejected location does not load, replace or save a slot.
If there is a local flight, show its details and offer review before
letting a change start an autosave. Identify the fallback explicitly when
the shared destination is unavailable. An unseen remote version remains
subject to the normal cloud comparison and explicit conflict decision.
Keep the original URL for an untouched preview, including the initial
automatic hover. Once the pilot makes a change eligible for autosaving,
remove the location keys so a reload can resume the flight. Retain
unrelated parameters and the fragment.

A remote Sandbox starts its v2 history with an arrival from Sol followed
by the primary. A first primary under `/start/` selects the assisted
home layout for that record only. Resolve identity batches in the saved
layout even when the current flight uses a different one.

Both hostnames serve `/robots.txt` as plain text and `/sitemap.xml` as
XML. The sitemap lists only the custom domain root and `/privacy.html`.
The game document keeps its canonical `/play` URL and permits crawling,
but serves `<meta name="robots" content="noindex">` before any scripts
run. This also covers shared URLs and `/index.html`. Exclude `/account`
and `/api/` from crawling.

## Optional error reports

The server reads `SENTRY_DSN` at runtime. Accept a public HTTPS Sentry
project URL with a 32-character hexadecimal key, the hosted ingest
domain and a numeric project. Missing or invalid values leave all
reporting off. The game build never reads a reporting credential.
For a configured flight, serve a no-store document with one
`meta[name="flight-errors"]` containing that public DSN. Add just its
origin to `connect-src`. Keep COOP `same-origin` and COEP `require-corp`.
Exclude the Railway transfer address, account and public pages, worker
scripts and device checks. Keep the previous policy elsewhere.

The game loads its reporting module independently of flight startup.
Report global errors, unhandled rejections and startup failures. Send
at most six per minute per page. Only a known error class, fixed
description, release, time, random event ID and up to 16 code locations
survive the browser filter. Code locations must be loaded game scripts
with a release filename. Remember only matching paths as scripts load,
even after the browser's resource timing buffer fills.
Discard arbitrary messages, request and user
context, queries, source text, function names and external frames.
Do not enable session tracking, replay, tracing or client reports.

The Node service emits one error envelope per unexpected save or cleanup
failure, limited to one per ten seconds. Fatal process errors bypass that
limit and exit nonzero after a bounded delivery attempt. Only known
server module paths and line and column numbers can appear in the
stack. A disconnected client cannot suppress a later storage error.
Cancelled transfers, expected client errors, stale sessions and conflicts
stay local.
No save format, Clerk key or storage authority changes.

## Flight controls and catalogue names

The active flight ticket supplies audio and a separate Settings control
for the same gate. Only the adopted flight can read its phase or choose
sound after the first volume update. Settings keeps focus in its dialog.
The station's `flights` command opens the flight menu while berthed.
Only **Fly silent** writes `tgu.flightSound.silent.v1` in local storage.
Only a successful enable clears that choice. A new visit never inherits
permission to play audio. `?sound=choice` requests the sound prompt.
Failure to access the preference must leave flight and sound controls
available.

`ReturnTarget` and `MissionBrief` can include a verified `catalogueName`
when a pilot has renamed a world. Search still matches the alias and
the original IDs. The catalogue label, graphics preset labels and fitted
equipment names are for display only. Save and settings formats are unchanged.

## Exploration starts and save slots

The two player-facing modes are Exploration and Sandbox. The existing
Mode type remains the archive and journey key. Exploration from Earth
uses `sol`, Exploration from The Great Unknown uses `unknown`, and Sandbox
uses `sandbox`. Keep these keys on disk, over the wire and in launch links.

The first briefing returns a tutorial choice or a FlightStart containing
the selected key and a uint32 seed. A signed-in pilot choosing a custom
distant start passes through `/play?mode=unknown&galaxy=N`. Consume this
value only for that exact pair of query keys. The existing `seed` and
`body` pair still belongs to shared Sandbox locations. Normal entry and
Continue playing after a transfer still use the latest saved flight.

`EntryIntent` distinguishes ordinary resume, a requested slot and the
Earth Return restart confirmed by the pilot. An occupied requested slot
offers Continue first. Preserve the inspected revision through the first
write, including the empty-slot case. Another tab can invalidate this
selection. A request survives reload as a mode and seed in
`history.state.pendingStart` on that entry, even after the first
scene opens. Refresh before the first save repeats the slot check.
A queued exit write records its local commit ID in
`history.state.startCommit` alongside the request. Consume that ID
once. Resume only the matching, unambiguous write for the same pilot,
mode and seed after the normal checks. If another tab won the recovery
slot and the write failed, keep the requested start.

Hand off that same ID on either `pagehide` or `beforeunload` while the
writer is live. A hidden flush can already have queued the write.
Another tab reserving recovery blocks a new copy. Keep the matching
in-progress write's ID even if the reservation predates launch. Require
the same edit generation and preserve a verified Continue choice during
an uncommitted jump or service. A disposed writer cannot update history.
An offline pilot can resume this entry's committed interruption without
the chooser only when the verified slot follows its base revision and
the write ID, seed, mode and one-use exit receipt agree. Keep the
offline notice in flight. Fresh requests, Continue and checkpoint
receipts still need the offline check.

After Continue or a successful New flight or Load from Flights, retain
the actual mode and seed for this history entry. `pendingQuery` allows
non-default Earth and Sandbox seeds here. Public launch links accept
a galaxy only for The Great Unknown. For a canonical request in history,
sign-in keeps the slot even if the public URL must omit a private seed.
A verified device copy can also carry its local write ID as
`startCommit.continued`. An explicit Earlier checkpoint choice adds
`startCommit.checkpoint`. Reopen only the earlier snapshot belonging to
that exact local write, subject to the archive's usual checks. A jump or
Sandbox service keeps the current choice until a verified save. Check again on every
reload. An unrelated write, a recovery choice, a future date, an account
warning or missing proof can require another decision. A verified new
save, replacement of the active slot or switch to guest clears the
choice. A new menu choice retires the previous ID even when the seeds
match. A confirmed Earth restart retires the old receipt
before booting the new flight. Neither field authorises replacement.
The one-use Earth Return restart needs both the current entry's
`earthRestart` flag and `#fresh-orbit`. A copied fragment alone confers
no authority to start over.

Opening or cancelling a review preserves a shared location. Accepting
Load or New in Flights supersedes the preview. Committing Transfer into
Earth Return ends it too, even without a Fresh orbit decision. Preserve
unrelated tags and fragments.

When switching to another slot, name the flight being left and explain
that the saves are independent. Only describe a replacement in the
destination slot if it has a save. The recovery prompt and rewind action
both refer to the selected slot, including after a selection change.

The lesson reads the current Earth survey, sample and unarmed nodes.
Offer review only for a matching node with sufficient lead and an
eligible ship. After a pre-ignition abort, the same active lesson can
recognise its exact absolute-time node while ignition is still ahead.
Leaving the chart discards the comparison. Recheck the forecast, epoch,
cost and guidance when it reopens. Suggest a minute in the editor.
Accept a committed shorter lead only while ignition is still ahead
and the same forecast passes. Support retiming an unfired attempt and
entering a replacement after expiry. Clearing it before the scheduled
time cancels its reminder. An imported or reloaded node has no
proof of an earlier alignment. Verify a matching completion by firing,
fuel spent and a rise in apoapsis. The optional comparison does not
affect credit. Drafts and the tutorial
state machine stay transient.

## End of flight and pilot input

`Ticks.endCause` reports a terminal loss separately from a manual pause.
A destructive impact commits zero hull to both the ship and its instruments
while retaining the last measured temperature and shield mass. The journey
keeps its initial launch choices through jumps and service. For a restored
Sandbox flight it can derive a fresh approach or orbit from the verified
body and site. Other restores restart their mode and seed.

Only pilot requests opt into releasing a pointing hold on warp. The walking
and docking decks map pitch, yaw and roll through the live settings. The
lesson can suggest a destination to the Autopilot panel without changing
the ship's target. These choices add no save or settings fields.

In closed-deck flight, `Session.messageIsStatus` identifies thermal
and landing reminders, changes to trim and refusals of heading holds.
These yield to critical alerts. Near the ground, imminent impact takes
precedence over other log entries and routine drag reports, including
after Cut or a pilot takeover. Use the ship's radial velocity, clearance
and thrust direction when the landing instruments are no longer active.
The open deck retains its own warnings. Throttle shows delivered thrust.
`LandingDisplay.throttleDemand` preserves a request even at burnout.

For Manual and Level, use signed vertical speed and the acceleration
at the current tilt and trim. Check whether the ship can exceed 0.7 m/s
down within ten seconds and would still exceed that speed at the pads.
Within 5 km, give this risk priority in the final 40 m, when full thrust
cannot brake the ship, or when ten seconds of travel plus full upright
braking would use up the clearance. Above 5 km in atmosphere, also
check a descending surface crossing within one minute of travel at
current speed plus the stopping distance without gravity. Account for
tangential speed, mass, attitude and current thrust before giving the
warning priority. The open panel also checks the braking window in
vacuum, even when the current mass makes hover impossible. Retain an
earlier impact or terrain forecast as the panel opens and allow for
the closer of the sampled pads and the HUD estimate. A rejected Rate
request leaves the prior mode and thrust intact. Clear the weight
warning when the remaining mass permits hover.
These estimates rank the warning. They never set thrust.

During a guided descent on an airless world, check that the ship has
thrust and room to turn and brake. A healthy coast or sideways burn
can have a projected impact without needing intervention. Handover,
fuel loss and controller failure must restore the relevant warnings.
Cut keeps settling telemetry while the gear supports the ship. Rate
warns about the requested speed in the last 40 m. The HUD reuses
one alert readout across samples.

The flight focus callback calls `hud.dismissPanel()` before focusing the
canvas. An accepted command can return to flight in the same event as
the button press. Clean up the current chart or Settings synchronously
so the next key works even if painting is delayed. The flight controller
decides whether to accept the command. Keep the explanation and focus
inside the panel when it refuses.

The committed station and each interpolated presentation keep separate
poses. A sampler may reuse its own pose only at the same port and the
same simulation time. Range, approach safety and readiness still use
the current ship. The mission tracker and visit log read one committed
flight per observation. The target picker copies IDs and labels in
source order, with **No target** first. It retains no borrowed frames.

The Observatory's `scratch` figure includes the current sky band,
footprint offsets and weights, and all four catalogue projection
arrays. The final texture remains in `decoded`. The dimensions, star
order, brightness normalisation and seeded draw order are unchanged.

## Checkpoints, drafts and survey rewards

`trackFlight.checkpoint()` returns the verified flight candidate and an
`approach` value for the committed unpowered path. A clear path returns
`false`, a predicted hazard returns `true` and a possible intervening
encounter returns `'unchecked'`. Only a clear path retires the checkpoint.
For a bound coast, an inner moon cannot affect the path if even its
outer edge at apoapsis stays below the ship's periapsis. Both edges of
each moon's orbital band include its sphere of influence and the full
terrain and atmosphere envelope, whichever extends further.
This test applies to a single coast. Later burns can change the orbit.
`saveProblem()` allows an unarmed over-budget plan to be omitted as a
whole. `problem()` keeps the full checks for service and travel.

`Session.surveySave()` reports local progress independently of cloud sync.
`approach` marks the untouched automatic hover. The pilot sees how to
start saving without a warning to wait indefinitely. An edit ends the
preview, even if the pilot later hovers again. Storage errors and changes
of pilot or slot take priority.
`blocked` warns that autosave is paused. `blockedWithRewards` means the
pilot has already earned a discovery or sample missing from the last
verified checkpoint. During an assisted descent, hover or local contact
before touchdown, `landingWithRewards` directs the pilot to land or
reach open space. This also applies after the temporary receipt expires.
Landing does not itself certify a write. A safe flight with an outstanding reward write is
`pending`.
`Session.saveWhen()` names an ordinary delay, such as "Saves after this
burn". It matches the refusal from `saveProblem()`. Show it in the ordinary
colour only while no earned reward is at risk. An unknown cause returns an
empty string and stays amber. Never name an event that a save might not follow.
The HUD asks without taking a checkpoint. A reward earned when the ship
cannot save gets an unsaved receipt. Keep the warning until the local
writer verifies a snapshot at or after the latest reward generation.
For a safe reward, queue the local interruption copy before starting
the ordinary archive read. If another checkpoint is still saving,
protect the edit against that write and rebase it only on success.
A refresh must still own the same pending commit, or the same claimed
record ID in the same mode on an older copy without a pending commit.
Without an owner use an insert. A queued refresh follows the last
confirmed copy if a prior transaction failed. A superseded request is
not proof of ownership. An occupied slot remains protected.
After a verified write commits, let retirement of its interruption
copy finish before clearing the reward warning and notifying other
tabs. If the pilot changed time warp during the write, the receipt
can still retire its own copy at or before the saved generation,
including a resumed interruption or a copy left by a failed refresh.
Keep later edits dirty and protect any newer copy. While retirement is pending, a new
collection still checks the previous ID.
A failed retirement retains that ownership check. It does not undo the
verified save or suppress the cross-tab notification.
Neither a queued write nor a fresh safe orbit proves the reward was
saved. A cross-tab notification prompts a revision check. It carries
no flight data and grants no write authority. Cloud sync has its own
status. No survey or warning keys are added to saved files.

The browser's revision stamp binds optional `checkpoint`, `unchecked` and `retry`
metadata to the current slot digest. The earlier row is stored under
`['before-approach', mode]`. The corresponding backup, when present,
uses `['previous-approach', mode]` and the displaced flight's digest.
That entry can also identify a backed-up retry and its save date, even
without an approach. The metadata applies only to its owner's exact bytes.
The same transaction moves the rows and the stamp. Checkpoint reads
require a current inspected header and revalidate the earlier row.
They keep the current write revision and cloud cursor. An interruption
can carry the initial launch pose until the first approach commits.
Repairing a damaged slot uses the same initial pose when available.

When a retry displaces another attempt with journal, expedition, station
or mission progress, the same transaction retains the exact flight under
`['preserved', mode, digest]`. It writes a small display record and digest
at `['saved-retry', mode]` and any paired earlier position at
`['retry-approach', mode, digest]`. A restore checks the file digest, mode,
world and inspected revision. A saved retry restored within a retry
sequence keeps the original in the previous-save slot. A restored retry
retains its identity if the pilot first brought back the original flight.
The next retry protects whichever earned flight would otherwise disappear,
including one that a restore moved into the backup. Older attempts remain
exportable. These keys belong to the local pilot archive.

Before an explicit restart, first retry, file import or cloud restore
rotates a previous save out of the slot, retain its exact bytes if it
has earned progress. Check both the outgoing and incoming digests so a
simple swap does not create an extra copy. This includes surveys, orbital
and surface samples, visits beyond the starting system, earned upgrades,
station calls and active or reported missions. A practice landing or
the standard Sandbox equipment alone does not count.

For new preserved flights, write a small local description under
`['preserved-info', mode, digest]` in the same transaction. The optional
`PreservedPage.summaries` maps visible fingerprints to verified display
details. Read at most 16 descriptions per page and keep legacy copies
exportable even without a valid label. Authorise export by the checked
mode, cursor and original bytes. Never use the label to select a file.

If a replacement would displace a damaged backup, use the same bounded raw
encoding and fingerprint as slot repair. Compare the backup again inside
the slot transaction. Keep the exact original under its preservation key
and put the healthy outgoing flight in the previous-save slot. Do not
offer the damaged bytes as a saved retry. A different existing file,
an unsupported encoding or a failed read or write aborts the transaction.

Only the latest flight goes through normal sync. A file preview reports
the body and survey count without guessing an unverified trajectory.
Exported flights and the cloud protocol retain their existing versions.

When a slow initial check leaves interruption storage unavailable but
the device slot opens, repeat the ownership check before adoption. A
selected recovery still uses its own exact ID. The first check has
three seconds. Give a retry five seconds, opening the writer in
parallel on a jump or refit. Cancelling the transition stops the wait.
If the slot is still unavailable and the adopted flight has no
verified save after 900 ms, warn that recovery is unavailable.
An occupied slot remains protected.
After a paid jump, queue interruption recovery synchronously once the
new view is active and before verification or disposal of the previous
view. A rejected view must never claim a save. Keep the pending write identity
when claiming that arrival. A stale tab hiding without an edit must not
rewrite the recovery copy. Recheck ownership on an edit and retire only
the interruption represented by the verified save.

Check recovery ownership again after graphics startup. If the copy
changed, show the updated choices. On a slow first view, expose **Retry
loading** after four seconds. The adapter and device share an eight-second
acquisition limit. A timeout selects WebGL2 without granting a late
device ownership of the canvas. Neither limit changes save verification.

After a cloud check fails, keep the offline status through a pending
retry. A successful list request changes it to checking. Wait for
any upload receipt before claiming the save is current. This also applies
when a device flight opens during a retry or the browser reports that
connectivity has returned. The save endpoint determines reachability.

`driveTrade` computes eligibility and the exact credit from the journal.
Both Exploration starts qualify with exactly one discovery and its dust.
Only a blocking level-one engine or heat shield is eligible. Apply its
credit to Jump drive 1 in the same operation and retain the scanner.
The upgrade action names the item being exchanged. Only the eligible
first drive exchange permits a level decrease in the event log and
history. `dustRange(body)` returns metres for collection, survey offers,
navigation and display. Existing accepted surveys use the same function.

The Survey guide uses the committed flight. After validating the journal
and checking current input, keep an active scan or engaged transfer in
view. Check flight hazards before resuming a solar route or considering
the fare for another jump. Preserve an explicitly selected survey when
it can fund the trip. If fuel is short of even one fare, include the
shortfall and a way back to saved flights. Before proposing a drive
exchange, check for a solar coast or an unsettled planet or moon
approach even if the pilot changed the target. This also applies at
the star where The Great Unknown starts. Use the same outer limit as
Autopilot's **Here · enter orbit**. A second world within survey range
may pay for the drive without giving up an engine or shield upgrade.
On an unsettled pass, use the current range. In a settled orbit, the
guide and journal can also suggest a survey near the next periapsis.
A suggestion never engages a program, spends fuel or makes a trade.

In The Great Unknown, price the drive needed for the remaining fuel.
If the first drive's 500 kg fare is out of reach, include the upgrade to
the 250 kg fare when comparing local rewards and the exchange. Keep the
option of trading before a scan which would otherwise close it.

In Sol, check the _two_ fares for leaving the system and coming back.
If the trade followed by the next survey and dust can fund both, show
the ordering before the second scan. The guide, cockpit and refused
Earth transfer share this advice even for an unpriced refusal. Never
count an inaccessible sample or spend a station reserve twice.

Before suggesting a second scan that would end the shield exchange,
check whether the pilot still needs dust for the drive. If so, agree
on collection access in the guide and objective. For a lower orbit,
budget the fitted jump fare and 100 kg for the station approach.
The pilot must compare this limit to a live quote before scanning.
For a long ellipse, `dustBrake` can instead price one retrograde burn
at apoapsis. Use the engine still aboard, round to the editor's 0.1 m/s
and check the resulting periapsis against the collection margin. Budget
the actual fare and 25 m/s for steering. State explicitly when the
extra 100 kg for the station approach does not fit. Recompute at the
high point. A recommendation never arms the burn.

In bound Jupiter orbit, try the local survey, existing upgrades and
both fares before recommending a moon for the return to Earth.
`jupiterDetour` considers Callisto and Ganymede in that order when
their remaining survey or dust can help. Its 4,800 and 5,300 m/s
screens come from high orbit trials. Neither estimates the current
transfer. An out-of-range Jupiter selection or a moon already sampled
must not hide this option. Preserve a deliberate new target.
Require the pilot to check that the new quote leaves enough
fuel for both jumps at the actual fitted fare. Service and the
Stormwatch lift are separate actions. At either moon, show how to
earn the missing data or resources, buy a drive and return via Sol.

For a resumed unbound solar approach, `canBrake` checks a nominal
finite burn at the quoted reserve, including the mass of that fuel.
Try smaller reserves only if the larger one will not work. Report the
first feasible reserve in m/s. Reduce the quoted remaining fuel when
necessary and request the usual Exploration consent below one jump
fare. If even the smallest reserve fails, return null and warn of a
possible flyby. The pilot still decides whether to engage.

If a moon encounter prevents a fresh departure, the incoming trajectory
can still explain a fuel shortfall. Prefer an affordable alternative when
one is available. The full-tank check for this fallback only rehearses
the incoming pass. It cannot launch a second departure search. An orbit
that is already safe may still be expensive to lower.

`leastAltitudeCost` returns an ideal change in velocity in m/s for
reaching a circular orbit, using the cheaper of the two apses as a
starting point. Autopilot and the dust guide share this calculation.
The guide uses it to reject an unaffordable suggestion early. Only a
live quote accounts for all burn and steering costs.

The Autopilot price names the burn that was actually priced. A failed
transfer can have a correction cost without a complete capture estimate.
The refusal shows the usable Δv after margins. The bar reports the
ship's total before margins and hides the arrival while refused. Keep
the distance unit with its reading at the metre, kilometre and gigametre
boundaries.

When a refill would make an estimate affordable, distinguish in-place
Sandbox service from docking. The Stormwatch and Shepherd warnings cover
departures that can cost more from the berth than from the pilot's orbit.
For Callisto or Ganymede, explain how to request a separate paid lift
and get a new quote. When even a full tank would fall short, limit that
suggestion to orbits below the moons or circular orbits in Io's band
more than two spheres of influence from Io. For Titan, Iapetus and
Phoebe, suggest a fresh departure at Shepherd if the orbit clears
every moon's band by more than four of that moon's spheres of influence.
When the live flight still sees Shepherd within 30 km and a refill
would be insufficient or add less than the approach allowance, tell
the pilot to get clear, let time pass in flight and check again.
These detours require a priced shortfall and a bound local orbit clear
of the surface. They never guarantee a tow, an arrival or a return fare.

The HUD uses the visible guidance state to position time controls.
When the tray and map picker are closed and flight is running, move
the controls next to the countdown during coasting or planning at
widths up to 470 CSS pixels. Respond to the media query independently
of the instrument refresh. Hide tips, Replay and the absence of a
lesson have no effect on a pilot's authority to stop guidance.

The flight sound strip can remain visible when the options toggle
is closed. Account for starting, playing, interrupted and failed
audio while positioning the log and the steering tray. Muting must
leave an armed burn intact.

While the landing deck is open it owns the lesson's space. Closing
it restores the same pending invitation. Landing mode `manual` means
that no local landing assist is active. Use the session's Autopilot
and burn guidance state to identify who is actually flying. A Manual
tap under external guidance hands control back at zero thrust, even
when the local mode already reads `manual`. The deck's own Approach
and To orbit controls keep their names during computer-assisted legs.

A deferred orbital Approach may take several frames. Repeating
Approach preserves the running check or the deck's own descent.
A pilot's coast slows to 1× for the check, even when a burn is armed.
The computer retains control of its own warp. Refusal preserves the
active hold, plan and throttle. Check for a changed trajectory as
well as a changed frame, fuel, mass and engine. Replan the first leg
after a long estimate. The later hover check is still necessary.
Night, Mark and Pace leave this check running. The deck shows the actual
1× pace and remembers the selection for a refusal. X, Cut and Disengage
withdraw a pending request, even when no assist has taken over. Closing
the deck before the handover cancels a pending request too.
Show the fuel check and its cancellation beside the gauges using
`LandingDisplay.approachNotice`. Safety warnings have priority. The
cancellation can last five seconds, clearing on a fresh request.
Closing after engagement keeps guidance active. If a separate Descend
and hover already owns the flight, keep its chosen height. At hover
the pilot can choose Approach to continue down to 8 m.

On pause, local guidance can coast with zero measured throttle.
`canBrake` checks the available Δv against the fall, braking, drift
and a settling allowance. The ascent check above the atmosphere budgets
the remaining speed to reach orbit. For Rate, budget the remaining drop
and the cost of maintaining a requested descent. Allow for a slow powered
arrival on deployed pads and for liftoff. Between 40 m and 5 km
include the fall back from a bound climb. In air this check covers
slow descents and climbs in free flight. Allow for drag on Rate
without assuming denser air below. In dense air the vacuum braking
estimate no longer applies after Approach takes control.
Budget the controller's braking and taper to 8 m and a 16 s Settle.
For Rate, Level and Manual allow 15 s of hover to switch modes.
Only suggest Auto → Approach over a clear site with room to brake,
little tilt or drift and at least 5 s of estimated spare hover. An
urgent braking warning has priority. Outside the local controller's
drift or thrust limits the fuel check estimates an ideal stop. These
warnings neither switch modes nor guarantee a safe landing.

For a nearby station, the altitude quote checks an immediate lowering
burn before offering Engage. A close alignment through the fender
blocks it. In the wider lane, check the crossing time when drift
would take the ship clear by cutoff. Include ships already alongside.
Check sideways drift between the front and rear faces during alignment
and the burn. The resulting caution lets the pilot proceed. The estimate
covers departure in the current port frame.

When the landing keys change after a pointer choice of Approach or
To orbit, ignore repeated pointer clicks within 12 CSS pixels of the
original tap on the returning direct modes for 500 ms. Measure from
the return of those keys, renewing the interval on each repeat. Keep
Cut, keyboard activation and deliberate taps elsewhere available.

During a visible low approach at or below 40 m, the optional
`LandingDisplay.siteHazard` includes room for the feet to move as
they settle. Use it alongside `reading.hazard` for advice. Only the
actual footprint governs contact. Keep sideways Rate instructions
across changes in ground height. At 5 m or less with low clearance,
call for Zero rates and a climb before further lateral motion. Rate
holds a vertical speed relative to the body. It cannot follow terrain.
Outside safe gear handover, a nonpositive pad gap counts as impact
even if the ship's radial speed is positive.

In vacuum, budget the selected descent to 40 m and the final drop at
0.5 m/s unless the selected Rate already meets touchdown limits. Count
the time to switch modes and settle from the 8 m Approach hover. Keep a
warning visible through low hover and trim. Recommend Settle only over
clear ground with enough estimated fuel to finish. An urgent brake or
gear warning takes precedence. Preserve touch positions as Rate enables
Settle on short portrait screens. Keep Launch and Step outside within
reach after the pads support the ship.

Settle clears both lateral targets. At more than 5 m over a clear
site, a slow traverse in Rate may brake during the descent. Limit the
suggestion to a target of at most 1 m/s, drift at most 1.1 m/s and
tilt below 10°. When only a short unpowered drop might save the ship,
show the risk alongside Try Settle. For faster drift or near the
pads, ask for Zero rates first. Show that the ship is braking, then
offer Settle when the remaining descent can absorb the drift. Do not
repeat the stop command once the target is zero. The display allows
for the controller's small tilt during braking. The actual touchdown
limits are unchanged. Move off rough ground before settling.

On the pads, check whether the active survey can continue here. The
scanner needs nonnegative mean height. Even an empty tank allows a
first scan and dust collection from a suitable site. Disable Launch
when dry. For a reachable reading above a valley, allow fuel for Rate,
Zero rates, the survey and a return via Approach and Settle. Keep the
target in metres of Pad gap and the live speed visible near the slider.

Check thrust, air, the orbital goal and the ascent controller's fuel
estimate before recommending To orbit. If that fails, an affordable
vertical climb may still clear both high terrain and the atmosphere.
Service requires Sandbox. For an Exploration jump, budget for the
necessary fares and journal space. A quote still needs confirmation.
Show saved flights when none of these actions is available.

The pilot can open Flights directly from the landing controls. On
support, keep the next field or filing action even if the fuel warning
disables Launch. Use the same equipment names on the review, receipt
and mission. Price any drive purchase or trade-in using the available
balance and the engine the pilot will have after the trade. For two
jumps allow space for both arrivals and a new planet in the journal.
The first bearing on a small moon can come from a climb in scanner
range even if the moon has no room for assisted orbit.

`Session.firstBearing` exposes the first recorded proof while Two bearings
awaits its second scan. It is borrowed for display. The proof already
travels in the mission ledger. Restoring it requires no new save field.

On small airless moons without room for assisted ascent, the mission
checks launch latitude and a conservative fuel reserve for the turn.
During a rising coast, `surveyCourse` checks the body, angle, clearances,
remaining time to point, and the predicted apsides after the rounded
impulse. **Survey course** in the paused Orbit chart can fill an empty
draft. The pilot still chooses Add burn and confirms execution. The
forecast is an estimate. Tides and finite thrust change the actual path.
The board and scanner reserve their time-warp advice for a clear, bound
orbit with the engine off and no queued burn.

`MissionScene.ascending` is true while the surface pilot is in To orbit.
The mission office reads the mode even with the panel closed. The board
and the flight strip describe the active climb until the controller
finishes or releases it. The pre-launch estimate still sets the offer
before the pilot chooses a mode.

When a pilot has one reading on a small moon, the impact warning can
carry the next survey action. An unassisted flight there with no
queued burn, clear orbit or clear departure has a 100× ceiling. It
returns to 1× when falling within 4.5 km of the ground. A vertical
escape prompts a check once. A second warp request can resume that
coast. A departing path with periapsis above the terrain can keep
its speed, even if the ship is still descending toward periapsis.
The pilot chooses when to use Approach. An active engine fault or
a need for immediate braking takes priority.

`MissionScene.zeroRates` reports zero targets on all three Rate axes.
The ship can still be moving. `MissionScene.approaching` reports local
Approach even when the panel is closed. Both come from the active
controller. Neither adds a field to saved flights.

After an interrupted survey burn, check sideways speed relative to the
rotating ground. Above 75 m/s, guide the pilot to Rate → Zero rates.
Keep the braking instructions through the 45° crossing and small
changes in vertical speed. At 75 m/s or less offer Auto → Approach.
This leaves room for drift to rise during the coast before braking.
Approach still enforces its 80 m/s limit throughout descent. A short
phone shows the path through Modes when Rate is behind that menu.
Reveal the braking controls on entry and Auto at handoff, then leave
scrolling to the pilot. Show the active approach until low hover.

Treat 75 m/s as a goal. Drift can rise while the ship turns.
If the pilot selected Zero rates early on a descending pass, ask
for Cut and a coast to 4.5 km of Pad gap. If the turn itself
produced a clear orbit, ask for Cut so Rate does not brake again.
Point back to the next reading, including closing the panel when
it covers the target picker or Scan. Retain both readings for filing.

While Rate holds a survey flight, gravity can slow a climb with the
engine at 0%. Keep the throttle reading at zero. On the closed panel
view, pair a noncritical impact or terrain forecast with the next
survey action through both coasting and braking. When there is no
matching action, keep the reminder for reopening Landing controls.
Critical warnings, refusals and receipts retain their priority.

At a free Rate hover within 5 m, a sideways move can add 11 seconds
to the fuel warning. Uneven ground adds the same allowance within
5.2 m, even when holding position. Keep this allowance
through a low Settle while moving or over uneven ground. Over a clear
site, keep the separate stop until the drop alone would leave less
than three seconds of hover fuel. After Zero rates, show Stopping drift
while at least 15 seconds of hover remain beyond descent and braking
and drift is at least 0.08 m/s. With less time, Settle can combine
braking a slow drift with descent. Gear limits and fuel use are unchanged.

Over uneven ground, a powered Settle or slower Rate descent calls for
Zero rates from 5.7 m down to 3.5 m. That allows four seconds at
0.5 m/s and 0.2 m for sampling and changes in clearance. The 5.2 m
hover and fuel thresholds stay fixed. Use the same stop instruction with or without
a fuel warning. After the pilot selects zero vertical speed, keep the
slow sidestep available in powered free flight above 3 m when the
projected stop also clears 3 m. Estimate the stop from the current gap
plus vertical speed divided by the Rate damping of 1.5/s. This assumes
unchanged ground height. A steep slope or unsafe move can still call
for a climb.

In a powered Rate hover, keep **Zero rates once clear** while moving
sideways over uneven ground. Above 5 m through 40 m this also applies
on a steep slope. Allow tilt under 27° there so Rate can make its
normal turn, provided the vertical component of full thrust can still
support the ship. At or below 5 m keep the 10° limit and only offer
the low sidestep over uneven ground. Limit the target to 1 m/s and
drift to 1.1 m/s. The projected stop must clear the 3 m gear margin.
With less than three seconds spare the crossing cue can shorten to
**Move until clear**.

For a low climb away from rough ground, set Vertical to +1 m/s.
While rising slowly with no sideways target, advise Zero rates at
7 m, then Zero rates to hover. Low fuel can call for stopping sooner
above 5 m or rule out another move. Launch at +3 m/s has its own
departure instructions. After Zero rates, short portrait screens
show the Rate axes over rough ground and Settle over a clear site.

If a pilot already sees the command to stop on a clear patch when
the fuel warning appears, keep that command only while a slow,
powered crossing remains clear between 5 and 40 m. Require enough
Δv for drift plus local gravity times the descent at 0.5 m/s and
six seconds for the two taps. A hidden prompt does not count.
With a shorter reserve, Settle may need to brake while descending.
No cue forecasts the next footprint or takes control of the ship.

Landing contact uses Rapier’s internal edge correction
on the terrain. It leaves the terrain heights, three-pad test,
120-tick hold, crash limits and saved footprint unchanged.

The optional Session.trayInstruments flag moves the side readouts into
the steering tray in the cockpit on a phone up to 470 px wide and
480 to under 640 px high. During Pause the keys move up to make room
for sound and credits, so the same layout applies through 830 px high.
Returning to flight restores the active layout. The landing panel and
exterior camera keep their own layouts. The readings use the same live
flight as the physical display. Pe is the orbital periapsis
minus the radius of the primary. A uniform masks the old legends, leaving
the horizon in place. No new texture is needed. Closing Controls restores
the physical legends. The flag is presentation state and is never saved.

On an account host the introduction uses the same selection and guest
keys for the hero note as for Continue playing. The public fallback
describes who can use cloud saves. A returning guest sees where the
local save lives. A selected pilot sees when sync is available. This
is not a live session or upload check. No request or save read is
needed beyond the existing key checks.

Pausing clears physical input. The landing instruments keep the last
assisted power reading across Resume until the next simulation step.
Changing mode, Cut, a throttle adjustment or loss of available thrust
can replace it sooner. It is display state only and never drives thrust.

With the panel closed during a controlled high survey hold, the
Impact or Terrain forecast includes the route to Cut. If the two
bearings separate enough to allow a reading during the hold, the
forecast names Scan at 1× instead. If the pilot has changed targets,
it first names the need to target the survey world. The same strip
gives the drift goal or the way to Approach as the pilot brakes.
If Rate reaches a clear orbit, the assignment itself tells the pilot
to Cut. These cues replace the standing surface reminder on the
survey world even when Rate coasts at 0% throttle. If the forecast
has no matching survey action, keep the reminder about where to
find the controls. Timed receipts and heading refusals still show.
The hold does not acquire the priority of an unsafe descent.

`createFlightAlert` returns delivered throttle as an unrounded
percentage. The flight readout, cockpit and planner show `<1%` for
positive throttle below 1%. The landing panel uses tenths and shows
`<0.1%` below that resolution. The flight and cockpit fuel gauges
show `<1 kg` for the last fraction of a kilogram. Zero fuel still
means zero delivered thrust even if a command remains active.

While coasting around the first survey world, the ordinary impact
or terrain forecast carries the next bearing action on the same
line. Retargeting and Scan work without fuel. An empty tank rules
out directions to burn. A live descent warning still takes priority.

After the second reading, the manual warp check uses its body and
time from the active Two bearings order or the latest filed report.
It applies the existing survey crossing limits while the ship is
bound to that body and less than one current orbital period has
passed. A clear orbit, an outbound escape or an old report does not
acquire a new lock. The check runs on the warp command and during
the coast. It needs no new field in the save.

For the landing panel, leave the last 40 m fully powered in the
estimate. When a fixed throttle lets the ship climb, include time
to select Approach and coast to the peak. Suppress that suggestion
if the rise would take the ship above 5 km. In Manual or Level
with drift below 0.5 m/s, follow a bound rise or unpowered return
through the 4.5–10 km band. When the reserve allows, show Cut, then
the coast to the peak or back to 5 km. Recheck Approach on return.
An urgent braking warning takes precedence over fuel advice.
The panel never applies thrust or changes mode on the strength of
an estimate. A long powered climb beyond this band can run dry
without another warning.
