# W2 · M1 viewport

## Composition

Keep the M0 loss, recovery and resize handlers. Omitting the factory still
gives the static empty scene. For flight, create one renderer per system
and call draw after sizing and each presentation sample.

```ts
const factory = createWorldFactory(jobs, random.fork('worlds/' + system.star.id))
const renderer = await createRenderer(canvas, factory)
renderer.resize(cssWidth, cssHeight, devicePixelRatio * session.settings.scale)
// Inside render, using the same presentation tree and interpolated epoch
renderer.draw(session, pose, realSeconds)
```

The root handles renderer.lost and disposes the renderer on teardown.
Read backend and stats() on demand. CameraPose uses a presentation Frame,
metres, local-to-inertial attitude and vertical FOV in degrees. Keep the
luminous primary first and sources in stable order. World roots are
lazy and reused. W2 controls their translation, spin and LOD visibility.
W5 receives borrowed scratch vectors in body coordinates. Use metre-scale
child geometry at double-precision tile origins for near detail. A single
planet-sized float vertex buffer cannot resolve centimetres.

## Reproduction in the Boat base fork

From ~/tgu at the candidate SHA, run

```sh
sfw pnpm install --frozen-lockfile
pnpm run format:check && pnpm run lint && pnpm run test
pnpm run build && pnpm run test:e2e
node src/render/probe.mjs
node src/render/precision/probe.mjs
```

The last command builds an isolated Vite production entry under artifacts,
serves it on loopback port 4174 and closes it. Only this page has the
synthetic tilted globe, tangent markers, metre grid and Next button.
Chromium uses the M0 software Vulkan flags. Never ship the probe.

## Evidence and limits

Pi artifacts/w2/viewport/ holds checks.log, the M0 captures and 55 PNGs
per browser. Inspect frames 1 (10 m), 6–7 (1 km rebase), 13 (orbit),
17–25 (disc transition), 28 (1 AU), 55 (return). Compare the outbound
and return PNG hashes within each engine. The 1 m target at 4 m depth
has a contrasting face drawn last 1 mm behind it. The probe measures
its orange bounds and green landmark centres against perspective math.
Across initial 960×540 runs the plate was 117 px wide (116.91 predicted).
Maximum errors were 0.493 px for the plate, 0.364 px for markers and
0.502 px for the distant globe, rounded up.

Linux software graphics only. The log includes individual CPU submission
times, medians and warnings including Chrome adapter fallback and screenshot
readback stalls. No native Apple, hardware timing or final W5 asset claim.
The TSL disc approximates phase and depth at 3–10 px projected radius.
Below 2.2 px an intentional visibility aid tends to a 1.1 px radius plus
edge filtering. Recheck atmospheres and rings at integration. The debris
argument is reserved for M2. Vehicle, terrain and opening composition remain
separate work.
