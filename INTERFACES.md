# Shared interfaces v1

[world.ts](src/core/contracts/world.ts) and [runtime.ts](src/core/contracts/runtime.ts)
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
  per system and a second identical tree for presentation. Each owns a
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
2. The root retains previous/current simulation states. Limit the requested
   duration to the next burn, and to 1× for active propulsion. Pilot.plan
   freezes propulsion inputs and never mutates the ship. W4 may sample
   accelerationAt repeatedly at any elapsed time in the trial. Advance
   writes translation only up to the first event. Commit attitude and fuel
   exactly once via Pilot.commit for StepResult.seconds. Advance absolute
   time with compensated summation, change frame and sample the sim tree.
   On an approach, SOI, atmosphere, surface or burn boundary, discard unused
   warp time and show a drop to 1×. Do not catch up that remainder. A zero
   interval requires an event and consumes no fuel. No retry loop per tick.
3. The root computes renderTime = previous.time + alpha × (current.time −
   previous.time). Stamp Dynamics.presentation at renderTime. Re-express both
   ship endpoints in one body frame at their respective epochs, interpolate
   position/velocity and slerp attitude. Reset both snapshots on a jump.
   Renderer.draw gets this presentation Session with flight.time = renderTime,
   the matching camera, and sources from the presentation tree. Use that
   time for WorldVisual.update, spin and lighting. realSeconds is wall delta.
   Never stamp simulation objects for presentation. Gameplay sees tick state.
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

| Owner | Named exports |
| --- | --- |
| W1 | createLoop(callbacks: LoopCallbacks): Loop, relativeState(from: Frame, to: Frame, out: State): void giving from minus to, bodyRotation(body: Body, time: number, out: Quaternion): void, createRandom(seed: number): Random, createInput(canvas: HTMLCanvasElement, dispatch: Dispatch, settings: Settings): Input, createJobs(makeWorker: WorkerFactory): JobPool |
| W2 | createRenderer(canvas: HTMLCanvasElement, worlds?: WorldFactory&lt;Object3D&gt;): Promise&lt;Renderer&gt;. Object3D is from three/webgpu. Omit factory for an empty scene. |
| W3 | solarSystem(): StarSystem, createUniverse(random: Random, jobs: JobPool): Universe |
| W4 | propagate(orbit: Elements, mu: number, time: number, out: State): void, describe(state: State, mu: number, out: Orbit): void, createDynamics(system: StarSystem, surface: Surface): Dynamics |
| W5 | createWorldFactory: CreateWorldFactory&lt;Object3D&gt;, surface: Surface. W2 places and rotates the root. Camera and sun direction arrive in unscaled body axes. |
| W6 | createPilot(): Pilot, createShip(frameId: string, initial: State): Ship |
| W7 | createProgression(mode: Mode, seed: number, saved?: Journal): Progression, createSaveStore(): SaveStore |
| W8 | createHud(root: HTMLElement, dispatch: Dispatch): Hud |
| W9 | createAudio(random: Random): CockpitAudio |
| W10 | Test public exports and browser controls. Only the opt-in self-test uses a lazy production diagnostics module. |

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

M3–M8 signatures are previews. Before each dependent implementation, approve
the detailed changes for contact mass, attitude, drag, heating and damage,
autopilot and multiple-node UI, binary barycentres, scanner cancellation,
jump resource transactions, upgrade effects, save migrations and diagnostics.
No feature is removed by staging these reviews.

## Opt-in device measurement

The root lazily imports W10 diagnostics only for `?selftest`. Its adapter
exposes `read(): Session`, `metrics(): Stats`, `dispatch: Dispatch` and
`onFrame(callback: (stats: Stats) => void): () => void`. Stats are borrowed
counters for the current frame, including timings, LOD events and validity.
Use the same flight code in a fresh memory-only Sandbox with deterministic
start and input replay selected by the root. Never open player storage or
provide a privileged state setter. W10 consumes public controls and read-only
samples. See tasks/w10/MEASUREMENTS.md for pass conditions.

Before device implementation, the lead must land the typed adapter in A003.
W10 exports mountDeviceTest(root: HTMLElement, adapter: DeviceAdapter):
DeviceTest with dispose(). The root owns scenarioVersion and deterministic
replay controls begin(scenario): Promise<void> and end(): void, restricted
to high, low, heap, terrain and native in tasks/w10/MEASUREMENTS.md.
FrameSample refines Stats with frame and gpuFrame indices, timestampMs,
simulationMs, submissionMs, synchronousMs, gpuMs, gpuDisjoint, heapBytes,
terrainCrossing, routeComplete, valid, backend, width and height. Pass the
exact build sha, startupMs, startupBytes and cold flag as adapter fields.
Read-only applies to state and counters. Dispatch uses public controls only.
There is no mutation interface for the starting state.
