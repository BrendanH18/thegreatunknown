# G18 · Choose browser flights for account transfer

> **Later changes**
> These screenshots predate the revised comparison and the [G63 warning](../G63/HANDOFF.md)
> about leaving an unsaved flight. The walk test below now selects
> Continue Sandbox before checking the restored walk.

BA14 is fixed in the shared signup, account and in-flight dialog. A batch
with a replacement offers every actionable slot when there is a choice.
Safe copies start checked. Replacements start unchecked, including additions
that displace cloud history. Select all slots includes every option.
A single replacement still requires confirmation. A batch without
replacements keeps the one-click transfer.

Skipping a slot skips its entire plan, including guest backups, recovery,
account adoption and the transfer receipt. The summary names skipped slots
separately. Reopening scans and checks everything again. The upload order,
guest originals, archive transactions and cloud protocol are unchanged.

## Evidence

Boat `bx_z9emv2xb` ran the production bundle on `286adcf3` plus G18.
The four tested file hashes matched this checkout. The account tests used
local simulated identities and isolated storage. The Boat was deleted
and a subsequent lookup returned 404.

* [Chromium desktop at signup](desktop.png) shows Earth selected and a
  newer account Sandbox protected. Keyboard selection and disabled empty
  submission worked. A later account transfer copied Sandbox and its
  backup without duplicating Earth. Guest originals stayed intact.
* [WebKit touch at 390 × 844](phone.png) shows just Earth selected for
  replacement. A concurrent cloud edit blocked the write. A fresh review
  and retry replaced only Earth. Both captures were inspected.
* All three new cases passed in Chromium and WebKit. The third skipped
  a backup with full cloud history, then confirmed insertion on retry
  and verified the two newer cloud versions were unchanged.
* Typecheck, bundle, scoped ESLint and Prettier passed. The cloud,
  retirement and archive transfer suites passed 49 tests. The PostgreSQL
  deletion race skipped without a test database.

## Integration finding

The full Chromium browser-transfer spec passed 30 of 31. The existing
local file test for importing a landing over a damaged berth timed out
waiting for Surface expedition after restoring a walk and reloading.
The unmodified application at `286adcf3` reproduced the chooser. A temporary
probe observed `history.state.pendingStart` set to `mode=sandbox` before
and after reload. Choosing Continue Sandbox then passed the walk and Board
assertions. This path never opened the browser transfer dialog. The lead
was notified for integration with launch and restore work. The existing
test remains unchanged. No hosted account or physical phone was used.
