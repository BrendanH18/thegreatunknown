# G66 · Station quotes and high orbit

On `8dde8e00`, resume the [G16 Stormwatch berth](../G16/evidence/stormwatch.json)
in WebKit at 320×568. Tap **Quote high orbit** twice near its lower right
corner (131.6, 500.4). WebKit delivered the second click to **Confirm
departure** at (131, 515) after 125 ms. The save lost its berth and 500 kg.
The button rectangles themselves did not overlap.

High orbit now uses the same 450 ms confirmation delay as transfers and
tows. The same taps left the review open. Cancel preserved the berth and
18,000 kg. A deliberate departure saved 17,500 kg in free flight.

| Bundled game on Boat, Low, software WebGL2 | Before | After |
| --- | --- | --- |
| Stormwatch berth, WebKit 320×568 | [Offer](evidence/webkit-berth-before.png) | [Offer](evidence/webkit-berth-after.png) |
| Same two taps | [Released](evidence/webkit-repeated-before.png) | [Still reviewing](evidence/webkit-repeated-after.png) |
| Far Lantern transfer, WebKit 390×844 | [Quote](evidence/lunar-before.png) | [Quote](evidence/lunar-after.png) |
| Stormwatch tow, Chromium 390×844 | [Shortfall](evidence/tow-before.png) | [Shortfall](evidence/tow-after.png) |

The paid transfer used [the lunar fixture](../../../../tests/fixtures/archive/lunar-approach.txt)
with velocity set to (0, 1595, 0) m/s for a bound orbit and the test
clock held. Cancel kept 5,900 kg. Both builds quoted 2,597.80 kg and
showed 3,302 kg after confirmation. The [Jupiter arrival](../G16/evidence/jupiter-arrival.json)
ran in real time, so range varied slightly. The tow still required 16,489 m/s.

Boat `bx_8rrudp4d` passed the bundle, typecheck, scoped ESLint and Prettier,
30 station journey tests and 57 panel cases across Chromium, WebKit and
Firefox. The new [edge tap regression](../../../../tests/port-deck/panel.pw.ts)
also failed on the original WebKit build with an extra `confirmHigh`.
Chromium high orbit and WebKit paid transfer controls passed 44 px and
hit tests at 320×568, 568×320, 390×844 and 1280×800. Touch was emulated.
Native devices, cloud saves and the full onboarding trips were outside
this check.
