# W6 · M4 Earth landing and departure

Source `2bf701ffddf2a5b6e76245fa5254d5b8c8318539` on `82554ad19375bf977a9ef3e90d730f6e84acf800`.

- Earth waits for two seconds of slow, unpowered support. Mean upward impulse must match weight within 10%, with three or more loaded pads at least half the time and at the offer. Unstable landings time out after ten seconds. The signed gap, actual fuel, contact impulses and lunar rules are preserved.
- The clock holds at the offer until explicit Depart. A first reaction is accepted only on the opening solve with seven subsequent unloaded solves, positive clearance and rise. Later contact, lost authority, unsafe speed, hull strikes and missing debits still block departure.
- Use `reserve(session)` with `createRelease(prepareAir)`. Transfer the exact away picture once. The optional airborne hold goes through the existing commitment check.

## Verification

Boat `bx_mxp8n42m` retained `/home/user/tgu/artifacts/w6/m4-release/{install,initial,early-types,0fd95710,2bf701ff,scoped}.log`. The frozen install reused all 141 packages. No new sources. The first command timed out during typecheck. The completed checks on the detached source used the following commands.

```sh
sfw pnpm install --frozen-lockfile
files=$(git diff --name-only 82554ad1 HEAD -- '*.ts')
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint $files
sfw pnpm exec vitest run tests/m4-landing src/ship/departure.test.ts src/ship/descent.test.ts
sfw pnpm exec tsc -p artifacts/m4-with-vite.json
pnpm run typecheck
```

Formatting, lint, focused strict types and 22 tests passed. The focused config extends tsconfig.node.json with the four test files and both node and vite/client types. The first attempt omitted Vite worker declarations. Full typecheck exits 2 in the foundation's flight-profile.manual.ts and orbit-review/fixture.ts. The lead owns those fixes, integrated browser checks and full release gates.

Both live standard Rapier runs used the shipped terrain and passed through the first airborne burn. Quiet +1 settled in 120 ticks and lifted 5.003582 m on 46.61349 kg. Six throttle and pitch ticks then quiet to +60 settled in 333 ticks and lifted 5.003485 m on 46.56447 kg. Both retained the first reaction (8.78 and 7.40 N·s) and all 88 paid ticks. The two Node runs took 5.80 and 5.89 seconds. These timings include orbit and planning. They do not measure browser frame rate or cover every entry.
