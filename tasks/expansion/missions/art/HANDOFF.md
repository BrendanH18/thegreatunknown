# Mission insignia

Built on `162a7c52`. [missionArt.ts](../../../../src/ui/missionArt.ts) exports
`missionPatch(kind, bodyId)` and `rankPatch(merit)`. Both return a fresh,
decorative SVG. The board supplies dimensions and the accessible mission or
rank name. Append a fresh patch wherever it appears to keep each clip and
gradient reference local.

The nine scenes are original SVG drawings. The star field uses a private
fork of the game's generator keyed by anchor ID. The pictures illustrate
the activity and do not depict the anchor's actual terrain or orientation.
The rank set uses the shared merit thresholds. Wings, chevrons and the
three stars above Fellow distinguish advances in addition to colour.
No downloads, external assets, additional dependencies or live resources.

## Boat verification

On `bx_fpavyrk7`, the following passed with the prepared dependencies.

- `pnpm run typecheck`
- `pnpm exec eslint src/ui/missionArt.ts tests/mission-art --max-warnings 0`
- `pnpm exec prettier --check src/ui/missionArt.ts tests/mission-art`
- `pnpm exec playwright test -c tests/mission-art` ran six passing checks in
  Chromium, Linux WebKit and Firefox. The tests cover duplicate placements,
  local references, inert input, sizing, deterministic variation, distinct
  designs and rank thresholds.

The [gallery test](../../../../tests/mission-art/patches.pw.ts) writes
`artifacts/expansion/missions/art/{chromium,webkit,firefox}.png` at 1100 × 818,
device scale 1. Inspected all three galleries at 160, 64 and 32 CSS pixels
after adjusting the camp pennant and senior wing outlines. This fixture
uses the flight palette. The integrated panel's layout and native Apple
rendering remain separate checks.
