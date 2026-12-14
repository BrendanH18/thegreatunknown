# M103 · First public orbit

Review the full implementation at b0bceaeb3c795f8920b3b48f02ad73b202358c6f
and the evidence delta separately. Only the first commit is served.
Review M1, M2 and M3 one at a time. Give a clear verdict for the architecture,
playable experience and visual evidence of each under the specified targets.

## Checks

Start with the standard six commands on this evidence branch in a private
Boat fork. Rebuild at b0bceae before byte comparisons. It embeds its own SHA.
Use the checks below after the frozen install and build on that release.
Run from a clean checkout with previous output preserved elsewhere.

```sh
node tools/check-host.ts https://box-node-0347c799cd00aea3-4173.on.boat.dev/
python3 -IB tasks/ops/first-flight/verify.py
python3 -IB src/physics/oracle.py
CORRECTION_SWEEP=1 pnpm exec vitest run tools/flight/correction.test.ts
node tools/precision/probe.mjs
node tools/precision/summary.mjs
node --test tests/precision/strict.test.mjs
node src/render/probe.mjs
node tests/host-https.ts --local
pnpm exec playwright test -c tests/lunar/flight.config.ts --reporter=list
```

The HTTP probe requests the graphics control and compares all static
resources. The public flight check in the next section uses the ordinary
root page. The lead used Chromium with SwiftShader WebGPU flags as in
tools/check-host.ts at 1280 × 720, Linux WebKit with touch at 390 × 844
and Chrome at 800 × 508. The live transfer total is encoded body bytes in
the performance timeline when the HUD becomes active. It excludes later
requests, caches may differ, and the two passes use separate browsers.

## Play the hosted build

1. Check document build, active flight, isolation and site errors. Confirm
   400.0 km and 7.673 km/s. Hold Space until there is full thrust and
   fuel drops. Release and require zero throttle. Use V and M, waiting for
   cockpit and Add burn. The first pass captures the opened editor while
   its worker is computing. The portrait pass uses keyboard input too.
2. Reload, open M and wait for Forecast ready. Keep the sixty-second lead,
   enter 10 m/s prograde, add the burn and wait for the new forecast with
   Execute next burn enabled. Take the planned screenshot here. No burn is
   authorised just by adding the node. Inspect the route and leg labels.
3. For the actual transfer use the README and the lunar tests, which
   execute all three burns and a further orbit. Review response windows,
   camera limitations and permitted extrapolation from scheduled frames.
4. Inspect the release data and licence links. Check primary changes, the
   1,000× energy and period tests, and actual fixed tick interpolation.
   The near-ground route is a controlled camera excursion, not a landing.

The selected originals in docs/evidence/orbit/live/ are from the hosted
flight. The files in controls/ are from the detached release. Full captures
are on the Pi under artifacts/ops/first-flight/ and artifacts/ops/orbit-evidence/.
The earlier reviewer passed the branch, including the older HUD and chart
fixture in this exact context. The manual profile test interrupted on the
review machine with both this build and the earlier I108 control. Repeated
isolated profiles there also failed. The lead ran the same release on a
different fork with 8/8 passing. Neither pass measures native hardware.

The release uses C109 audio from the foundation and no live star job
producer. Galaxy and persistence are pending. The only runtime in this
milestone review is I111. No other private candidate receives approval
through this request.
