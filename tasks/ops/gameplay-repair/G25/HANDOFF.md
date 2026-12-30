# G25 · Reading a transfer on a phone

> **Later changes**
> These quotes predate the [program list scroll cue](../lead/more-programs.png)
> and the revised [capture warning](../lead/saturn-flyby.png).

Based on `7aa7bef5`, checked on Boat `bx_aphe52bs`. The original
[short review](../G12/evidence/chrome-short.png) left a fraction of a leg
in its own scroll area. The selected destination could disappear when the
warning arrived or the pilot rotated the phone.

On compact screens, **Flight legs** opens the full table with its column
headings. Scroll the flight plan as one piece to read the totals and make
the fuel decision. **More ↓** indicates when Engage is below the view.
Choosing a different route returns the plan to the top. The destination
list keeps room for the selected chip. Desktop still shows the table
directly. The solver, acceptance rules, flight controls and station UI
are unchanged.

## Reproduction and captures

In the bundled game, start Exploration at Earth, scan and collect, buy
the jump drive, open Autopilot and choose Mars. With the full tank, the
estimate was 1,100 kg at [320 × 568](evidence/chromium-small-route.png)
and [390 × 844](evidence/chromium-phone-route.png).

The [panel fixture](../../../../tests/autopilot/transferDialog.ts) uses
the transfer solver with a 14,000 kg departure and records commands
without flying. This Mars quote leaves 0 kg. With 15,500 kg at departure
the [desktop quote](evidence/chrome-one-jump.png) leaves 500 kg.

| View | Review |
| --- | --- |
| 320 × 568 | [Decision](evidence/chrome-short.png) · [Expanded legs](evidence/webkit-legs-320.png) |
| 390 × 844 | [Legs and decision](evidence/webkit-legs-390.png) |
| 568 × 320 | [Legs](evidence/chrome-legs-568.png) · [After scrolling](evidence/webkit-decision-568.png) |
| 844 × 390 | [Landscape legs](evidence/chromium-legs-844.png) |

## Checks and limits

The rotation check follows the same quote through four sizes, taps
Flight legs, reads all four rows, scrolls to the decision and collapses
the table by keyboard. It caught a partly visible target and an offscreen
heading when changing between the two landscape sizes. Both fixes passed
the full-visibility checks in Chromium, Chrome and Linux WebKit.

TypeScript, the Vite bundle, scoped ESLint and Prettier passed. In the
final combined run, 20 of 21 Playwright cases passed. The Linux WebKit
process exited with a segmentation fault during `browser.newContext`
before the phone Autopilot test opened a page. A separate run of all
seven WebKit cases passed on the unchanged build, including the Moon
engagement and return to manual control.

The separate station panel passed 32 tests in Chromium and WebKit with
supplied telemetry. These include the [emergency tow](evidence/webkit-tow-320.png),
[high orbit](evidence/webkit-high-orbit-568.png) and [capture gate](evidence/chromium-ready.png).
The manual docking strip scrolls to reach its lower rows on short phones.
The station name shows a down arrow when more controls are available.

In the bundled game, Chrome flew a guided approach to
[Meridian](evidence/chrome-ready.png), docked, refitted and restored the
berth in [portrait](evidence/chrome-berth.png) and
[landscape](evidence/chrome-berth-landscape.png). Service, fittings and
Depart were in view at both phone sizes. The pilot departed, moved
clear of the arrays and filed the Sea trials report.

The bundled game used Low quality at 0.5 scale. These checks use
emulated touch and software graphics on Linux.
Native devices and an uncoached pilot remain unverified.
