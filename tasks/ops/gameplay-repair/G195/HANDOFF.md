# G195 · First fuel warning on Mars and Io

On `60e8143f`, both ships ran dry and crashed after trying Approach
at the first **Low fuel · Impact risk** warning. With the trial
[landingRisk.ts](../../../../src/ui/landingRisk.ts) the deck showed
**Low fuel · Try Auto → Approach** by the first reading at 0.13 s.
Following it led to stable support at 100% hull on both worlds.

The first trial (Git blob `a0cf7ee6`) covered both landings. I repeated
the warnings and Auto → Approach taps with the revised thin-air check
(`ef11dbbd`), continuing through touchdown on Mars. The captures below
use the revision except for the two baseline warnings and Io touchdown.

| Start and Rate target | First warning on base | Trial warning and landing |
| --- | --- | --- |
| Mars, 320 × 480, 921 kg, −3 m/s | [68 kg at 1.483 km](mars-before.png) | [921 kg at 2 km](mars-warning.png). Landed with 505.6 kg in the first trial and 505.0 kg on the revision. |
| Io, 390 × 844, 543 kg, −5 m/s | [33 kg at 894.7 m](io-before.png) | [543 kg at 2 km](io-warning.png). [Landed with 328.1 kg](io-landed.png). |

On both phones **Auto** changed the cue to [Low fuel · Choose Approach](mars-auto.png).
Near 8 m the deck said **To land · Rate → Settle −0.5**. Tapping Rate
enabled [Settle −0.5](mars-settle.png). All four buttons were 44 CSS px
high and at least 49 px wide. Their centres and four inset corners hit
the intended control without scrolling. At 320 × 480 the lower tilt and
site row partly scrolled out of view during the hover instruction.
The action, speeds and fuel stayed readable.

In a separate Mars hover on the first trial at 1 km with 900 kg,
the cue appeared after 87.6 s with 453 kg left. The same taps
landed the ship intact with 127.9 kg.
At Rate −10 from the 2 km Mars start, the warning stayed visible in all
183 frame samples over 24 s. The indicated descent reached 10.00 m/s.

## Reproduction

1. On Boat, run Vite locally and use Chromium with
   [touch emulation](../../../../tests/e2e/touch.ts), low detail and the
   [flight clock](../../../../tests/lunar/clock.ts). In a temporary Playwright
   test, intercept the served journey and play modules for setup.
   For each trial also serve that version of `landingRisk.ts`.
2. Open `/play?seed=1&body=mars&lat=0&lon=0` or substitute `io`. Pass
   `site: null` to `nearSurfaceStart` for the automatic Sandbox site.
   As in [landingReserve](../../../../tests/landingReserve.test.ts), move
   the ship radially by the requested gap minus 25 m, set fuel and command
   the initial Rate with East and North zero before stepping.
3. Advance eight ticks, then stop at the first **Low fuel** in `.ldWarn`.
   Tap Auto 1.5 s later and Approach after another 1.5 s, even on the base.
   At the hover cue allow the same delays for Rate and Settle. Use screen
   coordinates, leave Pace at 1× and check for support and Launch.

These were constructed local descents in the running game. The clock held
between advances. No orbital entry, physical phone or live service was tested.
Boat returned 404 after deletion of `bx_2t7mu44x`.
