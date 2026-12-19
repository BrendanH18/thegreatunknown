# Photograph

Flights → Photograph now fits the live flight canvas between the controls
without changing its backing size. Drag or use arrows to orbit the ship or
look around the selected cockpit. Shift gives finer arrow movement. Pinch,
scroll, use + or −, or set a 12–120° vertical field of view. Exposure covers
−2 to +2 EV. The eye hides the ship or cockpit. H expands the view, 0 resets
it, and Escape restores the pilot's original pause state. Capture opens the
actual PNG. Retake keeps the composition. Only Download PNG saves a file.

The rig copies the current pose on each draw and keeps the ship's projected
centre fixed during zoom. The preview and shutter use that same path. A
changed pose must reach the paused backdrop before encoding. A verified
Earth optical fade can wake it for up to 1.2 s. Missing tables never hold
the shutter. The late stellar supplement stays queued until Photograph closes.

## Checks

Boat `bx_n2xznqee` started at `5b9eecbe` with the lead's camera, sky, meter
and renderer updates applied. Production build, TypeScript, touched-file
ESLint and Prettier passed. Vite reports the usual large chunks. The focused
14-file Vitest run passed 89 tests. Chromium, Chrome and WebKit passed 33
Playwright cases across Photograph, shutter and paused-backdrop tests.
Both original-size pilot tests verified the inspected PNG against the
downloaded bytes. The late-stars test delays the actual catalogue response,
checks that its stars remain absent through capture and sees them on return.

## Evidence and limits

The ignored `artifacts/orbital-light/photo/` directory holds the original
panel in `before/`, production journeys in `final-gl/`, `final-dpr2/`,
`final-gpu/` and `final-webkit/`, and the comparison records in
`final-*-parity.jsonl`. All nine settled full-screen previews matched every
PNG pixel outside the 44 CSS px restore button. Each shutter added one draw.
The idle samples skipped 47–48 frames with no draws. The 2× phone saved
780 × 1688 pixels. Reset and reopening restored the view. One desktop WebGL2
run differed from its initial frame by up to two channel levels in 39 pixels.
Its preview and corresponding download still matched.

`chrome-tab/` records real tab hiding during review and encoding, one GL
context, forced loss and restart. `final-retry/` covers close, stale callbacks,
resize and an encoder failure. `fallback/` blocks the optional Earth tables.
`cutouts/` shows the original landscape overlap, fixed in `fit-chromium/`
and `fit-webkit/` with simulated safe areas. Earlier probe logs include
a stale build, a WebGPU launch timeout and Playwright's forced visibility.
The successful tab check used headed Chrome separately. These are software
renderers and emulated phone layouts. Startup captures are independent live
flights. The existing PNG size and validation limits remain in effect.
