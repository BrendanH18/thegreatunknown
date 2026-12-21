# LP-SOUND · Flight sound and Welcome

Open `/play` with a fresh guest profile. Press **V** for the cockpit.
The sound choices align with Flight tools on desktops and tablets.
The integrated layout reserves a second row for time warp on narrower
phones and clears the overhead display in landscape. On tall phones
(360–470 CSS px wide, at least 740 px tall), the capsule leaves space
for survey feedback. The 44 px targets extend beyond the
glass. Guidance, open flight controls, landing, walking, station and
pause retain their separate layouts.

Only the cockpit invitation changes size. Desktop width follows the
overhead instrument. On tall phones the text backing ends closer to the
copy, keeping the actions in place. No sound state or markup changed.

Boat `bx_s442agau` used the release at `4b9b4c82` plus these edits.
`pnpm run build`, scoped ESLint and Prettier passed. In `m6-sound`,
`layout`, `flight` and `guidance` passed eight checks across Chromium
and WebKit. WebKit skipped two Chromium-only cases. The portrait
`m8-hud` first survey passed all seven masks at 390 × 844. Powered
cockpit coverage fell from 48,460 to 47,649 of 329,160 pixels.

Local captures in `artifacts/launch/sound/` include the before and after
flight views and `final-*.png` portrait frames, masks and JSON counts.
Chromium used software WebGL2, Low, DPR 1. Phones are emulated. Native
Apple devices and the specialist gameplay journeys were not run here.
