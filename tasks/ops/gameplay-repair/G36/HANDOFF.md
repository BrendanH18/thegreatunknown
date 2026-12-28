# G36 · Identify flights before browser transfer

RA11 found that a guest and a cloud flight could show the same world,
survey count and minute even in different galaxies. The shared transfer
dialog now compares Incoming, Device and Cloud within each slot using
G28’s chooser formatter. It shows valid distant seeds and adds seconds
when saves share a minute. If any two descriptions still match, the slot
includes the same warning as the chooser. This includes a synced device
and cloud copy. The warning compares visible details and makes no claim
that the underlying files differ.

The guest descriptor carries the seed checked against the flight and
its world. The account device descriptor uses the assessed slot header.
Both are transient. Cloud metadata already includes the seed and original
save date. Transfer selection, ordering, account storage, uploads and
the API are unchanged. G34’s ordering work was separate from this build.

## Touch evidence

| Review | Chromium | Linux WebKit |
| --- | --- | --- |
| Signup at 390 × 844 | [All three copies](chromium-signup.png) | [All three copies](webkit-signup.png) |
| Account at 320 × 568 | [Earlier guest backup](chromium-earlier.png) | [Earlier guest backup](webkit-earlier.png) |

The [Playwright journey](../../../../tests/e2e/transfer-identity.spec.ts)
uses real Scan, Flights, Switch to guest, Start over, transfer and Cancel
controls. A guest flew seed 7 at second 07. The pilot flew seed 42 at
second 42 and synced it through the local save API. The device and cloud
previews match, so the warning is visible. After a guest restart moved
seed 7 to the backup, the test supplied two additional history receipts
on the list response to exercise a full slot with the current guest
flight already present. The earlier-only review showed the backup and
the cloud flight with no matching warning. Cancellation left both local
archives and the cloud flight intact. Neither review issued a PUT.

All four captures were inspected. At 320 px, the originals note continues
in the scrollable section. Both flight descriptions and the two actions
are visible without scrolling. Set `TGU_CLOUD_EVIDENCE` to a capture
directory to reproduce. These runs used touch emulation, a simulated
identity and isolated storage. No hosted accounts or physical phones
were tested.

## Checks

Boat `bx_ftu9khgf` ran the production bundle from `563700e0` plus G36.
The two source files and the new test matched the checkout by Git object
ID. Build, TypeScript including the new test, scoped ESLint and Prettier
passed. All 38 flight resume and cloud player unit tests passed.
The new journey and six existing browser transfer cases passed in each
engine, 14 passes in total. They covered all modes, selective transfer,
concurrent edits, skipping a backup, cancellation and changed pilot
selection. The sandbox was deleted and a subsequent lookup returned 404.
