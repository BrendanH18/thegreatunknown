# W1 · M5 atlas route

Source `e983c4b44bbbbc19913f820ae1c9ab3b7e26f77c`, tests `ab9af8d48846d78328043fef689fe09ba067fac8`.
Use with W6 generation and W4 ephemeris in integrated `52746d9d406bd6bcc3d5f70305e4d00ebedf0355`.
The M4 generator alone has no pairs. The initial insertion check without W4 rejected the child.

Sandbox seed 0 → Galaxy atlas → Browse stars → Binary stars gives eight primaries.
First is `gen/1/0,10,0/1`, with `/binary/b` in a 17-body system. Insertion chose
`/disk/p0`. The survey checks six loaded cells then at most six more on demand,
up to eight eligible disks per cell. A sparse sample can have fewer than eight.
Details wait for a pending quote. Closing cancels publication while an in-flight
cell drains. Submission and departure recheck the held epoch and fare. The
journey still owns resolution, payment and arrival.

## Boat checks

- Clean detached integrated build above passed `sfw pnpm install --frozen-lockfile`,
  `pnpm run typecheck`, `node artifacts/m5/first.mjs` and `sfw pnpm exec vite build`.
  Chromium at 1280×800 and 390×844 opened the same pair, scrubbed the orbit,
  reviewed ≈166.67 kg from 18,000 kg, cancelled and returned to flight.
  This walkthrough stopped before purchase. W7 covers paid adoption.
- Integrated build plus W1 tests, local `7e1dae429a6b1eb18de1da9e010f61ebe4a16e14`,
  passed frozen install, typecheck and `sfw pnpm exec vitest run tests/m5-route src/ui/atlas tests/m5-pairs --maxWorkers=1`
  (17/17). `sfw pnpm exec prettier --check` and `sfw pnpm exec eslint` with
  `--max-warnings 0` passed on all five changed TypeScript files.
- Originals stay on `bx_5zmzfgae` in `~/captures/m5-route/`. See `ab9af8d4/checks.log`
  and `52746d9d/journey/` for the script, invocation, logs and four PNGs.
  Earlier `game/` and `player/` observers timed out on a static confirm label.
  The live dialog takes the destination name. The corrected observer used
  `Jump to TGU…` and passed. No Pi transfer or separate visual sign-off.
