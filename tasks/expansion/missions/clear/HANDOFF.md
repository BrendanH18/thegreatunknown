# Move clear at a station

Built on `d4a7b6f6`. The panel and browser tests are in `e33a03fe`.

**Move clear** appears with the local flight controls at every port. It
is available before a first docking and after release. The panel suggests
it during manual outward drift beyond the capture speed. Activating it
releases held jets and sends `{ type: 'mode', mode: 'clear' }`. The pilot
uses fuel to move 125 m sideways and brake. Pace and Abort remain available.

While the mode is active, the text beside the button shows the host's
`data.message` once, including **Clear of arrays · speed matched**.
The panel never infers completion, approves a later burn, closes itself
or writes a save. Use **Close station** to return to flight.

## Checks

On Boat `bx_mxmdtbvg`, all 30 panel cases passed across Chromium,
WebKit and Firefox. Full type checking and scoped lint and formatting
passed. Reproduce on a prepared checkout with the following commands.

```sh
pnpm run typecheck
pnpm exec eslint src/ui/portPanel.ts tests/port-deck --max-warnings 0
pnpm exec prettier --check src/ui/portPanel.ts src/ui/portPanel.css tests/port-deck/panel.pw.ts
DECK_CAPTURE=1 pnpm exec playwright test --config tests/port-deck/playwright.config.ts
```

The tests cover touch, pointer, keyboard and a simulated standard pad,
fuel exhaustion, the capture gate, explicit exit and 44 px targets.
At 568 × 320 with a simulated 34 px bottom inset, changing Pace initially
scrolled the status behind the sight. The selected row now stays under
the sight while reaching Pace. The regression checks both edges of the
completion text. On short screens scroll down inside the panel to reach
lower controls. Abort and Close station stay in the header.

The fixture saves native-size PNGs in `artifacts/expansion/stations/deck/`.
The builder checkout has review copies in `artifacts/expansion/missions/clear/`.
Inspect `chromium-release-1280.png`, `webkit-release-390.png`,
`chromium-clearing-390.png` and `firefox-complete-568.png`.

The fixture bundles the real panel and supplies simulated readings on
a blank backdrop. The lead owns the live Far Lantern flight, actual fuel
debit, collision and burn checks, and full-game captures. Native devices
and physical controllers were not exercised here.
