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

## C101 R2 · Random streams

The previous Weyl generator placed every stream on a 32-bit cycle and
allowed a root seed to cancel the first key byte. This revision changes
the output sequence. Version future changes with the universe generator.

- Hash ASCII `ROOT` followed by the public uint32 seed in little-endian order
  with BLAKE2s-256 (RFC 7693). A child hashes ASCII `FORK`, all 32 bytes
  of the immutable parent digest and the exact UTF-16LE key, without a BOM,
  normalization or surrogate replacement. Each path component gets a fresh
  digest, independent of draws. Fork during setup, as hashing uses scratch
  storage proportional to the key length.
- Seed xoshiro128** with the first four little-endian digest words. Replace
  an all-zero draw state with [1, 0, 0, 0]. Each uint32 or next call advances
  that same four-word buffer once. next divides the unsigned word by 2³².
  Forks select starting points on a 2¹²⁸−1 cycle. Overlap remains possible.
  Keep stable IDs separate from random output.
- On b59efd6 the pairs (0, '1') and (3, '2') matched, including with
  ',0,0' appended. Both pairs now differ. For root 0xbadcafe and 200,000
  star/i keys, four-word windows at offsets 0–2 had 20 repeats before and
  zero after. The unit regression also checks a common nested 'planet'
  key and found 800,000 distinct two-word windows across both levels.

Boat evidence for R2 lives in ignored artifacts/w1/clock-r2/. Formatting,
lint, strict build, 29 unit tests and 15 end-to-end checks passed. Vite
warns about the existing render chunk. To repeat the independent checks,
place the evidence folder at ~/clock-r2 next to ~/tgu. From ~/clock-r2 run
`python3 oracle.py`, `node browsers.mjs`, `node regression.mjs` and
`node --trace-gc draws.mjs`. Python uses hashlib and sequential integer
state updates. Chromium, Chrome, Linux WebKit and Firefox each matched
15 × 32 words mixing both draw methods. The warmed Node 24 run showed
no collections during 100 million draws. This probe excludes fork setup.

## Original Boat evidence (before R2)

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
