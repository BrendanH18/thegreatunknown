# Field archive · 21 December 2026

Built on `a874b862` in `/tmp/game` on Boat `bx_wg43aezq` with the supplied
dependencies, Node 24.22.1 and pnpm 10.34.5.

## What changed

- Verified local reads and streamed restores expose v5 in memory. A v3
  flight starts in space. A v4 flight retains its surface checkpoint.
  Neither read changes the stored bytes, digest, revision or cloud base.
  A transfer keeps the source format and assigns the next device revision.
- The verifier detaches and freezes the walker and up to 2,048 samples
  before any lookup. It checks the landed frame, heights, heading, distance,
  kinds, chronology and unique locations, including poles and the date line.
  The voyage replay checks a landable body in the system occupied at
  collection time. A verified visit or legacy landed prefix is required.
  A full event log can omit a landing. When a first landing is recorded,
  samples must follow it unless the prefix already starts on that body.
- The streamed codec admits five lists for v3 and v4, six for v5. The upload
  API accepts those three versions. Signed zero survives the codecs.
  A later format stays out of recovery even with a damaged checksum.
- Sandbox service uses the same verifier. It budgets 448 bytes per sample
  before capture and compares the field log again at confirmation.

## Checks

The final run passed 451 tests in 41 files, including all 20 cloud checks
and a 128 MiB upload. TypeScript, ESLint, Prettier and the Git whitespace
check passed. Run from the staged checkout with a disposable local PostgreSQL
database in `TGU_TEST_DATABASE_URL`. The test used a loopback-only
`postgres:16-alpine` container with temporary storage and removed it on exit.

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"
pnpm exec vitest run --silent=true src/game src/flight tests/cloud.test.ts tests/m6-progress/journey.test.ts
pnpm run typecheck
pnpm exec eslint --max-warnings 0 $(git diff --cached --name-only -- src tests tools)
pnpm exec prettier --check $(git diff --cached --name-only -- src tests tools)
git diff --cached --check
```

## Integration

The archive lifecycle tests substitute the device storage calls and inspect
the exact write arguments. Account tests use synthetic sessions and a local
bucket fixture. The lead owns browser checks with real IndexedDB, writing
v5 snapshots, reporting `fieldSamples` from the live log, checking the
physical ship and boots against the terrain, and verifying the hosted build.
The isolated base still writes v4 snapshots. The updated browser expectations
require the lead's integration.
