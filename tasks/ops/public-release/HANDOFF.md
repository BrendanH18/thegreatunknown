# Public release check · 26 December 2026

**Recommendation.** Include the two reviewed fixes in the next public
build. Run Checks on the integrated revision and verify that revision
on both hosts before announcing it. The fixes are local to this branch.

## Live game · 4ece3832

All 20 jobs in [Checks](https://github.com/BrendanH18/thegreatunknown/actions/runs/51985709342)
passed. Railway deployed this revision automatically. The unchanged
`tools/check-railway.ts` verified the full build ID on `/play` and
`/?selftest` at [the public site](https://thegreatunknown.space/) and
[the original guest address](https://thegreatunknown.up.railway.app/).
Both passed worker isolation including 304 responses, caching, installation,
indexing directives, privacy links, health and anonymous API checks. The
custom domain also passed guest tutorial launch, skip and replay without
contacting the account service. The probe blocks outgoing error reports.

In a new Chrome guest profile at 390 × 844, the pilot selected the Moon,
saved Sol Campaign and opened the [shared lunar approach](live-moon.png)
from the README. **Continue playing** restored the original flight with
the Moon selected. The Great Unknown and Sandbox both opened from their
homepage cards. The original save and recovery slot were unchanged.

## Candidate · 9bd2f9ac

[Independent review PRR-R1](../../../reviews/LOG.md#prr-r1--guest-switching-and-earth-return)
approved the two fixes on 26 December. Both address how the browser
records an active flight.

- A pilot switching to a first-time guest on the same URL skipped the
  briefing in Chromium and WebKit. Firefox showed it and the old test
  timed out waiting for Account. The two-device test now requires the
  [guest briefing](guest.png) and continues into flight. It passed in
  Chromium, Chrome, WebKit and Firefox, including conflicts, offline saves,
  a version restore and sign-out. It uses a local identity fixture and
  isolated storage. No production account was changed.
- Launch `/play?mode=sol` in a clean profile, choose **Flights → Earth
  Return → Prepare return → Transfer**, then **Abort**. Both exits used
  to go back to the briefing. With the history fix, **Restart** returned
  to orbit at 1280 × 720 and **Return to menu** opened
  [Flights](flights.png) at 390 × 844. These Chromium checks used the
  recovery change on top of the live revision. The Chromium and WebKit
  control checks also kept the pathname and query on both exits.

## Verification on Boat

- `bx_5ss8676j` ran the frozen install, build, lint, formatting, packaged
  data and licence checks. The Earth and lunar sweeps passed with 2,565
  tests in 267 files. The one conditional database case passed in a
  separate 39-test run against disposable PostgreSQL 16.
- `bx_dnndvyee` ran the public checks, two-device journey and 51 checks in
  Chromium, WebKit and Firefox. These covered competing autosaves, cloud
  sync, fresh Earth Return and changing from a pilot to a returning guest
  with a saved Sandbox flight. The last case used a temporary browser test.
  The device lab exported local packets in desktop Chromium and touch
  WebKit, recording the deliberate stop in the manual checklist.
- `bx_uuf3zzhc` flew the full Earth Return journey on the 390 × 844
  Chromium touch layout in 6.5 minutes. The ship cleared Meridian,
  deorbited and [landed](supported.png) with 120 ticks of sustained
  support. Switching cameras and previewing sunset preserved the landing.
  After powered departure it held at 20.02 metres with 0.04 m/s relative
  speed. **Close → Restart** allowed the pilot to
  [prepare another return](restarted.png) without repeating the briefing.
  The page recorded no errors.
- `bx_qd7ta33v` checked first flights, mode selection, resume and crash
  reporting in Chromium and WebKit. The first build started before the
  frozen install finished. It passed after the install completed.
  Playwright reported 70 passes and three intentional WebKit skips for
  Chromium-only account cases. WebKit crashed creating a browser context
  before the remaining test loaded the game. The same signed-in error
  reporting case passed three isolated WebKit runs on the same build.
  Synthetic reports stayed inside the test.

### Cold launch

`xvfb-run -a node tools/perf/release/browser.ts` measured the built game
over loopback HTTP with software graphics on Linux. Each fresh profile
loaded the ordinary guest briefing. All five met the 15 MB transfer
budget. The ready times describe this test environment only.

| Browser | Renderer | Initial bytes on the wire | Ready in seconds |
| --- | --- | ---: | ---: |
| Chromium | WebGPU | 3,910,836 | 0.989 |
| Chrome | WebGL2 | 3,910,836 | 1.027 |
| WebKit | WebGL2 | 2,168,554 | 1.541 |
| Firefox | WebGL2 | 3,917,129 | 1.255 |
| Edge | WebGL2 | 3,910,836 | 1.134 |

### Repeat the two regressions

Run from a clean Boat checkout after `pnpm install --frozen-lockfile`
and `pnpm run build`. Leave `M4_FIRST_BURN` unset for the full journey.

```sh
xvfb-run -a node tests/m4-controls/press.mjs
xvfb-run -a pnpm exec playwright test tests/e2e/flight-cloud.spec.ts --workers=1
xvfb-run -a pnpm exec playwright test -c tests/m4-flight/playwright.config.ts --project=phone
```

After deployment, follow [Verify a release](../../../ops/PLAYER-ACCOUNTS.md#verify-a-release)
on both hosts with the deployed revision. The public checks above cover
`4ece3832` only.

## Limits

This candidate is separate from the live revision. The five-browser
checks do not certify M8. The earlier Mac results belong to another
build. Use the [device checklist](../../w10/MEASUREMENTS.md) with the
exact hosted revision for Mac Safari and Chrome, integrated graphics,
iPhone and iPad. The [Flight lab](https://thegreatunknown.space/?selftest)
keeps results local. The account fixtures do not verify delivery of
real sign-in codes, external OAuth redirects or production Sentry events.
