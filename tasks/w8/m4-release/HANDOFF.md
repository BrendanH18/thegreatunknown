# M4 · Return deck

Production source and tests at `aae609039a5a401e8ee75c7931a041a7416e9e44` on
`82554ad19375bf977a9ef3e90d730f6e84acf800`. The receiver calls
`mountReturn()` in `tools/flight/earth-display/main.mjs`. The lead supplies
Vite contact, maps, W2 camera and gauges, W4 ascent, W5 sunset, W7 navigation
and W9 audio in the combined build. For ordinary orbit, import
`./flightSpace.css` after compact.css in src/ui/index.ts and toggle the HUD
class `cockpit` when updating the view. W10 has the control names.

Use Fast assist to switch to Real time. Each display turn requests at most
64 fixed ticks in an 8 ms slice or elapsed 60 Hz time capped at 8 ticks.
The pilot still chooses the endpoint and holds each decision. P or Escape
pauses and resumes when available. View cycles chase, close-up and cockpit.
Sunset borrows the supported frame. Choose Depart, Ascend and Hover, then
Close to restart or return to Flights. No save writes. Rotation fits the
existing camera and may leave bars. The WebGL2 fallback limits the scene
to 112,000 pixels, WebGPU to 480,000. The HUD stays native.

## Focused checks on bx_7necnryg

Frozen install on the foundation with `sfw pnpm install --frozen-lockfile`.
The following passed on the clean detached source above.

```sh
sfw pnpm exec prettier --check tools/flight/earth-display tools/flight/return-view src/ui/{compact,flightSpace}.css tests/m4-controls
sfw pnpm exec eslint --max-warnings 0 tools/flight/{return-view,earth-display,return-instruments} tests/m4-controls
sfw pnpm exec vitest run tests/m4-controls
node tests/m4-controls/press.mjs
sfw pnpm exec tsc --noEmit -p artifacts/w8/m4-release/types.json --types node,vite/client
```

The focused config extends tsconfig.node.json and includes pace.ts,
earth-display/control.ts and controls.test.ts. Without vite/client, the
worker import lacked declarations. The earlier full typecheck on c8900a51
failed in flight-profile.manual.ts and orbit-review/fixture.ts on this
foundation. The lead owns integrated gates and W10 the live flight.

Four unit checks passed. Chromium and WebKit passed touch, keyboard, revoked
Land, restart focus and nine-point hits at 1280×720, 390×844, 844×390 and
320×480. On dd7731c3, removing a held Land lost its release and the next
Sunset tap. The fix discards a revoked press before accepting the next one.

Boat retained `/home/user/w8-m4/artifacts/w8/m4-release/`, including initial
misses, aae60903.log, types-vite.log, layout.log, original PNGs and
manifest.sha256. With W2 ef85c8e, sample telemetry and reserved 76×44 audio
space, controls and readings fit without text overflow at the first three
sizes. Centre hits reached the view. These are component measurements.
Ship clearance, lighting, final audio, live performance and the combined
orbital HUD need the integrated build. No Pi transfer.
