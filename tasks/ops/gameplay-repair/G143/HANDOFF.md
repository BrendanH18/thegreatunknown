# G143 · Sound and Skip on a tall phone

The original [speaker test](../../../../tests/e2e/compact-speaker.spec.ts)
failed at line 73 in Chromium and Linux WebKit. Both traces showed the
lesson still at `offer` with `landingOpen` on the HUD after Guided approach.
In `669ebb25` the [landing layout](../../../../src/ui/hud.css) began
enforcing the [rule for the invitation](../EVIDENCE.md#who-has-the-controls)
on tall phones too. The old assertion expected Skip through the open deck.

The revised test keeps the signed-in journey and timeouts. At 440 × 956
with sound expanded it checks the hidden, pending offer and the tap targets
for Enable, Pause, Cut thrust and Close surface flight. It dismisses sound,
checks Cut again, closes the deck and expands sound again. Both lesson
actions must be reachable. Tapping Skip must bring up Replay lesson.
No production code changed.

| Browser | Landing controls open | After closing the deck |
| --- | --- | --- |
| Chromium | [Manual, 17,987 kg](chromium-pilot-landing.png) | [Start lesson and Skip](chromium-pilot-offer.png) |
| Linux WebKit | [Manual, 17,996 kg](webkit-pilot-landing.png) | [Start lesson and Skip](webkit-pilot-offer.png) |

On Boat `bx_3vskfuk6` at `c3348a46`, using the existing production bundle
from `2ec7e0f8`, all four cases passed with no retries. TypeScript, scoped
ESLint and Prettier passed. The runs used emulated touch, software graphics
and a local test identity. Native devices and live accounts remain untested.

```sh
TGU_SCREEN_MATRIX=1 TGU_CLOUD_EVIDENCE=/tmp/g143-evidence pnpm exec playwright test tests/e2e/compact-speaker.spec.ts --project=chromium --project=webkit --workers=1
```
