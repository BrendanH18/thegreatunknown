# W6 · M4 Earth landing and departure

## Release repair · diagonal support

Source `940479f62ff9c0d0b122ac1ca52d2bb0bccee496` on `19f6b24f7d34764bbf937c6e922ea76c951e87f2`.

The old three-force rule timed out on stable diagonal stands. The existing contact pass now publishes separate masks for positive force events and pad proximity to the mesh. Opposite loaded corners qualify only when both and at least one other pad are within 1 mm. This applies at the offer and throughout the rolling support test. The two-second weight, motion, drift and hull checks, solver, signed distances and charges are unchanged.

All seven live runs held, accepted explicit Depart, paid 88 launch ticks and passed the 5 m handoff and first airborne burn. Coasts at 840 and 1080 loaded mask 9. Coasts at 1098 and 1800 loaded mask 6. These four had all pads nearby and held after 120 idle ticks. The tick 700 run with +1 roll on ticks 20–24 and eight-tick guide slices also held after 120. Quiet +1 and spent +60 held after 120 and 121 respectively. One pad, adjacent pairs, isolated diagonals, excess drift and unsafe motion still refused.

Boat `bx_mxp8n42m` kept `/home/user/tgu/artifacts/w6/m4-stand/{install,940479f6}.log`. The four focused files passed 29 tests in 68.98 s. Formatting, ESLint and strict types passed. The scoped config extends tsconfig.node.json with node and vite/client types, the test files and contact.ts. No browser or full-suite rerun. Tick 1813 was reported separately and was outside these focused reproductions.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec vitest run tests/m4-landing src/ship/departure.test.ts src/ship/descent.test.ts --reporter=verbose
files=$(git diff --name-only 19f6b24f HEAD -- '*.ts')
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint $files
sfw pnpm exec tsc -p artifacts/m4-stand-types.json
```

## Original release work

Source `2bf701ffddf2a5b6e76245fa5254d5b8c8318539` on `82554ad19375bf977a9ef3e90d730f6e84acf800`.

- Earth waits for two seconds of slow, unpowered support. Mean upward impulse must match weight within 10%, with three or more loaded pads at least half the time and at the offer. Unstable landings time out after ten seconds. The signed gap, actual fuel, contact impulses and lunar rules are preserved.
- The clock holds at the offer until explicit Depart. A first reaction is accepted only on the opening solve with seven subsequent unloaded solves, positive clearance and rise. Later contact, lost authority, unsafe speed, hull strikes and missing debits still block departure.
- Use `reserve(session)` with `createRelease(prepareAir)`. Transfer the exact away picture once. The optional airborne hold goes through the existing commitment check.

### Original verification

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
