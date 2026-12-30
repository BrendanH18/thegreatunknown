# G70 · Return advice after the Earth and Moon survey

On `f07991ae`, a completed survey keeps its exact return marker in the
journal. The HUD reads the current orbit, fitted fare and cooldown without
writing advice to the save. It yields to hazards, missions, scans, planned
burns, flight controls, station controls and explicit survey targets.
At a sampled Venus the pilot can see the two-jump route. At another star
the last affordable fare takes priority over selecting a new survey.
The Survey guide checks the same fares before recommending optional gear.

An engine bought with Earth earnings can stay aboard. On the Moon or
Venus, a reachable survey can cover the missing data. The trade remains
available in Upgrades until a second discovery. An engine bought after
surveying Venus first still gets the trade advice there.

## Repeat on Boat

```sh
pnpm run bundle
pnpm typecheck
pnpm exec vitest run src/game src/ui tests/m6-progress --maxWorkers=1
pnpm exec playwright test -c tests/m6-onboarding campaign.pw.ts --project webkit
```

The production build on `bx_ugqhkkk7` passed with Vite's large chunk
warning. TypeScript, scoped ESLint and Prettier passed. All 539 cases in
42 Vitest files passed. The new cases use earned Earth and Moon surveys,
the exact discounted fare boundaries, selected targets, a hazardous
orbit, active controls, a sampled Venus, and an engine purchased at
Earth or Venus. They verify the stored completion text across reloads.

## WebKit flights

The [campaign test](../../../../tests/m6-onboarding/campaign.pw.ts)
passed in 10.2 minutes. A stock guest surveyed Earth and the Moon,
returned to Earth, bought the drive and jumped to Lalande 21185.
After reload, the [HUD](cooldown.png) showed 638 kg and the cooling
drive. The [Survey guide](cooldown-guide.png) explained the unpaused
wait and showed the remaining time. At 390 × 844 after cooldown, the
[HUD](last-fare.png) and [guide](last-fare-guide.png) both directed the
pilot to Sol. The pilot paid 500 kg, saw **Survey complete** alongside
station directions again, then transferred to Meridian without a tow,
docked and [refuelled](serviced.png). The saved berth held two surveys
and 18,000 kg. An earlier assertion expected a single line across two
guide fields. The final run checked the fare and countdown separately.

For the engine check, start a fresh guest flight, choose **Fly on my own**,
scan Earth and collect its dust. Buy Main engine 1. Use **Maps → Autopilot
→ Fly to… → Venus**, engage and fast-forward the coasts. At the first low
pass the [HUD](venus-engine.png) showed **Scan for jump drive data** at
386 km with 1,138 kg. **Flights → New & saved flights → Survey guide**
[recommended Venus](venus-engine-guide.png). **Flights → Upgrades** still
offered **Review trade-in**. Return to flight, scan Venus and buy Jump
drive 1 without collecting more dust. [Both upgrades](venus-kept-engine.png)
remained installed with 3 data and no resources left.

The temporary engine check used the visible Maps control after a keyboard
shortcut immediately after closing Upgrades failed to open Autopilot.
It passed in 8.4 minutes. In a separate retry I observed canvas focus and
no open dialogs before pressing Y. Autopilot opened on that first press.
The cause of the earlier missed shortcut is unverified.

Both runs used the production bundle, Low detail, the lunar animation
clock and normal flight controls on loopback. The parallel runs used
separate preview ports. These are Linux WebKit captures. The completed
Venus case and the engine-first Moon case have unit coverage only.
No native device, cloud account or hosted service was tested.
