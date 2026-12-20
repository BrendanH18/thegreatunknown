# Orbital light

These are PNGs from the production game. The camera, ship, sky and
planet are rendered together. The images have their original dimensions.
They are documentation only and stay out of the game download.
The updated images are from the build approved at `5deb2062`.

## First burn

Chromium 160.0.8195.19, WebGPU on SwiftShader, High, 1440 × 900,
scale 1, 4× MSAA. The game starts in the default Sol campaign.
Wait for Earth and the hull to finish loading, then hold the main
engine for three 100 ms advances of the presentation clock. Both
images include the flight controls. The chase framing changed.

| [Original · 5b9eecbe](before.png) | [Updated · 5deb2062](burn.png) |
| --- | --- |
| ![Original burn above Earth](before.png) | ![New burn above Earth](burn.png) |

The [cockpit](cockpit.png) follows cutoff by 200 ms. The
[phone-sized burn](phone.png) uses WebGL2 Low at 390 × 844 with
touch input. Use the same [capture driver](../../../tools/perf/flight50/still.mjs)
for both production directories. Keep the clocked pictures separate
from [performance measurements](../../../tasks/ops/orbital-light/HANDOFF.md).

## New flights

These orbits use the normal menu and a seed of 1. The primary, light
direction and orbital velocity come from the flight simulation. The
new Jupiter flight starts 12,000 simulated seconds later than the
others. At the Moon, Earth appears at the right edge of the view.

| [Moon and Earth](moon.png) | [Jupiter](jupiter.png) |
| --- | --- |
| ![A lunar orbit with Earth in the background](moon.png) | ![Red vortex in the southern cloud belt](jupiter.png) |

The [orbit selector](start.png), [Mars](mars.png) and the
[live camera](photo.png) show the narrow layout. The Saturn image
below is a desktop **Download PNG** with **Hide ship** selected.
These captures used the same desktop and phone profiles as above.
The menu and globe checks used browser emulation. Physical Apple
device acceptance remains open.

![Saturn and its shadow across the rings](saturn.png)
