# G40 · Reload after a competing exit save

## Reproduction

On `b566d85e`, a guest launched The Great Unknown at Seed 42 and left
World 1 selected. A second tab launched Sandbox, selected the Moon and
received a simulated pagehide in the same task. IndexedDB showed a
Sandbox interruption targeting the Moon. The first tab then selected
World 2 and called `location.reload()` immediately. Chromium and Linux
WebKit both opened the Moon target in Sandbox.

Both tabs had seen the single interruption key empty. Its atomic insert
correctly protected the first writer. The closing page cleared its launch
request before learning whether its own insert succeeded.

## Change

Keep the canonical request on this history entry. A queued exit saves
only the local write ID alongside it in `history.state.startCommit`.
Launch consumes that ID even if it cannot use it. On this explicit
start, a recovery copy or verified slot in the current pilot's archive
can resume automatically only when its ID, mode and seed match, the
usual checks yield a clear choice and there is no warning. Cloud
choices never supply this ID.
The existing load and recovery checks still verify the selected flight.
Verified saves, adoption and switching to guest clear both fields.

With the same two tabs, a failed insert now keeps Seed 42. Opening
Flights and saving there leaves Sandbox and its interruption intact.
When both tabs fly Sandbox, the existing recovery screen offers the
other tab's Moon flight for review. A successful first edit reloads
directly into the edited flight. A separate test uses the real device
commit with a reconstructed history entry. Seed 7 requires a choice
while Seed 42 resumes the matching slot without another write.

## Verification

Boat `bx_8prhtz5e` ran the production build with isolated browser data.
TypeScript, Vite, scoped ESLint and Prettier passed. Vite reported large
chunks. All 91 tests passed across flight resume, flight checkpoints,
archive lifecycle, flight starts and Clerk links. The five changed
source and browser test files matched the Boat checkout by Git object ID.

The focused Playwright run covered first edits, both tab races,
replacement backups, competing revisions, cloud lookup, sign-in and
offline recovery. All 14 Chromium and 12 applicable Linux WebKit checks
passed. Two account tests are Chromium-only. The long command ended
with signal 15 after 24 passes and two skips. The remaining two WebKit
account tests passed separately on the same bundle.

A disposable probe in each engine saved a guest Moon target and then
immediately reloaded a simulated pilot's first Sandbox edit. Mars
resumed and synced to the local test API. After the pilot selection was
removed, replaying its device commit ID still required choosing the
guest slot. The Moon and Mars saves stayed separate. The Boat was
deleted and a subsequent lookup returned 404.

## Integration and limits

Keep the lead's offline and unreadable-storage checks in `continueFlight`.
The launch contract should describe a pending request until a verified
save or adoption. The exit ID grants no replacement permission and
stays out of links, exported flights and cloud records.

If the recovery key is taken and no verified write finishes, the last
edit cannot be reconstructed. The request keeps its mode and seed.
Browsers that skip the exit callback or deny history updates can still
require the existing occupied-slot choice. No live account, deployment
or native Apple hardware was used.
