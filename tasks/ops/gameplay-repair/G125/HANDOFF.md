# G125 · Landing controls on a short phone

In Earth orbit with Landing controls open, one tap on **Auto ▾** now
reveals **Approach**, **To orbit** and **‹ Modes**. Tapping the same spot
again restores Manual, Level and Rate. Cut stays in the header. When a
pilot has already engaged Approach or To orbit, the usual direct modes
remain available for takeover.

## What changed in e2677a47

Portrait views below 700 CSS pixels high use the first row for the
choices. The deck keeps its existing height limit. Fuel, warnings and
the refusal take priority over terrain details while choosing. Extra
readings and help can still require scrolling. Only the toggle asks
the browser to reveal a button, using nearest-edge scrolling. It
neither moves focus nor sends a flight command.

I rebuilt each version on Boat `bx_feqec45j`. In Chromium I opened
`/play?mode=sol` with low detail, selected Flights → Landing controls
and tapped the centre of Auto with touchscreen coordinates. I measured
the buttons before any interaction with them. Locator taps can scroll
the very control being tested.

| View | After tapping Auto on 1229e8bf | After tapping Auto on e2677a47 |
| --- | --- | --- |
| 320 × 480 | [Less than 1 px visible](chromium-320-before.jpg) | [Full keys at y 426–470](chromium-320-open.jpg) |
| 375 × 553 | [19 px visible](chromium-375-before.jpg) | [Full keys at y 481–525](chromium-375-open.jpg) |

Both commands also fit at 390 × 600. In a separate WebKit run at
375 × 553 I flew the tutorial trip to the Moon with the existing
lunar test clock. A temporary copy of the journey used coordinate
taps for Auto and Approach and checked the hit targets before and
after the [fuel refusal](webkit-moon-refusal.jpg). The deck read
“Not enough fuel to hover and return”. The ship stayed in Manual with
3,909 kg on the gauge and no guidance after 65 seconds.

## Verification

The two new touch cases first failed in Chromium on the clipped
Approach button. All 57 cases in
[panel.pw.ts](../../../../tests/landing-deck/panel.pw.ts) then passed
across Chromium, WebKit and Firefox. They check 44 px targets, centre
and corner hits, explicit selection, returning to the direct modes,
the warning and keyboard focus. The production bundle, project
typecheck, scoped ESLint, Prettier and Git whitespace checks passed.
Boat returned 404 after deletion.

This covers emulated viewports. Physical phones, the lead's separate
Autopilot instrument changes and independent review remain outside
this check.
