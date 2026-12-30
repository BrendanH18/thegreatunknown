# G29 · From the first lesson to Earth orbit

> **Later changes**
> The original return frame clips two leg rows. The [revised plan](../evidence/webkit-in-flight-1024-641.png)
> keeps all four legs in the same scroll area as the estimates.

On Boat `bx_se4meep9`, a new guest opened `/play` and tapped **Start
tutorial**, scanned Earth and collected dust. In Orbit, **Use 10 m/s →
Add burn → Review burn → Execute next burn** flew the default 60-second
plan once. [Lesson complete](lesson.png) showed a 35.4 km rise to
435.4 km, 0.20 m below the forecast. The tank showed 17,944 kg.

**Preview Moon trip** selected **Fly to… → Moon** and quoted 3,718.73 kg
after margins. **Engage** flew to a 106.6 × 106.7 km lunar orbit.
After scanning and collecting, the guest save held two surveys and
3,882.61 kg. The HUD said **Fuel for Earth · Flights → Space stations**.
Far Lantern quoted 2,089.57 kg. The pilot cancelled without refuelling.

On touch, **Maps → Autopilot → Earth** showed the [return plan](return.png)
with a Far Lantern reminder and 1,100 kg estimated after margins.
After the final burn, [the flight log](home.png) showed 385 × 39,122 km
at Earth and warp returned to 1×. **Survey complete** appeared after
the log cleared. The drive purchase took the balance
from 10 data and 4 resources to 8 and 3. Reload restored both surveys,
the completed objective and 1,138.50 kg.
A paid jump to Lalande 21185 left 638.50 kg, a 60-second cooldown and
two surveys in the saved flight.

## Method and limits

Bundled the game sources at `19e71685` with `pnpm run bundle`. The
temporary Playwright probes used Chromium touch emulation at 390 × 844
on loopback only. The [clock](../../../../tests/lunar/clock.ts) scheduled
animation timestamps. Taps issued the commands, Autopilot chose warp and
flew the burns, and [flightStorage](../../../../tests/e2e/flightStorage.ts)
read the guest slot. No injected settings, saves or fuel.

The first probe timed out on the hidden desktop shortcut. I continued
on the same page and corrected the inputs for Maps and Cancel transfer.
The completed survey hides the lesson, so I checked the stored tutorial
preference on reload. The corrected probe passed end to end in 3.4 minutes.
This fresh guest selected Low at 0.50× and waited 20 seconds at 1× after
collecting Earth dust before opening Orbit. The game remembered the lesson
after the first successful burn. The second route reached a 109 km
lunar orbit and returned to 385 × 39,190 km at Earth with 1,138.16 kg.
Reload and the same paid jump left 638.16 kg and both surveys.

The underlying objective updated during the return coast. The phone
showed guidance then and hid that objective. Neither flight needed a
retry or a fuel stop. Other schedules, physical phones and cloud saves
remain untested. The Boat was deleted.
