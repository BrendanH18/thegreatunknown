# Search and first flight

## Entry points

The introduction and privacy policy stay in the sitemap. Serve the
game's `noindex` in the initial HTML, including configured hosts,
`/index.html` and query variants. Leave `/play` crawlable. Keep the
social preview, install destination and location links unchanged.

First-time guests on plain `/play` choose a tutorial or independent
flight. Returning users keep their normal save and recovery checks. A
reload of a flight that has started can offer the lesson in flight.
Explicit mode and location links still launch the requested flight.
Tests and performance tools that need an immediate fresh Sol flight
use `/play?mode=sol`. The cold delivery probe uses ordinary `/play` and
includes the briefing in its measurements.

Two regression cases cover a guest's explicit choice. Interrupt the
Earth download with browser storage blocked, then restart and verify the
scan step. In a second tab save a Sandbox flight while the first tab
shows the briefing. Start the tutorial and verify the untouched Sandbox
save still resumes after a failed ordinary launch.

Compare the [guest briefing](guest-webkit.jpg) and
[new pilot briefing](account-webkit.jpg) in WebKit. Both lead to the
[first survey](scan-webkit.jpg). The signed-in view identifies a test
pilot and explains manual cloud saves before the flight choice.

## Flight checks

The lesson [highlights the incorrect field](planner-phone.png) and fills
only that value on request. Adding a burn [previews it](preview-desktop.png).
Reviewing the burn scrolls to Execute without focusing it. The pilot can
also execute the same plan directly. Two cues during the coast explain
what to watch at ignition. The first Sol burn raises the far side by
about 35.4 km. In the
[measured flight](result-phone.png) fuel fell from 18,000 to 17,944 kg
and the farthest point came within 0.20 m of the predicted height.
The Moon preview stops before engaging Autopilot.
After an abort, the pilot can [inspect or clear the plan](abort-phone.png)
and start again from the current orbit. Retry never restores fuel.

## Verification

The extended unit and simulation run passed 2,610 tests in 267 files.
It skipped the one case that requires a disposable PostgreSQL cluster.
CI runs that case with the save and archive tests. All eight HTTP checks
and the loopback HTTPS probe passed. The cold release probe included
the briefing in Chromium, Chrome, WebKit, Firefox and Edge. Each stayed
within the delivery and software rendering targets on the first pass.
A later Firefox software run took 8.59 seconds against the six-second
target. The same build took 4.05 seconds on an isolated rerun.

On `3a6a8240`, Chromium and WebKit passed the original 52 entry, launch
mode, search and install checks and all six first-burn flights. Seven
further Chromium cases covered reporting failures, recovery copies and
account navigation.
The short landscape check exercised a deliberate return without ignition.
The existing planner CI job now flies all six burn cases on every change.

The two launch regressions above were added in `61e78809`. In the first
independent run, 11 of 12 focused checks passed. WebKit reused the boot
module and resumed the saved Sandbox without encountering the intended
network failure. Leaving the tutorial document first made the retry
check pass in isolation. The revised test also waits for the request.

Run on Boat after a frozen install and production build.

```sh
pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts
pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project=short -g 'Moon course warning'
pnpm exec playwright test --workers=1 --project=chromium --project=webkit first-flight.spec.ts mode-start.spec.ts indexing.spec.ts install.spec.ts
xvfb-run -a node tools/perf/release/browser.ts
```

The browser checks use real rendering, a scheduled animation clock for
the burn, synthetic account identities and emulated touch. They do not
measure performance on a physical phone or how quickly a new player
learns the controls. Verify the hosted release with
`tools/check-railway.ts`. A successful deployment lets Google read the
directive on its next crawl. Search Console is the source of truth for
index status.
