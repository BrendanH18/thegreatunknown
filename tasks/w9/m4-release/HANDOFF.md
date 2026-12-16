# M4 return sound

Checked detached `c31c6429678241b0fc4c3d227ce3a1468e3690e2` on replacement
Boat `bx_b4q2mtk9`. The production files match `637d50aa`. W8 confirmed
the 76 × 44 Sound button on `.ri-audio`. Call `returnAudio(host, signal)`
once, `show(page)` after a successful publication and `dispose()` at teardown.

The player must choose Enable sound after transfer and again after leaving
the tab. Fly silent opens no device. The slider starts at the stored game
volume and changes only this visit. The existing flight voices use Earth
dynamic pressure and fuel spent between published ticks. The pilot hears
hull vibration in any camera. A single low knock marks pad load, without
predicting stable support. No sample downloads or waits in the flight loop.

## Focused checks

All exited 0 on the checked pin. Logs are in
`/home/user/M4-w9/c31c642967/` on Boat. Exact stop verified at 06:14:54 UTC
with completed snapshot `2bb9c86b-cc7d-49e4-99a0-46763b6029a8`.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/audio/flight.ts tools/flight/return-audio tests/m4-audio
sfw pnpm exec eslint --max-warnings 0 src/audio/flight.ts tools/flight/return-audio tests/m4-audio
xvfb-run -a node tests/m4-audio/playback.mjs
sfw pnpm exec vitest run src/audio
sfw pnpm exec tsc --noEmit
```

45 unit tests passed. Headed Chromium 160.0.8195.19 used a 390 × 844
touch viewport, the bundled adapter and synthetic published readings.
At volume 0.4 the destination tap measured sample peaks of 0.03964 for
paid thrust and 0.00987 for 8 kPa. Unpaid vacuum, pause and a held Brake
decision measured zero. Three presentations of load started one additional
oscillator. Delayed Cancel, Mute, zero volume, a real tab switch and a
terminal page each closed their device. No acoustic or native device claims.

Earlier logs under `/home/user/M4-w9/` retain formatting, lint and harness
failures. Playwright's single-page context rejected a second tab, then
focus emulation masked the switch. The final test disables emulated focus
and asserts blur and closure. Visibility-only retirement and integrated
flight layout still need coverage in the release run.

The initial type check timed out. On `637d50aa`, `pnpm run typecheck`
passed app and worker compilation, then exited 2 in the Node project.
`tests/e2e/flight-profile.manual.ts` lacks manual evidence imports and
`configureLab` and has an indexing error. `tools/orbit-review/fixture.ts`
lacks `jobs`. Sent these foundation failures to the lead for integration.
