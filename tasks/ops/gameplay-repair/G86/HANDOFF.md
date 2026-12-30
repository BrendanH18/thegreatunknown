# G86 · Sky worker startup cancellation

Implementation `e66912ae` on `7072868b` adds two [sky batch tests](../../../../tests/m8-sky/skyBatch.test.ts).
Production code and the opening sky wait in the world tests are unchanged.

The tests use `createBatchedVoyage` and two disjoint views in the galactic
bulge. A fake Worker holds each first post and retains the original callback
so the test can deliver a valid reply after termination. Replies use the
production wire format and star generator. No elapsed time decides when
the worker replies.

- Switching views aborts the old sample and terminates its worker. An atlas
  read that joined one of the four cells finishes through the ordinary
  pool. Only that cell enters the cache while the replacement is pending.
  The old reply counts as stale. The replacement publishes 16,384 stars
  with the nearest star at the new view and releases its worker on disposal.
- Disposing before the first reply aborts the sample and terminates the
  worker. Late delivery leaves no published stars, cached cells, pending
  reads or submissions to the ordinary pool.

## Verification on Boat `bx_fhnv34rp`

- `pnpm exec vitest run tests/m8-sky/skyBatch.test.ts` passed both new tests.
- `pnpm exec vitest run tests/m8-sky` passed all 14 tests in three files.
- `pnpm run typecheck` passed.
- `pnpm exec eslint tests/m8-sky/skyBatch.test.ts --max-warnings 0` passed.
- `pnpm exec prettier --check tests/m8-sky/skyBatch.test.ts` passed.

These unit tests simulate worker delivery. Browser module fetching, network
receipts and rendering remain outside this check. Independent review is
with the lead.
