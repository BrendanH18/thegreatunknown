# G65 · Keep the lander in view

> **Later changes**
> The steering frames predate the [Level indicator](../lead/touch-recovery.png).
> The ship is under landing assist when this view is open.

At 390 × 844 the sound choice crossed the [nose](../G47/approach-stick.png)
and [hull](../G48/touch-recovery.png). On `8dde8e00` the 44 px button row
occupied y = 211–255 with Landing open and 314–358 with Controls open.
With both open, the [steering keys](both-before.png) covered the engines.

The choice now follows Time warp at 98–142 and 118–162 respectively.
The flight log follows sound. With both panels open in chase view, phones
375–470 px wide and at least 812 px tall can split the jets around the hull.
Shorter screens and active guidance or lesson layouts keep the two-row
landing tray. No change to audio consent, camera or flight commands.

## Recheck

Open `/play?seed=1&body=moon&lat=15&lon=112` as a guest. The captures use
Chromium on Boat, touch emulation, software WebGL2, Low at 0.5 scale.

* Choose Auto → Approach, then [Level near 8 m](landing.png).
* At the initial hover, close Landing, open Controls, tap Pitch ↑ and
  [Stop rotation](steering.png).
* Open Controls with Landing still open at [25 m](both.png) and
  [near 8 m with simulated safe areas](safe.png) at 375 × 812.

On `bx_5yftze9f`, I applied the source diff from the `9d04003c` snapshot
to `8dde8e00`, then G65. The new height check failed on the original
bundle. On the final bundle, nine focused Chromium and Linux WebKit
cases passed across landing controls, sound, focus, takeover and Stop
rotation. The safe-area override ran only on Chromium. TypeScript,
scoped ESLint and Prettier passed.

Before splitting the landing keys, the seven normal-flight portrait HUD
masks passed, peaking at 45,030 of 329,160 pixels in powered cockpit.
Expanded controls are outside that measurement. Physical phones remain
untested. At close range a wingtip can still meet the outer keys.
