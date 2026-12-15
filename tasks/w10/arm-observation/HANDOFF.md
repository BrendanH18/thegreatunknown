# C2210 · Observing the pilot's burn

Base `e73ebfad12b9f857693ad254bc3a76a05442ec07`. Test only. No runtime,
clock, project, timeout or retry changes.

## Diagnosis

The unmodified journey passed all three projects on the first run.
Under contention Chrome twice missed the four-second notice **before**
the planned post-W driver delay could run. In the first failure, seven
screencast images show the armed message from +614 to +4151 ms relative
to the start of the Execute command. The original text assertion started
at +4147 ms. Guidance persisted after the text reverted to Scan Earth
in a hidden mission. Delaying only the driver after Execute by 5500 ms
reproduced the miss six times. This explains a failure mode consistent
with the two older logs. Those logs alone cannot establish what painted.

## Assertions and limits

The page records trusted Execute and W events, animation-frame times,
in-viewport text geometry, exact flight-log wording, live countdown,
phase, Abort availability and remaining velocity change. A mission
mutation invalidates the preceding sighting. Require consecutive visible
frames, advancing guidance before W, then dismissal and the exact pilot
abort with all 24.000 m/s left. Check the visible dial at full width,
restore the compact viewport and recover, edit-check and delete the node.
The original screenshots remain. A late screenshot may miss a notice.
Inspect the trace filmstrips with the frame records. Browser layout and
frame boundaries alone cannot certify physical display or human perception.

**Fuel qualification.** The HUD reads 18,000 kg before planning and on
the first guided frame where the gauge is present. On main at 350 px
only Controls exposes fuel, so check that before planning and use a
separate full-panel WebKit trial. The silent build has a compact gauge.
Holding total fuel constant until W conflicts with stock steering.
Chrome showed 17,998 kg, 61.7 s to ignition, 0% throttle and 24.00 m/s
remaining before input. Steering uses the shared tank. The unchanged
main-burn residual and positive countdown distinguish this from ignition.
There is no sub-kilogram measurement or hidden flight-state hook here.

## Detached reproduction

```sh
git rev-parse HEAD
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
sfw pnpm exec playwright test tests/e2e/transfers.spec.ts --repeat-each=2 --trace on
```

In the lead checkout see `artifacts/w10/arm-observation/`. Keep the
original, natural and synthetic records separate. Compare `original.log`,
`historical.log`, `before-delay-*`, `after-delay-*`, `checks.log`,
`repeat.log` and each journey's `burn.json`. In disposable copies with
the same built files, run `python3 audit.py tests/e2e/transfers.spec.ts
delay-arm` or `delay-abort` from the evidence directory by absolute script
path, then run the generated `tests/e2e/audit.spec.ts` twice per project.
Only those controls delay the driver. Run the saved `faults.py` in a
separate disposable candidate copy and select its fault specs on WebKit.
Each must fail at the affected observation or node check. See `silent.log`
and `i143.log` for isolated overlays of just the two test files on
`bb3f9c2` and `80aa40c` respectively, with their own frozen installs.
