# W2 · M0 empty scene

Based on W10 b9599b0. The root imports Three lazily, renders on initial
size and size changes, and reports the actual backend in #status. The
backing buffer is capped at 2× and 4096 px per side. WebGL restoration
restarts graphics. Other device loss offers reload. No M1 content or loop.

## Reproduce in the Boat base fork

Check out the candidate in ~/tgu with the base browsers installed. Run
`sfw pnpm install --frozen-lockfile`, `pnpm run format:check`, `pnpm run lint`,
`pnpm run test`, `pnpm run build` (includes typecheck), `pnpm run test:e2e`,
then `node src/render/probe.mjs`. The probe serves dist on port 4173 and
closes preview. Use its unsafe flags only for this local software test.
Chromium needs `--enable-unsafe-webgpu --enable-unsafe-swiftshader
--use-angle=swiftshader --enable-features=Vulkan --use-vulkan=swiftshader`.
Without the last flag this VM returned white despite reporting WebGPU.
Chrome uses Playwright channel chrome. WebKit uses defaults.

## Results

Ignored Pi evidence in artifacts/w2/empty/ includes checks.log with the
tested HEAD, raw samples and warnings, PNGs named for each browser, restored
views, Chrome context recovery and the unsupported-device message. The
implementation run at 1c3db9e passed formatting, lint, strict builds, six
unit tests, ten HTTP/browser tests including no-script, and the probe.

| Browser | CSS viewport | Backend | Ready ms | Median resize + draw ms |
| --- | --- | --- | ---: | ---: |
| Chromium 160 | 1280×720 | WebGPU | 170.62 | 1.17 |
| Chrome 151 | 1440×900 | WebGL2 | 230.94 | 2.23 |
| Linux WebKit 27.2 | 390×844 at DPR 3 | WebGL2 | 434.16 | 21.08 |

Ready measures local navigation through first submission. The six timed
resize events include synchronous CPU work only. See 1c3db9e.log. All
three sampled RGBA (2,18,50,255) after ACES, stayed idle for 200 ms and
redrew after synthetic page hide/show. Tracked GL objects balanced on
teardown and the WebGPU device was destroyed. Chrome also passed forced
WEBGL_lose_context recovery. No renderer errors. Chrome logged adapter
fallback, ReadPixels stalls and an unrelated /favicon.ico 404 in the
W10 shell. Vite warns about the 812 kB render chunk (219 kB gzip).

Recheck the r187 internal RAF stop, partial backend cleanup and GL
framebuffer workaround on Three upgrades. The probe counts API calls,
without measuring driver memory, native GPU time or real Safari performance.
Hosted HTTPS and native devices remain separate integration checks.

F002 round one found light text on a white Chrome error surface. The
integration revision hides the broken graphics surface, retains its size,
listens during back-forward cache suspension and distinguishes a module
download error. The probe captures both interruption cases before restoration.
Keep these checks when wiring up the simulation.
