# W8 · Observatory deck

Private source `fa3bd828cbe570081e5d4ad0eb7a26e1e45b913e` on
`feat/w8/m7-release` from `a8f292ed23bba73a61055a9c9ce838753baadb15`.
The release card and coordination contract were read at `6840e89b`.
W1 and W10 received the first binding `2ea3667e`. The lead approved
W1's synchronous non-bubbling `observatory-draw` on its display canvas.

## Player route

From an ordinary flight, open Flights → Observatory. Black hole opens
first. The source line identifies a remote model and Sandbox seed.
The crew remains in the paused flight. The eight targets use the labels,
captions and optical modes from their instruments. W1 owns selection,
motion policy, draw scheduling and flight restoration.

Drag or use arrows to pan. Pinch, wheel or use + and − to zoom. Reset view
or 0 restores the original optics. H folds and unfolds the instruments.
Escape or Close observatory returns to flight. The phone strip swipes and
its buttons support Tab and Enter. Capture PNG requests the current frame,
snapshots the real drawing buffer before swap and offers Download PNG as
a native link. A change of view, selection, failure, dismissal or teardown
retires the capture and any pending encode. Motion can continue during
download.

## Reproduction on Boat

Only `bx_7necnryg`, working directory `/home/user/w8-m7-release`. All
originals, first failures and receipts remain under `/home/user/w8-m7-proof`.
The final local composition is `87a52c9e737572b3f1045481e5e98450717855e5`.
It combines `e16c427eb62e64e6c6598337a9a8f2eff207c67e` with the W8
source and tests above. Use a fresh output directory on each run.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm run typecheck
sfw pnpm exec prettier --check src/ui/observatory tests/m7-deck
sfw pnpm exec eslint src/ui/observatory tests/m7-deck --max-warnings 0
sfw pnpm exec vite build
sfw pnpm exec playwright test -c tests/m7-deck/playwright.config.ts --output "$HOME/w8-m7-proof/final"
```

The final install, three strict type checks, scoped lint, format and
production build passed. Vite reports large game chunks. Results are in
`final-install.log`, `final-checks.log`, `final-build.log`, `final.log` and
`final/`. The preview is loopback-only. The test runs against the production
root with no instrument mocks, using the default High preset. It interrupts
the real table request on desktop and WebKit to check retry and focus.
Chromium touch emulation uses the colour-safe palette and reduced motion.
The native PNGs and per-step JSON carry build, viewport, backend, dimensions,
visible text and hit-test findings. See `opening.png`, `alternate.png`,
`folded.png`, `capture.png` and the clean download `observation.png`.

Final run on 16 December 2026 at 18:56–18:59 UTC passed 4/4 in 3.1 minutes
on software WebGL2. The output includes 33 PNGs. Chromium ran at 1280×800,
390×844 at DPR 2 and 568×320. WebKit ran at 1280×800. Each run checked
pan by image change with motion off, zoom, alternate, reset, hide/show,
actual download dimensions, target change, link retirement and focus back
in flight. Landscape visited all eight instruments. The preview listener
was gone and the Boat working tree clean before shutdown. No WebGPU,
hardware or OS-level assistive technology claim is made here.

## Findings and rechecks

- The first SSH shell did not resolve sfw. The normal Boat execution shell
  found the existing firewall. All package commands stayed wrapped. The
  first test lint caught an unused locator, removed before publishing tests.
  The first nested package-runner preview left its child on port 4187.
  The listener was identified and stopped. Playwright now controls the
  installed Vite entry directly under the wrapped test command.
- `first/` and `first.log` retain the initial run on W1 `e79f484d`, W2
  `6a3fdc69` and W8 `226adcb7` (build label `aa4b4eaf`, with the capture
  patch and test saved as Boat commit `088ee7b9`). Desktop and WebKit
  passed. Both touch sizes lost the first click on Zoom in after a drag.
  The same failure on the eight-target `28a97a20` is in `combined/`.
  A separate node type error in W10's receipt on that combination is in
  `all-types.log` and was fixed upstream.
- `precise.log` shows pointer and touch release on the button without a
  click. Preventing native tap recognition on the drawing surface preserved
  panning and restored the following tap (`prevent.log`). W8 `79cbcd83`
  passed both touch sizes on `28a97a20` in `drag/`, including all eight
  selections in compact landscape. The next build `29973c3b` on
  `16c66753` with that W8 revision passed all four runs in `second/`.
- With the lead's single transfer slot after a quiet Pi minute, three
  first-run native captures were copied to
  `/home/pi/code/thegreatunknown/artifacts/w8/m7-release/samples/`.
  Inspection showed a split zoom row on 568×320 and a partially visible
  fourth target at 390×844. The final source keeps framing controls together,
  fits all eight landscape names and snaps portrait to three full targets.
  It also restores target focus on display recovery and labels magnification.
  The transferred shots show the earlier lens and layout. Use the Boat
  originals for the final composition.

## Limits

Software graphics and emulated phones cannot establish native Apple
performance or device touch behavior. The optical rehearsals preceded
the final GPU assets. No public host, paid work or independent sign-off
was performed by W8. W10 and the lead own broader release verification
and the M7 owner preview.
