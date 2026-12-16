# Earth Return release walkthrough

From the root of an integrated release checkout on Boat, build once. Use a
fresh output directory per attempt. The dedicated tests launch Vite preview
on loopback, read the build SHA from the game and run one browser at a time.

```sh
sfw pnpm install --frozen-lockfile
pnpm run build
sfw pnpm exec playwright test tests/e2e/m4-flight.spec.ts --workers=1 --output=artifacts/m4-menu
sfw pnpm exec playwright test -c tests/m4-flight/playwright.config.ts --output=artifacts/m4-journey
```

The ordinary suite checks the compact touch menu, Back and Escape to resume
without paying the cost of a full return. For a single dedicated flight add
`--project desktop` or `--project phone` to the last command. The latter uses
emulated touch. Each sortie has a fifteen-minute total limit and no retries.

## Walkthrough

1. Open the game at `/`. Choose Flights → Earth Return → Prepare return.
   When Transfer appears, Cancel. Check the same flight is paused with
   unchanged fuel. Reopen Flights → Earth Return and prepare again.
2. Transfer. Leave Fast assist on. Choose Begin return, Brake and Approach
   at the prompts. Descend, then Lower. Land at the final hold.
3. Wait for stable support and Depart. At separation choose Ascend, then
   Hover to complete the powered climb. Close, Restart and reopen Earth
   Return from Flights to show the new orbit is playable.

The full run saves native viewport PNGs at decisions, detached display
reports with the command ticks and a frames.json per journey. Callback
intervals include capture and browser scheduling. Reports give the renderer,
internal dimensions, published frame count and maximum wait and step times.
These measurements do not establish hardware performance.

## Release checks on Boat

Chromium, loopback only, no startup flags, scene fixtures or asset overrides.
The integrated SHA comes from the built game. The listed W10 overlays change
only the tests. Each invocation used a separate output directory.

- Desktop 1280×720 passed on `1435231072152ce671dc246b8b4f6b63a5bb8eec`
  with tests `15930e4c4f8314bb3daa8a5c9f7d303594a09566`. The full flight
  took 5.9 minutes. GL published 574 frames at 446×250. The callback
  median was 408 ms and p95 was 740 ms. Stable support lasted 120 ticks.
  Depart cleared the surface by 5.001 m, Ascend reached 9.835 m one second
  later and Hover finished at 20.023 m and 0.04 m/s. The same generation
  continued through all three choices. Fuel fell from 4,784.50 kg on the
  ground to 4,057.89 kg after hovering. Close and Restart worked.
- The first attempt at typechecking the reader on `7005e5be` rejected a
  Window assertion. The typed reader above fixed that and a formatting
  miss. The first phone run on `14352310` saw the same 18,000 kg before
  and after cancellation but compared rendered “FUEL” with DOM “Fuel”.
  The updated runner compares the mass itself.
- Phone 390×844 passed on `2581b464089064dfc0907e6a84c705d9335f7f6b`
  with tests `cfa946ede08b7cdc9c7ffe5ec276f6590942b82b` in 5.3 minutes.
  GL published 574 frames at 227×492 with a 393 ms callback median and
  670 ms p95. The touch route also reached 120 consecutive ticks of support,
  5.001 m separation, 9.835 m after Ascend and a 20.023 m powered hover
  with 4,053.21 kg remaining. Cancel and Restart both worked.

Both successful runs passed the frozen install, focused checks below and
`pnpm run build` including typecheck. No page errors. The earlier desktop
run predates the phone mass selector fix. Both captures predate adaptive
return resolution. The lead owns the full gates, including the updated
core menu smoke, and sunset and camera checks on the assembled release.

Inspected the 18 native frames. The controls and instruments are legible
in both layouts, including the three-way descent choice. The reduced GL
scene has soft terrain and jagged ship edges. The hover prompt says 20 m
above the surface while the final gauge says 28.0 m AGL. Those readings
use different references. The 20 m target is pad clearance, and the gauge
shows ship-centre clearance. Naming the pads in the prompt would help.

```sh
sfw pnpm exec prettier --check tests/m4-flight tests/e2e/m4-flight.spec.ts
sfw pnpm exec eslint --max-warnings 0 tests/m4-flight tests/e2e/m4-flight.spec.ts
```

Selected originals, reports, callback samples and logs are under
`artifacts/w10/m4-release/` in the lead checkout. The full attempts and
commands remain on Boat `bx_b9demucm` under
`/home/user/tgu/artifacts/w10/m4-release/proof/`. Verify from that
directory with `sha256sum -c ../proof.sha256`.

## R1 · Public credits and contact sources

Checked detached `c7b1a49a7fc3c72d3ccc8ea8a015c3df29e832f7` on
`19f6b24f7d34764bbf937c6e922ea76c951e87f2`. Both existing Rapier links
serve [the original Apache text followed by the supplement](../../../public/licenses/rapier.txt).
The direct arena and graph URLs supply editable files at the publication
commit. Both matched the SHA-256 values in the notice. The source archive
also includes their context and the TypeScript bindings. These are external
downloads, with no fetch during play. No physics, package or host changes.

The [offline check](../../../tools/notices/verify.ts) uses the npm audit
at `dcffeb4c` and its [archive hashes](../../../tools/notices/archives.sha256).
It checks the lock, package and wrapper maps, the full audited JS and Rust
notice bodies, the 11 crate versions found in retained paths, and the published
WASM bytes in the hash-named contact program. The release inventory and all
public assets matched, including the Three.js license, HYG subset and both
compressed and unpacked C905 mask hashes. The [credits](../../../CREDITS.md)
cite C905's original JPEG. We compared the mask to the existing generation
record, without regenerating it.

On Boat, all commands below passed. Host tests passed 18/18. HTTP and
notice checks passed 9/9 including Chromium, Chrome and WebKit.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check tools/notices tests/e2e/{notices,http}.spec.ts
sfw pnpm exec eslint --max-warnings 0 tools/notices tests/e2e/{notices,http}.spec.ts
pnpm run build
node tools/notices/verify.ts
sfw pnpm exec vitest run tests/host.test.ts
unshare -Urn bash -ec 'ip link set lo up; exec "$@"' loop xvfb-run -a sfw pnpm exec playwright test tests/e2e/{notices,http}.spec.ts --workers=1
```

On the release handler in an isolated loopback namespace, Chromium opened
Rapier from Pause in a new tab and the flight stayed paused. All four
credit responses decoded to the public files with UTF-8 and no-store.
Rapier was 41,484 bytes decoded. See `first.log`, `paused.mjs`, `paused.log`
and `headers.log` on bx_b9demucm in
`/home/user/tgu/artifacts/w10/m4-credits/proof/`. Direct GitHub and GitLab
source reads via `sfw curl` are outside Socket Firewall package coverage.

**Evidence limits.** The published package has a known repository revision.
We lack the publisher's resolved Cargo workspace and full link map. Retained
paths give a lower bound. The private C2010/C2510 builds have different
bytes and cannot supply that graph. Exact arena and petgraph imports remain
unknown. The arena notice preserves the generational-arena MPL terms without
resolving the upstream adaptation history. The Quílez reference in Parry's
capsule routine lacks verified terms and copying extent. GLU, Bullet contact
and Barry/Eberly credits are precautionary where donor or compiled extent
is unclear. The checks establish delivery of identified notices and sources,
not a complete rights determination. Full integrated gates remain with the lead.
