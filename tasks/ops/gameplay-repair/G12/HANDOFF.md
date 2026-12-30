# G12 · Fuel before a transfer

> **Later changes**
> These early frames include a clipped leg table. The [revised plan](../evidence/chromium-in-flight-1366-657.png)
> lets the pilot scroll through all legs to the fuel estimate and consent.
> The [current warning](../lead/saturn-flyby.png) names the possible missed orbit.

The flight plan shows estimated kilograms left after all quoted margins,
including steering. The tank can hold more on arrival if the ship spends
less. A transfer with a missing or invalid estimate cannot engage.

In Exploration, the comparison uses the fitted drive or the first drive a
pilot could buy, including relay and rank discounts. Below one fare, the
pilot has to check **I accept the risk of being stranded** and activate
**Engage**. Enter on a destination or checkbox cannot launch that transfer.
One fare earns a warning about the return trip. Two fares need no extra
action. Sandbox points to free service. Manual plans retain their existing
warnings.

Changing the route or the estimate clears acceptance. Engagement resamples
the paused computer and checks the original quote, including changes too
small to affect the displayed number. No save format or flight action
changed. Integrate with the lead's capture budget and precise fuel estimate
in `a3bc6f88` and `0aad3c45`.

## Evidence

| Departure and route | Estimate after margins | Decision |
| --- | --- | --- |
| [Full tank to Mars](evidence/chrome-phone-route.png) | 1,100 kg | Ordinary engagement |
| [Stock return from the Moon](evidence/chrome-lunar-return.png) | 1,100 kg | Check Far Lantern before departure |
| [15,500 kg to Mars](evidence/webkit-one-jump.png) | 500 kg | One basic jump, no fuel for a second |
| [14,000 kg to Mars](evidence/webkit-risk.png) | 0 kg | Explicit acceptance, also checked at [320 × 568](evidence/chrome-short.png) |

The full-tank screenshot is from the bundled game after buying a drive.
The other images use the [browser fixture](../../../../tests/autopilot/transferDialog.ts)
with a stock ship, the game's transfer solver and the actual panel. The
lunar case flies the outbound leg in the patched-conic test harness. The
fixture records the final command without starting the selected leg.

## Checks and limits

Boat `bx_vhkgeawj` used `920b1301` plus the lead's transfer source and
tests from `0aad3c45`. TypeScript, the Vite bundle, focused ESLint and
Prettier checks, and 72 Vitest cases in the jump reserve, Autopilot
program and transfer suites passed.

All 21 focused Playwright cases passed across Chromium, Chrome and WebKit.
Each ran the three transfer panel cases, both the Enter and touch Autopilot
journeys, the Mars quote in the bundled game and the multi-burn warning
followed by a jump to Sol. An earlier WebKit run lost its fixture page
during a development server reload while files were changing. The final
run used unchanged files and no retries.

The lunar fuel stop is advice when less than three basic fares remain.
The panel does not know the future station quote. It cannot guarantee
docking, a jump or recovery. On short screens the pilot scrolls through
the legs while reviewing the totals and warning. Touch checks used browser
emulation on Linux. Native hardware and integrated recovery after arrival
remain outside this panel check.
