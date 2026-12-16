# M5 · Galaxy navigation

Production source `a178872c6f26911913fd459c5fb4e9c747ea9c8c` is in integration
`52746d9d406bd6bcc3d5f70305e4d00ebedf0355`. Test pin
`25303104ad2f9723b33403c789bdd733737b8a88` adds only the focused suite.
Build the integration with the route, chart, generation and profile together.

Galaxy changes scale. Explore regions loads real targets. Browse stars → Binary
stars selects the first travelling primary in survey order. Star details works
at home and for observation-only rows. Escape and Back to atlas return focus.
Only Review jump → Confirm jump submits travel.

On Boat `bx_7necnryg`, the integrated build passed the frozen install, build
and all 10 existing Chromium atlas tests. Run from the integrated root with
the test directory from the test pin.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm run build
sfw pnpm exec playwright test --project=chromium --workers=1 tests/e2e/atlas.spec.ts tests/e2e/atlas-search.spec.ts tests/e2e/atlas-route.spec.ts
sfw pnpm exec prettier --check src/ui/atlas.ts src/ui/atlas.css src/ui/atlas/browse.ts tests/m5-navigation
sfw pnpm exec eslint src/ui/atlas.ts src/ui/atlas/browse.ts tests/m5-navigation --max-warnings 0
sfw pnpm run typecheck
sfw pnpm exec playwright test --config tests/m5-navigation/playwright.config.ts
```

Logs and screenshots remain in `~/w8-m5-live/artifacts/w8/m5-release/`.
The first suite needed a canvas type annotation and formatting. Its four
browser cases passed but the preview child required manual termination.
The revised launcher runs the installed Vite child directly under Playwright.
Formatting, lint and typecheck passed. Both Chromium and WebKit passed both
routes again with automatic teardown (`paths2.log`, four passes in 1.2 min).
The new tests cover keyboard, 390×844 touch, rotation to 844×390, real
Sandbox seed 0 pair selection and cancellation. W10 covers actual travel.
No native-device or hardware GPU claim.

Inspected Chromium originals in `artifacts/w8/m5-release/52746d9d/` on pi5.
`galaxy.png` shows six sampled regions and 381 stars at 1280×720.
`first-pair.png` (390×844) and `other-pair.png` (844×390) keep the ID,
fare and actions visible. Review jump wraps within its landscape button.
