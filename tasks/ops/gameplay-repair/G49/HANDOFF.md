# G49 · Find the interrupted flight before retrying a transfer

On `e68cb7d8` the transfer dialog gave the same advice for a competing
guest save, an interrupted account flight and a queued upload. The
guest case said to reopen the game. The signed-in pilot had no guest
interruption in that archive. A second reproduction showed a matching
preview warning for two identical account copies beside a visibly
different incoming flight.

The dialog now names **Play as guest** at signup and **Switch to guest**
in settings and in flight. A guest file that changes during confirmation
calls for a fresh review. Account interruptions direct the pilot back to
the same account on this device. Pending uploads and conflicts point to
**Account & saves**. A failed device assessment points to **Flights →
New & saved flights**. A refused write checks for a late account
interruption. None of these messages selects a flight or resolves a
conflict.

## Which saves are the same

The review still shows all three descriptions. A healthy device slot
must match the checked revision, have no pending upload and have the
current cloud receipt. For that case the transfer reads the device file
again through the existing archive verifier and compares its digest with
the cloud head. Only the matching Device and Cloud pair can avoid the
warning. If Incoming also looks the same, the warning stays.

This costs one additional local file read for a potentially synced
replacement. No cloud file download is needed. A device-local revision
rewrite can change the digest, so identical-looking previews still warn
when the files cannot be proved equal. The save format, transfer order,
write guards and guest originals are unchanged.

## Checks

The [transfer tests](../../../../tests/e2e/browser-transfer.spec.ts)
seeded a guest Moon walk and a Meridian exit from a competing writer.
The guest route reached **Recover Sandbox** at Meridian and **Continue
Sandbox** on the Moon with both records intact. Another mode could still
transfer. The [distant flight test](../../../../tests/e2e/transfer-identity.spec.ts)
used actual scans in seed 7 and seed 42, then cancelled the review without
an upload. Separate Earth cases put different targets behind identical
previews, including a stale receipt.

The [signup message](webkit-guest-signup.png) and
[guest chooser](webkit-guest-choices.png) show the two steps at 390 × 844.
Compare the [guest](chromium-guest-account.png) and
[account](chromium-account-interruption.png) directions at 1280 × 720.
**Continue to flight** reached the account recovery with that pilot
selected. Both browsers also recognised an account interruption inserted
just before the final write. Compare the [verified pair](chromium-signup.png)
with [different targets](chromium-different-targets.png).

The production bundle, TypeScript, scoped ESLint and Prettier passed.
Vite warned about large chunks. All 57 tests in archive transfer, flight
resume and cloud player passed. The two browser suites passed 79 cases
across Chromium and Linux WebKit. The existing offline account fixture
runs only in Chromium. A separate temporary touch check in each engine
opened [Account & saves in flight](chromium-guest-in-game.png), confirmed
**Switch to guest**, reached the two guest choices and verified that
neither the guest data nor cloud Sandbox had changed. All seven captures
were inspected.

Boat `bx_xtvxhb5m` used simulated sign-in and isolated API storage.
These checks cover Linux browsers and emulated touch. They do not cover
live accounts, physical phones or native Apple hardware. The four source
and test files matched the checkout by Git object ID. The sandbox was
deleted and a subsequent lookup returned 404.
