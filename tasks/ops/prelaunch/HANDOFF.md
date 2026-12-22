# Pre-launch flight and account checks

## Returning to flight

- On `129697f2`, a guest who had surveyed Earth and lost a Mars practice
  flight could only retry or start a new flight. [**Recover**](crash-844.png)
  now shows the prior location, survey count and date. The browser test
  tries the same landing again, loses the second ship and recovers the
  original survey.
  A manual save then retires the recovered checkpoint. Further tests
  cover an immediate retry, a pending write and a copy changed in another
  tab before recovery or the retry's first autosave.
- **Start fresh** reaches **Prepare return** from a resumed manual save and
  a shared lunar orbit. The manual save stays unchanged. The separate
  root launch test checks that options which select the game survive.
- The account tests use an isolated Clerk fixture. Switching to guest
  opens a saved Moon target or offers the guest's autosave. A first-time
  guest still sees the briefing, even if an empty archive exists.
  A pilot with an expired session and no device save can
  [sign in directly](expired-390.png). A pilot with a device save can
  resume offline. The test then leaves the flight before restoring the
  network so the old session cannot retry a sync. After expiry,
  **Continue playing** restores the Moon target. The account panel
  reports paused sync and the server receives no save requests.

## Screens and input

The original 390 × 844 lunar view put the silent action over Cut. At
375 × 812 with 44 px above and 34 px below, its centre hit full thrust.
The 844 × 390 and 1366 × 768 steering grids exceeded their containers by
54 px and 238 px respectively. The touch tests check button hit targets
and record pointer events so even a momentary engine command fails.

- Compare [portrait landing](moon-390.png), [landscape landing](moon-844.png)
  and [desktop steering](moon-1366.png). The inset cases cover
  [ordinary orbit](orbit-375-safe.png) and the [short lunar approach](moon-375-short-safe.png).
- [Desktop Flights](flights-desktop.png) shows the tenth row. The
  [short landscape menu](flights-landscape.png) shows **More ↓**.
  End brings Earth Return into view and hides the cue. Distant systems
  omit that action.
- The configured introduction explains cloud saves at launch on
  [desktop](hero-1240.png) and [phone](hero-390.png). The
  [landscape briefing](welcome-landscape.png) keeps both
  flight choices and the account explanation visible at 844 × 390.

## Release delivery

The Railway service and the HTTPS test use the same release host.
Successful image responses have a one-day lifetime. Unversioned scripts,
stylesheets and binary models have an hour. Fingerprinted bundles retain
their immutable year, and workers retain their private policy. Catalogue
and lens data still use their own validators. Document, account, API,
health and error responses stay uncached.

The return-visit test counts origin requests across two visits to the
same address with a trip to the privacy policy in between. It checks two
documents and one request each for Earth, the stylesheet, the homepage
script and the ship model. Disposable browser profiles exercise the
network cache, which WebKit's private context bypasses for fetches.

On a cold launch, Chrome and Edge reused the CSS image for the favicon
after its 249-byte download finished. Firefox shared the same download
while it was in progress. The release check now verifies the page and
both image sizes against the original transfer and counts the bytes once.
The original failure and the fix were reproduced on Boat. All five
browsers passed the cold delivery and control checks.

When replacing a model or map with a new integrity digest, version its
URL too. A browser can otherwise use the older bytes until their lifetime
expires. No shipped model or map bytes changed in this release.

## Boat verification

- On `2e96a703` the build, type checks, lint, formatting and licence
  verification passed. All 267 unit test files passed with 2,583 tests
  passing and three conditional tests skipped. Each passed separately
  using a disposable PostgreSQL 16 database, the packaged Earth data and
  the extended correction cases. The updated menu passed in Chromium,
  Chrome and WebKit.
- The six Chromium landing and sound tests passed. The four WebKit cases
  passed on a single-worker run after one browser process crashed during
  startup. The two Chromium-only safe-area tests use the DevTools protocol.
  A separate WebKit run supplied the same insets through CSS.
- Chrome and WebKit passed all 18 targeted recovery, guest, pilot and
  cache checks together. Chromium, Chrome and WebKit each passed the
  manual, shared and root-link Earth Return cases. All three passed the
  HTTPS host checks and two repeat-visit tests per browser.
- The empty guest database reproduced the skipped briefing before the
  key check. All 15 guest checks then passed across Chromium, Chrome
  and WebKit, including manual, autosave-only and blocked storage.
- The warm Observatory check returned 304 with zero body bytes on all
  nine repeat catalogue and lens requests. Its four graphics readbacks
  passed. No page or worker isolation policy changed.
- The combined Chromium run passed all 25 journeys, including a landing,
  a phone resume and takeoff, and all seven sound and input cases. After
  the spelling correction the release built again and all ten Chromium
  and WebKit checks of notices, privacy, pause and credits passed.

## Scope of the evidence

Tests and screenshots use Boat browsers and software rendering. The safe
areas are emulated. Expanded controls cover part of the ship on compact
screens. Lower landing tools scroll within their own panel. These checks
do not establish performance or touch behaviour on physical Apple devices.
Account fixtures use synthetic pilots and local storage. No live player
data or production account is needed.
