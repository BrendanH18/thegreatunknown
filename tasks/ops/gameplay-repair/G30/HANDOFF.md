# G30 · Stock Exploration flight to Mars

> **Later changes**
> This flight recorded the original late fuel hint. The [new alert](../evidence/earth-after-moon.png)
> points to stations earlier. Route quotes now label arrival as an estimate.

**Recovery passed on desktop and touch.** Fresh guests at `/play` chose
**Fly on my own** and **Fly silent**. The desktop pilot pressed **Y**
immediately. The phone pilot scanned and collected at Earth, then tapped
**Maps → Autopilot**. Both chose **Fly to… → Mars → Engage**. At 100000×,
press **]** or tap **Fast-forward transfer coasts**. Autopilot returned
to 1× for burns and handed back control in Mars orbit.

The [quote](estimate.png) showed 5,375 of 6,118 m/s, arrival at T+422 days
and “Est. fuel after margins” of 1,100 kg. Neither pilot saw “uses all
fuel” or a risk checkbox. Both arrived with 1,138.36 kg and 766.6 m/s.
The desktop orbit was 209 × 17,188 km. The phone pilot reloaded in Mars
orbit with the same fuel and one surveyed world.

**Guidance gap.** After the arrival message, both objectives read “Find
Earth in the Sol system”. The phone Survey guide suggested reviewing a
jump drive. Neither pointed to Aster Vale. The [station cue](../../../../src/game/guide.ts)
requires less than 1,100 kg here. The first explicit tow hint appeared
inside **Flights → Space stations**.

**Quote transfer** offered a [free tow](tow.png) to Aster Vale. Transfer
and approach required 2,611 m/s on desktop and 2,612 m/s on the phone.
**Confirm tow** cost 0.00 kg and brought both ships to 160 m. Choose
**Guided approach**, tap **Pace** twice and wait for “Ready to dock.
Press Capture.” **Capture** left 1,109.53 kg and 1,109.37 kg respectively.
After **Service ship** and reload, both [restored the berth](resumed.png)
with Visit 1 and 18,000 kg. The phone save retained the Earth survey.

On a third fresh flight at 620 × 740, **Select target → Earth** showed
Earth at 157.1 Gm but left “Find Earth in the Sol system” unchanged.
**Autopilot → Fly to… → Earth** needed 3,950 m/s with 691 available
after margins. The refusal gave no refuelling directions. After the tow,
service, reload and **Depart → Move clear → Close**, the ship had
17,953 kg. The new Earth quote fit at 5,366 of 6,109 m/s. This check
stopped at the return quote.

Boat `bx_yn2syueh` ran the bundled game from `19e71685` in Linux
Chromium 160 with software WebGL2, Low graphics, 1152 × 736 desktop and
390 × 844 touch emulation. Temporary Playwright probes used the
[animation clock](../../../../tests/lunar/clock.ts) and read guest saves.
All flight actions used game controls. No injected flights, changed costs
or physics shortcuts. All three probes passed and the Boat was deleted.
No arrival qualified for a paid transfer. Native devices and cloud saves
were outside this check.
