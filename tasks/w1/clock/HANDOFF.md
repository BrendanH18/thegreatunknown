# W1 clock, transforms and seeded streams

The four card exports live in src/core/index.ts. The composition root still
owns integration, warp, interpolation of simulation snapshots and recovery.
W2 owns GPU rebasing. This increment has no visual output.

## Use

- Call start() for browser RAF and visibility handling or drive tick(ms)
  manually with finite, nondecreasing timestamps. Start, stop and visibility
  changes clear the baseline and remainder. The first frame renders at zero
  elapsed time. Disposal is terminal. A callback exception stops the loop
  and propagates to the caller. Reuse stats() as a borrowed view. Steps,
  realSeconds and alpha describe the frame. droppedSeconds is cumulative
  across runs and counts only whole ticks shed by the eight-step cap.
- Use distinct output buffers. Frame identity is by object, including roots.
  Both parent chains must be acyclic. The rotation assumes a unit northern
  pole and SI spin as specified. Extreme epochs remain subject to double
  rounding in primeMeridian + spinRate × time.
- The generator uses a uint32 Weyl counter and fmix32. Fork keys are exact
  UTF-16 strings. Derive streams during setup. Version any algorithm or key
  changes with the universe generator. A 32-bit seed can collide, so keep
  stable IDs separate.

## Boat evidence

On bx_f7tsfgb7 the implementation passed formatting, lint, 22 tests and the
strict production build. The tests include an hour at 144 Hz, a 4,097-sample
altitude sweep, a cross-product rotation oracle and independent Python
golden vectors. Browser scheduling uses a fake RAF and visibility events.
Real device lifecycle and performance remain integration checks.

See ignored artifacts/w1/clock/ for the exact checked revision, checks.log,
oracle.py and the Node 24 microbenchmark. Place profile.mjs beside the tgu
directory in a sibling evidence directory and run
`node --trace-gc --expose-gc ~/evidence/profile.mjs fractional` or use
`integer`. Both run two million warm-up callbacks, then time one million
ticks with one RNG draw, rotation and frame translation per render.
The hot paths reuse storage. A preliminary Boat run took 74 ms with integer
times and 87 ms with fractional times. Only the latter showed scavenges
during measurement (29). V8 can box fractional numeric arguments. These
synthetic traces cannot establish zero engine allocations on every runtime.
