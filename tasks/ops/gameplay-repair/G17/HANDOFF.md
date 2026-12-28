# G17 · Keep the previous flight on a duplicate import

The lead repeated the [blocked replacement](webkit-blocked-import.png)
on `700093bc` in Linux WebKit using an isolated panel fixture. The
test checked that the damaged backup
and the most recent usable flight both survived the refusal.

Importing the current flight again leaves the device revision, date,
checkpoint, retry history, previous local save and pending upload alone.
The pilot sees that the flight is already saved. The incoming file still
has to pass world and physical start verification. The archive compares
the file bytes, allowing for the local revision assigned by an earlier
import, and checks the current bytes and revision counter again before
returning. A stale offer fails. Cloud restores, browser transfers and
explicit local restores keep their existing commit paths.

## Damaged backups

The 8 MiB limit applies to the complete raw preservation encoding of a
damaged row. Healthy archives retain the existing 128 MiB limit. IndexedDB
returns the stored structured clone as a whole. The existing repair and
binary export paths both require a bounded, lossless encoding of that
clone. A backup beyond the limit or with an unsupported structure stays
in place and blocks a replacement that would overwrite it. No truncation,
deletion or new recovery format was introduced.

The import panel explains the refusal. A first retry that cannot save
warns that new progress remains unsaved. **Export** in **Saved flights**
copies the current saved flight. It cannot rescue the oversized damaged
backup or the unsaved edits. This remains a synthetic storage failure.

## Checks on Boat

The assigned sandbox `bx_zfvsupd2` ran the source, tests, tools and public
files from `c3a2d298` plus this change. On the original implementation
the duplicate tests reached the write path. Chromium kept the oversized
backup but only showed the generic verification error.

* All 130 tests in the six archive suites and `tests/flightResume.test.ts`
  passed. They cover stale offers, a legacy writer changing only the row,
  a rejected final comparison, the original file and a new export,
  checkpoint metadata and a blocked first retry.
* All 56 Chromium and Linux WebKit cases passed. The two-device journey
  reimported the original file after a simulated account transfer and
  sign-out. The guest slot and its previous local save stayed unchanged.
  A pilot archive retained the queued upload through a duplicate import.
  A separate test inserted a damaged 8 MiB + 1 byte backup. The refused
  replacement preserved its exact contents and the exported flight.
* Type checking, the production bundle, changed-file ESLint and Prettier
  passed. Vite warned about large chunks. The eight source and test
  files matched the Git object hashes on Boat. The sandbox was deleted
  after retrieving the logs and screenshots to the ignored directory
  `artifacts/ops/gameplay-repair/G17/` in this checkout.

To reproduce the browser suites on Boat with isolated test storage, run

```sh
pnpm run bundle
TGU_CLOUD_EVIDENCE=/tmp/g17-evidence pnpm exec playwright test \
  --project=chromium --project=webkit \
  tests/e2e/flight-sync.spec.ts tests/e2e/flight-cloud.spec.ts
```

## Integration

Keep the unchanged-revision branch in `flightCloud.ts` before G10 handles
successful replacements. Preserve the backup-specific autosave warning
when integrating G05 in `flightProgress.ts`. No archive version, key,
cloud protocol or transfer interface changed. Live Clerk sessions and
native Apple devices were outside this check.
