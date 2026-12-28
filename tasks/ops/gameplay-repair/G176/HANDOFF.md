# G176 · Io landing instructions on a short phone

All three new [panel regressions](../../../../tests/landing-deck/panel.pw.ts)
failed in Chromium on `a7feed92`. With [G174](../G174/HANDOFF.md) production
files from `8d318017`, all 159 panel checks passed in Chromium, WebKit
and Firefox on Linux. The nine Io checks passed again after the comparison.

## What the pilot sees

These Chromium captures show the landing panel at 320 × 480. The blank
canvas belongs to the isolated panel fixture. For the before captures,
soft text assertions let the pilot continue past the incorrect cue.

| Reading | Before | After |
| --- | --- | --- |
| Settle at 4.96 m with 85 kg | [Raise Vertical to climb](before-stop.png) | [Rough · Zero rates](after-stop.png) |
| Powered hover at 3.10 m with 64 kg | [Uneven ground](before-hover.png) | [East or North ±1 m/s](after-hover.png) |
| Moving north at 0.47 m/s over uneven ground | [Zero rates to stop](before-moving.png) | [Zero rates once clear](after-moving.png) |

On the [clear patch](after-clear.png) the pilot sees **Zero rates to stop**.
The [higher reserve](after-reserve.png) also gives the sidestep at 3.10 m.
The tests scroll the controls into view, check the touch targets and
verify that the speed readings, warning, fuel and active control do
not overlap. Taps on Zero rates, North and + issue the expected Rate
commands, including North +1.0 m/s and a final stop.

## Scope and checks

A temporary controller probe sampled the [G171 site](../G171/HANDOFF.md)
on Io with 127.9, 120.2 and 200 kg at 8 m. The panel tests use rounded
readings from those flights. The first starts with about 57 s of hover
and crosses into the fuel warning while braking. The second starts
with about 53.6 s and already shows low fuel at 4.96 m. The third stays
above reserve. The late stop samples come from tapping at 3.42 m.
The panel test checks the earlier 4.96 m instruction and resumes with
the 3.37 m reading after that tap. It does not require the deck to
recommend interrupting Settle below 3.5 m.

These are browser touch events on the production panel with supplied
flight readings. Timing, real terrain and touchdown are separate
controller checks under G175. No physical phone was tested.

Boat `bx_jew99nt7` returned 404 after deletion. Checked with

```sh
node_modules/.bin/playwright test --config tests/landing-deck/playwright.config.ts panel.pw.ts --reporter=line --workers=3
node_modules/.bin/prettier --check tests/landing-deck/panel.pw.ts
node_modules/.bin/eslint tests/landing-deck/panel.pw.ts --max-warnings 0
node_modules/.bin/tsc -p tsconfig.node.json
```
