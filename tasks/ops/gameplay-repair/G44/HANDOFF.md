# G44 · Survey complete on the way home

After the arrival log clears, a pilot who earned the lunar survey and
needs fuel in Earth orbit sees **Survey complete** above **Low fuel ·
Flights → Space stations**. The label uses the existing status region.
It requires both the journal's exact completion marker and an eligible
station hint. A warning, assignment, lesson or flight message keeps its
usual priority. No navigation, pricing, journal or save logic changed.

The [campaign regression](../../../../tests/m6-onboarding/campaign.pw.ts)
checks the ordinary lunar objective, the arrival log and both lines
after handover at 1152 × 736, 320 × 480 and 568 × 320.

```sh
pnpm run bundle
pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts campaign.pw.ts --project chromium
```

## Verification

Boat `bx_hr4jawfq` used the sources at `5962c62c` with the G44 changes
applied over the frozen dependency snapshot at `28e6e9c2`. Type checking,
scoped ESLint and Prettier checks and all 60 tests in the guide, event log
and tutorial suites passed.

The final Chromium campaign passed in 7.3 minutes. The [desktop return](frames/home.png)
shows both lines and 1,138 kg after the arrival message cleared. The pilot
bought the drive, jumped to Lalande 21185, reloaded, jumped back, paid for
the Meridian transfer, docked and refilled to 18,000 kg.

A temporary Chromium check used the older Earth fixture and variants
of the earned return save. An active lesson kept its instructions.
Skipping it showed the ordinary **Objective** fuel hint before survey
completion. At 1,800 kg the full completion objective returned. At 0 kg
an attempted burn showed **Fuel empty · No thrust** until release.
An unsafe orbit showed the impact warning.

A second stock guest flight used Chromium touch emulation and the
[animation clock](../../../../tests/lunar/clock.ts). The direct return
left 1,137.94996 kg. The guest slot recorded exactly one completion
event and `Survey complete · Explore another world`. The first version
of the label occupied too much of the shortest portrait view. The HUD
covered 23,672 of 153,600 pixels. On that layout the final objective
uses sentence case, drops the decorative diamond and keeps both lines.

I resumed that unedited return save on the final bundle in Chromium and
Linux WebKit. Both lines appeared above the sight at all five sizes,
remained visible after reloading at 320 × 480 and led to Meridian via
**Flights → Space stations**. The regression checks 99% intersection
because WebKit reported 99.90% for the visible desktop text span.

The [HUD measurement](../../../../tests/m6-onboarding/view.ts) counted
all nonzero alpha pixels. These are Chromium touch emulation, DPR 1,
software WebGL2, Low, chase view, silence, standard palette, 14 px base
text and zero throttle. Ticks are from the restored session. The build
stamp identifies the dependency snapshot.

| View | Mask | Tick | HUD pixels | Coverage |
| --- | --- | ---: | ---: | ---: |
| [320 × 480](frames/resume320.png) | [Portrait](frames/resume320-mask.png) | 376 | 22,847 | 14.87% |
| [480 × 320](frames/resume480.png) | [Landscape](frames/resume480-mask.png) | 408 | 21,007 | 13.68% |
| [1152 × 736](frames/resume1152.png) | [Desktop](frames/resume1152-mask.png) | 440 | 53,764 | 6.34% |

The 568 × 320 and 390 × 844 checks also passed. The smallest portrait
has a margin of 193 pixels on this flight. A longer custom world name
can change coverage. Native phones and cloud saves were outside G44.
The Boat was deleted after retrieving the captures.
