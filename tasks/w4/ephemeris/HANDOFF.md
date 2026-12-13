# W4 ephemeris and frame switches

Review the delta from 045ddd0. Both exports in `src/physics/ephemeris.ts`
are W4 internal. Later `createDynamics` should call `createEphemeris(system)`
separately for simulation and presentation. Use an independent tree for
prediction trials. Drop the trees on system change. No runtime wiring,
contract changes, third-party dependencies or visual changes here.

- Each single-star tree starts at J2000 and owns its body data, frames
  and scratch vectors. Borrow frames by ID. Sample at absolute TDB seconds
  before reading. Failed samples leave the last complete stamp intact.
- Inputs are parent-first, bound and non-intersecting with their parent.
  The fixed stellar offset is already in metres. Relative orbits use summed
  GM. The static Laplace SOI uses a × (child mass / parent mass)^(2/5).
  The star has infinite SOI. The zero galaxy frame is outside the sources.
- `switchFrame(state, from, to, out)` uses W1 relativeState at one epoch.
  Supply two frames from the same tree and caller-owned output with separate
  vectors. In-place translation is supported. Body spin never rotates these
  axes. Use W1 bodyRotation for surface poses.

## Boat evidence

Linux x64, Node 24.22.1, bx_htbb8d4j. Ten new tests include independently
solvable inclined circular orbits, a retrograde equator, failure rollback
and disjoint trees. All 52 unit tests and strict typecheck passed in
development. See ignored `artifacts/w4/ephemeris/` for exact head checks,
input hashes, CPU profile and five raw GC traces.

The probe used a temporary archive of W3 35176eb, all 33 Sol bodies.
Run `node --expose-gc --trace-gc src/physics/ephemeris.probe.mjs /tmp/w4-sol/src/universe/index.ts`
with that archive extracted under /tmp/w4-sol. Omit the last argument
after W3 lands. Add `--cpu-prof` before the script for the sampling profile.

- Median 13.13 µs per simulation + presentation pair over 100,000 pairs,
  and 67.96 ns per Earth–Moon round trip over a million pairs. Propagation
  dominated CPU samples. No collections inside the warmed measured loops.
- Heap used increased by about 2.18 MB per 100,000 paired stamps and
  12–21 kB per million round trips including instrumentation. Switches
  use scalar locals and caller storage. V8 can still box timestamps.
  These are heap deltas and Linux CPU results only.
- At 4,097 epochs over a Julian year, maximum Moon round-trip errors via
  Earth were 2.85e−8 m and 7.28e−14 m/s. Via the Sun they were 1.45e−5 m
  and 7.28e−13 m/s. Prefer nearby frames for local work.

## Follow-up

Ship advancement, boundary detection, rails, thrust, contact, interpolation
and prediction remain separate. Phobos's Laplace SOI is smaller than its
mean radius in this dataset. Test approach and contact independently of
SOI entry. No artificial radius floor is applied. Binary systems and
unbound catalogue bodies require later modelling decisions.
