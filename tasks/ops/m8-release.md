# M8 · Release verification in the real game

## Scope

The lead integrates the ten M8 workstreams. Compare with the approved
M7 parent. Apply [the game plan](../../PLAN.md) and
[the art direction](../../docs/ART_DIRECTION.md). Preserve every
ordinary flight mode and the isolated Earth Return demonstration.
Keep diagnostics opt-in. The release must start without an account or any
GPU service. No package changes, new telemetry destinations or uploads.

Use the assigned Boat sandboxes with finite leases. Run the package
commands through Socket Firewall. A failure of the firewall stops the
installation. Keep all browser, build, asset verification and test work
on Boat. Reviewers do not operate paid hardware. The lead alone follows
[the GPU procedure](../../ops/RUNPOD.md) after its separate rehearsal
and approval.

1. Inspect the delta for physics, cancellation and cleanup, visibility,
   input and accessibility. Exercise play from the production root.
   Check timing, transfer accounting and reports against the production
   scene and the supported counters. Include the registered Earth Return
   regression separately from the scripted lunar terrain camera.
2. Use a clean detached checkout and frozen install at the exact
   candidate. Run formatting, lint, unit, build, type checking and the
   complete browser suite. Check notices and all three optional baked
   files, the drawing probe, HTTPS, headers and release inventory.
   Compare every hosted file to an independent clean build.
3. Check fresh delivery, real thrust, worker and document traffic in
   Chromium, Chrome, WebKit, Edge and Firefox and the compact recovery.
   Verify local opt-in export and re-import, a real manual touch flight
   and the new compact control bounds. Include screenshots at original
   resolution. Run the hosted Observatory journey on both paths, require
   a clean return to the unchanged flight and preserve the receipts.
4. Require 15,000,000 bytes or less through the first playable frame,
   including every transfer initiated by then. Record the six-second
   target and the distinction between software and physical devices.
   Use [the measurement procedure](../w10/MEASUREMENTS.md) for all
   remaining budgets. Keep raw failures and interrupted attempts.
   Never infer a native result from an emulated or Linux run.
5. Review the exact candidate for integration into main. Require
   independent architecture, visual and gameplay assessment. Keep
   missing device evidence distinct from the code verdict. Final
   acceptance needs passing native evidence or explicit owner disposition
   for unsupported and refresh-limited measurements.

## Commands on Boat

Use a fresh output directory for every run. Run one server at a time.
The browser installation steps for an unprepared runner live in
the checked-in workflow. The system packages and browser downloads
are outside the firewall's public npm registry coverage.

```sh
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run typecheck
sfw pnpm exec tsc -b
sfw pnpm exec tsc -p tsconfig.node.json
xvfb-run -a pnpm run test:e2e
node tools/notices/verify.ts
for name in craft earth lens; do
  asset="$name"
  if [ "$name" = earth ]; then asset=earth-detail; fi
  python3 -IB "tools/bake/$name/verify.py" "dist/$asset.bin"
done
xvfb-run -a node src/render/probe.mjs
xvfb-run -a node tests/host-https.ts --local
xvfb-run -a node tools/check-host.ts "$PREVIEW"
OUT="$OUT_ROOT/delivery" xvfb-run -a node tools/perf/release/browser.ts
xvfb-run -a sfw pnpm exec playwright test -c tests/device.config.ts --workers=1
OUT="$OUT_ROOT/device" xvfb-run -a sfw pnpm exec playwright test -c tests/m8-device/playwright.config.ts --project=phone
xvfb-run -a node tests/m8-reports/owner.ts "$OUT_ROOT/touch" --touch
OUT="$OUT_ROOT/tour" M7_PREVIEW="$PREVIEW" xvfb-run -a sfw pnpm exec playwright test -c tests/m7-flight/playwright.config.ts
node tools/perf/release/evidence.ts --coverage
```

To repeat the two phone lab exercises on a second software renderer,
prefix each with `LIBGL_ALWAYS_SOFTWARE=1`, using a fresh output directory.
This requests Chrome on X11 and requires llvmpipe. Preserve interruptions
and record each renderer independently. Neither can certify owner hardware.

The last command lists missing observations. To evaluate device
measurements, the lead runs `node tools/perf/release/evidence.ts`
with the original JSON file paths as arguments on Boat. Verify their
origin and conditions separately. Use only owner-supplied reports
from that build. Unavailable, incomplete and duplicated results
cannot establish performance. Do not install anything on a Mac.
