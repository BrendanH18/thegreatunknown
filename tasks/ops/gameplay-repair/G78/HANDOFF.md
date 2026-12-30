# G78 · Advice in transit and after the last fare

On `75ef28dd` the Survey guide suggested trading the engine during a
Venus transfer. [The upgrade guard](../../../../src/flight/journeyPanels.ts)
checks [busy](../../../../src/flight/autopilot.ts), which covers steering
and burning. Coasting permits a purchase, but trading the engine before
arrival can cost the pilot an upgrade they could keep. The guide now
points to the active transfer and distinguishes a reload with guidance off.

After the Earth and Moon survey, an idle pilot targeting Venus sees the
next reachable scan or dust pass. Clearing the target or selecting Earth
favours the affordable return. The journal keeps the exact completion
marker. Flight warnings, active controls and missions still take priority
on the HUD.

Outside Sol, a pilot short of a fare sees the fitted price in the guide.
It checks the fuel cost of one jump, all intervening drive purchases and
what the current world can still pay. A selected survey keeps its action
alongside the fuel warning. When there is no such way home, check for an
earlier checkpoint. A previous save may be unavailable. No change to
flight commands, the economy, save formats or checkpoint retention.

## Verification on Boat

Used `bx_6f5x2sag` with the prepared dependencies and the source delta
from `9d04003c` through `75ef28dd`. Six cases failed against the original
advice. The [focused tests](../../../../src/game/campaignHint.test.ts)
include the relay's 200 kg boundary, earning and buying a cheaper drive,
hazards, selections, a reload, cooldown and the original trade fallback.
TypeScript, scoped ESLint, Prettier and 558 tests in 42 files passed.
The production bundle built with Vite's large chunk warning.

```sh
pnpm run typecheck
pnpm exec vitest run src/game src/ui tests/m6-progress --maxWorkers=1
pnpm run bundle
TGU_ATLAS_PROOF=1 pnpm exec playwright test --workers=1 \
  --project=chromium --project=webkit last-jump.spec.ts
```

The [last-fare test](../../../../tests/e2e/last-jump.spec.ts) passed in
Chromium and Linux WebKit. Two paid jumps from the G71 fixture left
138 kg at Ran. The [HUD](chromium-shortfall.png) and
[guide](chromium-shortfall-guide.png) fit at 390 × 844 during cooldown.
The only later player-facing change was wording for an earnable discount,
checked again in the Lalande flight below.
An earlier concurrent preview failed Vite's lock check and interrupted
Playwright trace cleanup. The passes above ran separately from that preview.

## Additional Chromium checks

Temporary Playwright checks used the production bundle on loopback,
Low detail, the lunar presentation clock and the game's controls.

* Start a guest Earth flight, scan and collect, buy Main engine 1 and
  engage Fly to… → Venus. Fast-forward to a [solar coast](engine-transfer.png).
  Open Flights → New & saved flights → Survey guide. Compare
  [engaged](engine-coast-guide.png) with [reloaded](engine-reload-guide.png).
* For a separate arrival check, start from the G71 Earth archive with
  the Moon sampled, discovery, completion and primary events added, 8 data,
  3 resources, Jump drive 1 and a 400 km circular Venus orbit with
  1,138 kg. The [HUD](venus.png) and [guide](venus-guide.png) offered
  the selected scan. Clear the target for the [two-jump route](venus-cleared-guide.png).
  Reselect Venus, scan, [collect dust](venus-dust.png) and see the
  [return route](venus-sampled.png) again.
* Set the same Earth archive to 750 kg and choose **Jump anyway** for
  Lalande 21185. At 250 kg, follow the [target prompt](earn-hud.png)
  and [guide](earn-guide.png), scan World 1 and collect its dust.
  [Buy Jump drive 2](upgrade-guide.png) for 4 data and 2 resources.
  Wait out the original cooldown and [pay 250 kg](discount-return.png)
  to return to [Earth](home.png). The first assertion expected “Earth”
  on screen. This archive calls Earth “First Light”. The corrected
  check also read the guest slot and verified `sun`, `earth` and 0 kg.

These are separate transfer and arrival checks. No continuous Earth,
Moon and Venus journey, native device, hosted service or signed-in
account was tested here.
