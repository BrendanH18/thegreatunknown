# M7 W1 · Observatory from a live flight

Private source `12bd119379dc7a037c4dff9b06787188ef8893e4` on `feat/w1/m7-release`
starts at `a8f292ed23bba73a61055a9c9ce838753baadb15`. The first usable source
was `e79f484d41e7f0c4f57dc490de7a4858de5ef564`. The follow-up
`5cf3a87842b8ae3b0be8418ad5d90c872ed74b47` added W3's batched sky sampling.
Use the combined branch to build. W8's deck and the five real instrument
modules are intentionally owned elsewhere. No generated records, test
instruments, package changes, hosted services or paid jobs were added.

## Player path and ownership

- Choose Flights → Observatory in the same flights that offer Photograph.
  The native opening dialog takes focus immediately. Escape works while the
  module is in transit. An active guided burn must be aborted first. The
  existing pause path releases input and cancels an active scan. The live
  camera, flight and audio owner remain in place. Closing resets the frame
  baseline and restores the prior pause and focus.
- Selection aborts the previous Sandbox and retires its instrument. Only an
  actual renderer borrower must drain. An exact index page, selected row at
  TDB zero and current identity are required for six targets. The refused
  pulsar has a beam profile and grants no arrival. Sun and Jupiter use Sol
  from Sandbox 0. The flight has no observation transaction.
- Each deck owns a display, a lazy renderer and one reusable synchronous
  `observatory-draw` event for W8. A first successful draw precedes ready.
  The buffer is bounded to 64–4096 per axis and 1,440,000 pixels. Continuous
  motion aims at up to 24 draws/s, with fresh draws on input and resize.
  Game and OS reduced motion both suppress autoplay. Hidden tabs stop the
  model clock and cancel unfinished work. Retry after loss replaces the
  dialog and graphics owner at the same target without releasing the pause.
  Flight diagnostics include the target, phase, backend, draws and model time.

## Rehearsal and evidence

All commands ran in `/home/user/tgu` on W1 Boat `bx_5zmzfgae`. Evidence and
the first failures remain under `/home/user/m7-owner/` on that VM only.
The frozen install on the exact base reported pnpm 10.34.5, already current.
No firewall blocks or additional registries. Browser binaries were present.
The following are the reproduction commands. Use a fresh output directory.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec vite build
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec eslint --max-warnings 0 src/flight/{play,view,observatory}.ts src/ui/{index,menus}.ts src/observatory/{index,owner,renderer,session}.ts tests/m7-owner
sfw pnpm exec prettier --check src/flight/{play,view,observatory}.ts src/ui/{index,menus}.ts src/observatory/{index,owner,renderer,session}.ts tests/m7-owner
sfw pnpm exec vitest run tests/m7-owner src/flight/actions.test.ts src/flight/ticks.test.ts src/flight/journeyService.test.ts src/flight/viewQuality.test.ts src/flight/warm.test.ts src/audio/lifecycle.test.ts tests/m6-guide
sfw pnpm exec playwright test -c tests/m7-owner/playwright.config.ts --output="$HOME/m7-owner/journey4"
```

The final W1 patch was rehearsed on `16c6675384fd8ccccdeba59b46a4a4d3b148a44c`
as Boat-local `3a48346060f59f8486b12fff3a38b716e85d284d`. Both diffs from
their respective parents have stable patch ID `027171b5b8f4772e7062d65b2e1e34dd6c9ab1ef`.
The six lazy chunks include Observatory JS at 16.66 kB gzip. The Vite build
passed with a chunk-size warning. The required table in dist was 2,113,536
bytes with SHA-256 `2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6`.
All three type checks, scoped ESLint and 86 tests in eight files passed.
Ten of these cover real catalogue selections, cancellation during worker
resolution and buffer bounds. See `build6.log`, `unit-final.log` and the
corresponding `*-final.log` files.

`journey4.log` recorded four passes in 4.5 minutes. The deliberate WebGL2
loss ran on desktop Chromium only, skipped on WebKit and phone. The main
flow ran on all three with WebGL2, DPR 1 and no unhandled page errors.
Desktop Chromium used 1280×800 High, WebKit 960×600 High and touch Chromium
390×844 Low. The ordinary root, Fly silent and Flights menu exercised an
injected HTTP 503 for the real deflection table, readable error, retry,
motion, zoom, alternate mode, swallowed flight shortcuts, Escape, immediate
reopening, retargeting and manual pause. The original flight canvas survived
and regained focus. Desktop additionally held the initial JS response for
Escape and lost the Sun display via WEBGL_lose_context, then recovered the
same target at reduced motion and resized to 800×600.

See `journey4/*/journey.json` and 25 native PNGs including
`02-rejected.png`, `03-ready.png`, `context-lost.png`, `context-restored.png`,
`tour-*.png` and `05-restored.png`. `ranges.log` records nonuniform centre
luminance for all eight touch views. No captures left Boat. These checks
establish transitions and rendered content. Visual sign-off, native Apple,
hardware performance, the hosted release and the final GPU bakes remain
outside this rehearsal.

## First failures and early passes

- `types1.txt` recorded TS2307 before W8's deck existed. With W8
  `2ea3667e23347897790ae1944d070787a9a536c1` and W2
  `6a3fdc69c6d52e98ac070fab728990001a20e942`, the first W1 build and app
  types passed. `build2.log` adds batching to `7086fd592fbd8da09adb810b16ce03bd6c6b2404`
  as Boat-local `795f5a92ca5e18e7172b35375f8e1625dce5600a`.
- Adding W5 `3010cb2bf77b2471a587960a2d8060423eec3155` produced local
  `b6af73c1dc7dc77cfd2efe8d220ab5888af88fbf`. `node-types2.txt` recorded
  TS2550 in the new test. Replaced Promise.withResolvers with ES2023
  promises. `journey1` passed both desktop and WebKit flows. A nested
  package runner left Vite listening during teardown. Verified and stopped
  that listener alone, then used the installed Vite executable inside
  Playwright's process group. Subsequent runs exited normally.
- `journey2` passed a touch tour of all eight on unmodified
  `28a97a204941fafd97605b2d61b324a62636d92a`. All eight 390×844 native PNGs
  had nonuniform central 200×200 regions. `journey3` passed a real WebGL2
  context loss and retry with the in-progress W1 changes on that base.
  `node-types3.txt` preserved W10's TS2345 in the receipt callback, resolved
  in the next combined build.
- `format-final.log` flagged only the two-line W4 guard in the shared
  view. W1's own view passed via `git show 12bd1193:src/flight/view.ts |
  sfw pnpm exec prettier --check --stdin-filepath src/flight/view.ts`, as
  did all remaining owned files in `format-final2.log`. W4 corrected the
  guard in `c6c08274`.

## Final combined smoke

On exact lead revision `e16c427eb62e64e6c6598337a9a8f2eff207c67e` the only
difference from the above rehearsal in W1's files was that W4 line.
Both scoped Prettier and the production build passed (`format-final3.log`
and `build7.log`). With Playwright's preview stopped, a Boat-local probe
ran via `sfw pnpm exec node ~/m7-owner/webgpu7.cjs` on localhost only.
Both the 900×620 flight and Observatory reported software WebGPU. With
OS reduced motion, simulated hidden and visible events during a held
table response aborted that request (net::ERR_ABORTED) and reloaded a
paused Black hole. The probe selected Nebula and destroyed the real
optical GPUDevice. Try again recovered Nebula on WebGPU while flight
stayed paused. Escape returned to focused flight at 1×. See `webgpu7.log`,
`webgpu-simulated-return.png`, `webgpu-nebula.png` and `webgpu-after-retry.png`.

Earlier probe logs are preserved. The first two attempts met a connection
refusal and Vite's existing preview lock. A readiness check and serial
preview fixed setup. Freezing the page produced no visibility transition.
The first headed harness needed an explicit browser context for a second
tab. Even with that change, switching automated tabs left document.hidden
false. The successful test injected only the visibility state and events.
Actual tab suspension and native hardware device loss remain unverified.

Immediately after the probe, `boat stop bx_5zmzfgae --exact` completed
without force or error. `boat snapshot latest bx_5zmzfgae` returned completed
generation 86, `7c11cace-b4f8-4067-9348-11bcdeefa400`. `boat info` reported
the snapshot available and verified at 2026-12-16 18:56:54.042 UTC and
the VM stopped at 18:56:54.090 UTC.
