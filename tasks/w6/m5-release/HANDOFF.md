# W6 · Generated wide binaries

Source and tests at `f5b5cc3ae8bfcd8f0a89e91026408c79b32c5bbf`, based on
`19b432d13feab8503de1e04779be5822cc4d9432`. Use Sandbox seed 0 and jump
to `gen/1/11,0,1/1`. The companion `/binary/b` is targetable and belongs
to the same system. Adjacent `gen/1/11,0,1/0` stays single. The older
`/binary` observation is hypothetical for both.

A separate seeded 20% draw selects generated, non-home FGKM disks with
planets. Keep the primary address and original worlds. Pericentre exceeds
64 AU and spans at least 20 disk radii, including satellite and belt reach.
The coplanar stability fit, Hill, Roche and lobe screens are conservative
proxies. Lighting and climate still approximate the primary alone.

## Boat checks

On `bx_mxp8n42m`, evidence remains in
`/home/user/tgu/artifacts/w6/m5-release/`. See `install.log` (frozen
install on the unchanged foundation), `f5b5cc3a.log` and `repo/artifacts/`
for the scripts and scoped TypeScript config. All passed.

- `sfw pnpm install --frozen-lockfile`, `sfw pnpm exec prettier --check`
  and `sfw pnpm exec eslint` on changed TypeScript, plus
  `sfw pnpm exec tsc -p artifacts/scope.json`.
- `sfw pnpm exec vitest run tests/m5-pairs tools/universe/neighbourhood.test.ts src/flight/journeyOrbit.test.ts`
  passed 14 tests including 4,049 catalogue entries, old saves and disposal.
- `node artifacts/bytes.mjs` matched both visit orders in Chromium,
  Firefox and WebKit for the two complete systems (19,325 bytes).
- `node artifacts/jump.mjs` loaded W4 physics from
  `0df019ffaee930b3c23b2fe95922b4f20fd7c49a` via a byte-checked Vite
  overlay. The isolated foundation still requires W4 for binary flight.
  Sol to `disk/p0` charged 500/3 kg with a 20 s cooldown. Insertion matched
  the old disk. A fresh voyage validated history and restored the ship
  with B targeted. This exercised flight APIs. The lead covers integrated
  UI, persistent browser storage and full release gates.
