# G58 · Clean shared locations after promotion

Added exactly `msclkid`, `igshid`, `twclid`, `gbraid`, `wbraid`, `_gl`,
`mc_cid` and `mibextid` to the removable tags in `untaggedSpot`. The lead
should add these to the list in **Shared locations and public discovery**
in INTERFACES.md.

The tagged address still fails the strict parser. The pilot must choose
**Open clean link**. The 256-character query limit, decoded key uniqueness,
destination validation, launch grammar and save selection are unchanged.
Unknown fields, duplicate tags and mixed mode/location queries prevent
the offer.

## Verification

On Boat `bx_w92q2sfq`, with the source delta from `9d04003c` to `f4ce47a7`,
all eight new single-tag tests failed before the fix. After the fix all
22 tests in spot.test.ts, flightStart.test.ts and shared-spot.test.ts passed.
Scoped ESLint and Prettier, project typecheck and the production bundle
passed. Vite warned about chunks over 500 kB.

The browser journeys combine old and new tags on a Moon approach, a
Saturn orbit and the Sun Observatory. They check the original URL before
the click and the exact destination afterwards, excluding tags, encoded
values and fragments. The Moon journey also checks that duplicate and
unknown tags leave no clean link. Chromium used a local signed-in fixture
and verified unchanged browser and account saves with no API writes.
WebKit used a guest. No live accounts, ad redirects or native Apple
devices were tested.

The rebuilt spot-links.spec.ts run passed 10/10 Chromium and 8/10 Linux
WebKit cases on the first pass. WebKit MiniBrowser exited with signal 11
during context or page creation for lines 150 and 207. Both passed
unchanged when run individually in fresh processes (4.2 s and 10.5 s).
All three mixed-tag journeys passed on the first run in both browsers.
