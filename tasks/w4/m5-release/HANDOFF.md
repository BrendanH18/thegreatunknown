# M5 · Moving stellar pairs and terrain warp

Source and tests `e39420e7e2d43aafc855f99ed4bb2be37a5864da` on `19b432d1`.
Use W6 pair formation. Its generated companion is the last body and a
child of the primary. Both stellar addresses remain at the barycentre.
The primary's reflex and the relative orbit are published together.
The companion patch uses half the pericentre Hill estimate. As before,
numeric flight includes differential gravity and rails and forecasts use
guarded patched conics. Disk orbits remain prescribed.

Sandbox seed 0, `gen/1/11,0,1/1`, kept the original planet insertion through
100,000× warp. Both forecasts and live flight crossed into the companion
frame. Five phases gave maximum relative semimajor-axis error 4.45e-16
and 59.55 m barycentre rounding at the galaxy address. Local dynamics
cancel the shared ancestor. The one-second velocity check uses midpoint
gravity because the inner planets move during the interval. The original
start-only comparison failed. Midpoint error was 3.53e-20 m/s for a
companion tide of 1.01e-7 m/s².

The M4 regression reproduced on seed 1, Ganymede, epoch 21074220,
eastward equator, 477 m. At 100,000× the fixed flight accepted 173.128 s
after 1,024 probes, reported approach, dropped to 1× and continued.
Both forecasts resume from the checked prefix. Finite terrain sampling
still has the existing thin-tangency limitation.

## Reproduction on Boat

Fresh detached integration `52746d9d406bd6bcc3d5f70305e4d00ebedf0355`
already included W4 through `b0dc0262`. Apply the remaining W4 diff in
that checkout. All six scoped files matched the tested W4 blobs.

```bash
sfw pnpm install --frozen-lockfile
files=(src/physics/{ephemeris,binaryOrbit,stepper,forecastArc}.ts tests/m5-binary-flight)
git diff --binary b0dc0262 e39420e7 -- "${files[@]}" | git apply
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
pnpm run typecheck
sfw pnpm exec vitest run --no-file-parallelism tests/m5-binary-flight tests/m5-pairs src/physics/{ephemeris,stepper,terrain,forecast,prediction,orbitCost}.test.ts src/flight/{journeyOrbit,ticks}.test.ts
```

All passed, 113 tests in 11 files in 3.80 s. Logs on `bx_958myym6`
under `~/m5-w4/` include `combined.log`, `integrated-install.log`,
`red.log` (original terrain failures) and `pair.log` (first gravity check).
No visual changes. The lead owns full gates and browser verification.
