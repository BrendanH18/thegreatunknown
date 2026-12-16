# M5 Galaxy chart

W2 source and tests at `a015bb5ef8229076a640ee3d0b2000c68bb85025` on
`19b432d13feab8503de1e04779be5822cc4d9432`. Requires W1's exported regions,
W3's chart and W8's seed, schedule and disposal wiring. Tested those files
over detached integration `52746d9d406bd6bcc3d5f70305e4d00ebedf0355`.

The chart clips W3's square in light-years, with Galactic north towards
the viewer. Opacity rises from 4,096 to 32,768 ly across the shorter axis.
One 4 MiB square survives pan and zoom until the seed changes or the atlas
closes. A worker failure leaves navigation working without the light layer.
The selected star takes caption priority. Crowded views can omit captions.
Region labels select returned stars, never a texture coordinate or cell centre.

## Focused checks on bx_xssgn86s

All final commands exited 0. The frozen pnpm install through sfw
reported no block or unsupported registry.

- `sfw pnpm install --frozen-lockfile` and `pnpm run typecheck`.
- `sfw pnpm exec prettier --check src/ui/atlas/{plot,geometry,galaxy}.ts tests/m5-chart`
  and `sfw pnpm exec eslint src/ui/atlas/{plot,geometry,galaxy}.ts tests/m5-chart --max-warnings 0`.
  First ESLint run caught a missing Node console import in the probe. Fixed.
- `sfw pnpm exec vitest run tests/m5-chart src/ui/atlas` passed 12 tests.
- In a loopback-only namespace, `node tests/m5-chart/route.mjs "$d/verified-photos"`
  exercises Chromium flight → G → Browse stars → Regions at 1280×800
  and 390×844 DPR 2. Both selected `gen/1/494,-316,862/0` from Arm 1.
  The probe checks blank light, zoom, pan, caption separation and release on Escape.

Logs and integrated originals remain in `~/tgu/artifacts/w2/m5-release/proof`
on Boat. Inspected originals in `/home/pi/code/thegreatunknown/artifacts/w2/m5-release/`
are `1280.png` and `390.png` from the earlier paired flight at W2 `77ea5f72`,
W1 `a29dfb7` and W3 `fe46713` with the three atlas wiring calls before W8.
All six captions and Sol were legible in both. Integrated canvas heights
changed with W8's layout. No hardware or other browser claim. Full gates,
release hosting and independent review belong to the lead.
