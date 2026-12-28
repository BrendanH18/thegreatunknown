# G28 · Comparing saved flights

The [G07 phone capture](../G07/chromium-slow-conflict.png) shows the
same orbit, survey count and minute for two different flights. The chooser
now shows seconds when copies of the same slot share a minute. It carries
those times and the distant galaxy seeds into the confirmation. When
the details still match, a short note explains that progress can differ.
The pilot can still see which copy came from the device, an interruption
or the cloud. Ordinary save descriptions keep minute precision.

## Where the details come from

* [The upload handler](../../../../tools/cloud/api.ts) checks the digest
  of the uploaded bytes and extracts a uint32 seed from the archive header
  for the requested mode. [Cloud history](../../../../tools/cloud/storage.ts)
  keeps that seed. [The client](../../../../src/cloud/remote.ts) checks
  every history entry with [isSave](../../../../src/core/cloudProtocol.ts).
  This identifies the saved galaxy. Full verification of the flight still
  takes place when loading. A device comparison in Account & saves uses the
  inspected slot header only when its revision matches the queued edit.
* The existing flight date prefers the original save time. An explicit
  unknown date stays unknown. Older receipts without that field keep the
  existing server date fallback. Device clocks can disagree, and two
  writes in one second can look alike. The labels make no claim about
  which copy is newer. Location and survey count remain display hints.
* There are no changes to storage, sync, restore, choice order or network
  requests. No target or pilot alias is added to the previews.

## Phone checks

The production bundle ran in Boat `bx_gdfy3spz` on `816f1590` plus G28.
The Playwright account fixture uses a simulated sign-in with the real save
API, isolated storage and separate browser contexts. These are 390 × 844
touch viewports in Chromium and Linux WebKit. Native devices and live
Clerk accounts were outside this run.

| Scenario | Chromium | WebKit |
| --- | --- | --- |
| Same Earth preview and timestamp, different targets | [Choice](chromium-slow-conflict.png) | [Choice](webkit-slow-conflict.png) |
| Seed 7 on this phone and seed 42 in the cloud | [Choice](chromium-distant-conflict.png) | [Choice](webkit-distant-conflict.png) |
| Review before replacing the device flight | [Confirmation](chromium-distant-replace.png) | [Confirmation](webkit-distant-replace.png) |

In `tests/e2e/flight-resume.spec.ts`, set `RESUME_CAPTURE` to the output
directory. The slow check case fixes both clocks to the same instant.
After cancellation the phone retains Mars and the cloud still holds the
Moon target. The distant case saves at seconds 07 and 42, checks both
directions in Account & saves, then reloads to check the chooser. Opening
and cancelling those reviews leaves IndexedDB and the cloud record intact
with no cloud archive download. A separate two-tab case checks the
interruption and the device save at seconds 12 and 31 before recovery.

## Verification

* The Vite bundle, TypeScript checks, changed-file ESLint and Prettier
  passed. All six source and test file hashes matched the checkout.
* All 38 tests in `tests/flightResume.test.ts` and
  `src/cloud/player.test.ts` passed. These include the uint32 limits,
  missing dates and the distinction between receipt and save times.
* The focused browser run covers the cases above plus a guest restart,
  a cloud-only start, an unseen cloud flight, future and missing dates,
  and the two-device conflict and history restore in `flight-cloud.spec.ts`.
  All nine Chromium and seven Linux WebKit cases passed. The existing
  cloud-only start and unseen cloud flight cases skip WebKit.
