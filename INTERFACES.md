# Shared interfaces v1

[world.ts](src/core/contracts/world.ts) and
[runtime.ts](src/core/contracts/runtime.ts) are normative. Import types from
src/core/contracts. The integrator owns them. Send a proposed diff, units,
affected consumers, migration and tests as an interface change request before
depending on a change. No imports of another stream's internals. The
composition root injects dependencies. Index modules expose these functions
as their milestones land. Missing subsystems use typed fixtures in tests.

## Coordinates, time and precision

- SI metres, kg, seconds from J2000.0 TDB, kelvin, pascals and radians.
  FOV alone uses vertical degrees. GMs are in m³/s². Atmospheric density is
  kg/m³ at zero height. Energy is specific orbital energy in J/kg. Rings
  use centre radii. Colours are packed sRGB 0xRRGGBB. Spin is signed seconds
  per turn, negative for retrograde when tilt is expressed with north up.
- Right-handed ecliptic J2000, +X toward the equinox and +Z north. Intrinsic
  orbit rotations Rz(node) Rx(inclination) Rz(argument). Unit quaternions
  xyzw map local to parent, camera/ship look down local −Z with +Y up and
  +X right. Angular velocity is body-local rad/s. Body spin is around local
  +Z. Apply the surface rotation separately from translational frames.
- Frame objects have stable identity and inertially parallel axes. Sum
  differences only to the lowest common ancestor, excluding that ancestor.
  Reject disconnected trees and cycles. The galaxy root is a zero offset.
  A star system carries the stellar offset from Sol, planets orbit the star,
  moons orbit planets. Local tangent frames have their origin on the surface
  and include spin velocity. Rotate axes after translation. Never add a
  galactic offset then subtract it to recover metres. Only camera-local
  coordinates enter GPU buffers. Rebase at 1 km from a cached origin or on
  SOI change. Invalidate motion history on discontinuities.
- JS numbers or Float64Array for simulation, including worker exchange.
  Rapier receives only local contact proxies. Feed contact impulses back
  into doubles. Capture previous/current snapshots at 60 Hz wall-clock.
  Interpolate render state at alpha in [0,1), re-expressing snapshots in a
  common frame. Discard backlog explicitly on hidden-tab resume. Warp
  multiplies simulation time only. Clamp the requested interval *before*
  fuel consumption for thrust, SOI, contact, atmosphere and node boundaries.
  Pilot.command uses the accepted substep only. Never extrapolate through
  a crossing. Update time by StepResult.seconds, then sample ephemerides.
  In accelerated coasting, state and fuel remain continuous at handover.
- Finite positive q and mu. For e = 1 propagate Barker's variable from epoch
  with rate sqrt(mu/(2 q³)). For e > 1 use positive magnitude q/(e−1) for
  mean motion. Never normalize an unbound mean anomaly. Predict from copies
  on demand, with inertial states in the frame named by each point. Burn
  components are m/s along velocity, orbital normal and outward radius
  respectively, applied at absolute time. Null marks unbound quantities.
- Hot-path outputs are caller-owned and distinct from inputs. Reuse vectors,
  controls, snapshot records and visual nodes. Recompute trajectory and
  debug strings at bounded cadence outside the hot path. Dispose listeners,
  buffers, materials, workers and audio graphs on replacement.

## Public exports and ownership

The signatures below use the linked types. A worker can add private helpers.
All init failures are surfaced to the caller. Async operations reject on error.

| Owner | Public exports |
| --- | --- |
| W1 | createLoop(callbacks: LoopCallbacks): Loop, relativeState(from: Frame, to: Frame, out: State): void giving from minus to, createRandom(seed: number): Random, createInput(canvas: HTMLCanvasElement, dispatch: Dispatch, settings: Settings): Input, createJobs(): JobPool |
| W2 | createRenderer(canvas: HTMLCanvasElement, worlds?: WorldFactory&lt;Object3D&gt;): Promise&lt;Renderer&gt; where Object3D comes from three/webgpu. A missing factory allows an empty scene. |
| W3 | solarSystem(): StarSystem, createUniverse(seed: number, random: Random, jobs: JobPool): Universe |
| W4 | propagate(orbit: Elements, mu: number, time: number, out: State): void, describe(state: State, mu: number, out: Orbit): void, createDynamics(system: StarSystem, surface: Surface): Dynamics |
| W5 | createWorld: WorldFactory&lt;Object3D&gt;, surface: Surface. W2 translates and rotates the root. Camera and light arrive in unscaled body axes. |
| W6 | createPilot(): Pilot, createShip(frameId: string, initial: State): Ship |
| W7 | createProgression(mode: Mode, seed: number, saved?: Journal): Progression |
| W8 | createHud(root: HTMLElement, dispatch: Dispatch): Hud |
| W9 | createAudio(random: Random): CockpitAudio |
| W10 | External tests consume the public exports and actual accessible browser controls. No production backdoor. |

## Runtime and data lifetime

Body IDs are stable lowercase strings. Reserve sun, earth and moon. Generate
globally unique procedural IDs from seed, signed cell and index. Cell edges
are 10 light years, indexed with floor, Sol at the origin. Use 9,460,730,472,580,800
metres per light year. Stream catalogue cells within 100 light years and
filter duplicate sources at the boundary. Use one seeded generator with
domain-separated keys. Quantize transcendentals for serialized results and
compare canonical bytes across engines. Save immutable facts and player
state in IndexedDB with a schema version. Validate all fields on load.
Cache regenerated data separately, keyed by generator version and seed.

Only the composition root dispatches actions into simulation and storage.
UI callbacks request state changes. Session is a borrowed, read-only view.
Normalize heat, integrity, scan progress and volume to [0,1]. Cooldown is
in simulated seconds. The controls use positive pitch for nose up, positive
yaw for nose right and positive roll for right wing down. Surge is forward.
Input clears on blur. While a dialog owns focus, ignore flight keys. Audio
unlocks only on a user gesture. Narration, if added, has text equivalents.
Backtick toggles sampled per-subsystem stats. No UI framework owns the loop.
