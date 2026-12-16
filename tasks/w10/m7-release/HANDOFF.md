# M7 · Observatory release journey

W10 started at `a8f292ed23bba73a61055a9c9ce838753baadb15`, using the
coordination card and M7 interface at `6840e89b`. The automated pilot and
three-engine smoke are at `05b14a1a7679a4297c98b8ed9c98b8d4c88500f4`.
All evidence stays on `bx_b9demucm` under `/home/user/w10-m7/`.

## Reproduce on Boat

Build the integrated production checkout. Use fresh output directories.
The standalone run serves only loopback port 4176. For the lead's remote
pass, set `M7_PREVIEW` to the HTTPS Boat release origin ending in
`-4173.on.boat.dev` and use a fresh OUT. The remote run starts no server.
Use `--project=desktop` or `--project=phone` to isolate a profile.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec eslint tests/m7-flight tests/e2e/m7-flight.spec.ts --max-warnings 0
sfw pnpm exec prettier --check tests/m7-flight tests/e2e/m7-flight.spec.ts
sfw pnpm exec vite build
export OUT="$(mktemp -d "$HOME/w10-observatory.XXXXXX")"
sfw pnpm exec playwright test -c tests/m7-flight/playwright.config.ts
sfw pnpm exec playwright test tests/e2e/m7-flight.spec.ts --workers=1 --output="$OUT/core"
```

Each profile opens the real production root. The pilot takes a flight
photograph, opens Flights → Observatory, holds the first deflection
request until the player exits, and requires a browser abort. No response
is substituted. It checks sound stays off through those actions, enables
and mutes it explicitly, pauses and exports the Sol flight. A second
opening visits all eight targets, checks model, seed and Sol labels,
verifies the pulsar refusal, pans, zooms, resets, folds the controls,
downloads the clean black hole PNG and switches all six optical modes.
After closing, the original pause must hold, a second exported flight
record must match exactly and the player must be able to resume and
switch to cockpit.

Inspect `journey/*/receipt.json`, the two `sol-*.json` exports and original
PNGs together. The clock logs selection to ready separately from capture.
The network ledger counts completed response bodies as Playwright reports
them, excluding headers and the aborted transfer. These are full journey
totals. A contrast check and a changed centre hash catch blank or unchanged
pictures. Review the originals for composition and colour. Sound consent
checks the gate state. Audibility and native hardware still need separate
evidence. Both profiles use Chromium on Linux SwiftShader. The phone uses
touch emulation and the in-game Reduce motion switch.

## First results and failures

- `smoke1` used the first combined black hole build `7086fd59` and
  `2e88a04d`. Chromium, Chrome and WebKit passed in 49.6 seconds serial.
- `partial1` used the same build with `147ef7e5`. Both pilots reached Dark
  sky and failed on the expected unavailable Nebula. The nested package
  launcher left a detached loopback preview after both failures. Stopped
  that process group and changed the child command to the installed Vite
  entry point. Later runs closed normally. A node type check started too
  early to see the new files. Integration caught the receipt callback's
  numeric return. Fixed it at `6a07dec7` and repeated the checks. The first
  formatting failures are in `checks1` and `checks2`. The noninteractive
  SSH shell lacked sfw on PATH. Ran formatting through `boat exec` with
  the installed firewall and checked the resulting source.
- `full1` on `28a97a20` completed both tours and matched both pairs of
  saves. The strict error check failed on missing craft.bin and lens.bin
  (HTTP 404). No errors were silenced. The run began on `5c4f5c48` with
  the type-only callback fix applied before the second worker.
- For the local CPU rehearsals, compiled the three `tools/bake` sources
  at `28a97a20` with `g++ -O3 -std=c++17 -x c++ -DCPU_ONLY`, ran each
  `verify.py` via `python3 -IB` and staged only the resulting craft.bin,
  earth-detail.bin and lens.bin in dist after each clean Vite build.
  Hashes and sizes are in `cpu.log`. These runs do not verify GPU output
  or the release manifest.
- `cpu1` on `28a97a20` with `9aa2e69b` passed WebGPU desktop in 69.77 s.
  WebGL2 phone reached the Doppler label but timed out on the first
  screenshot after 20 s. W2 reported a costly shader loop and changed it
  in `5a2f80df`. Retained the timeout. `guards` verifies rejection of a
  missing or stale OUT and a non-release origin.
- `cpu2` and `cpu3` on `16c6675384fd8ccccdeba59b46a4a4d3b148a44c` with
  `0f7f1fbe` passed phone in 42.607 s and desktop in 69.438 s. Phone took
  5.444 s from the ready receipt to recording the first hole screenshot.
  The three type checks, scoped ESLint and Prettier passed in `checks4`.

## Latest integrated check

The game build is `e16c427eb62e64e6c6598337a9a8f2eff207c67e`. Its only
working tree change was the one-line W10 check for enhanced Hα and Hβ
after the nebula caption changed. The five test files matched
`05b14a1a`. The lead's supervised GPU output was pending. The CPU
rehearsal used the following commands from a fresh build. The first
loop documents how the files in `~/w10-m7/cpu` were produced at
`28a97a20` before reuse.

```sh
for dir in craft earth lens; do
  case "$dir" in
    craft) file=craft.bin ;;
    earth) file=earth-detail.bin ;;
    lens) file=lens.bin ;;
  esac
  g++ -O3 -std=c++17 -x c++ -DCPU_ONLY "tools/bake/$dir/bake.cu" -o /tmp/rehearse
  /tmp/rehearse "$HOME/w10-m7/cpu/$file"
  python3 -IB "tools/bake/$dir/verify.py" "$HOME/w10-m7/cpu/$file"
done
cp ~/w10-m7/cpu/{earth-detail,lens,craft}.bin dist/
sha256sum dist/{earth-detail,lens,craft}.bin
```

The frozen install, all three strict type checks, scoped ESLint, Prettier
and production build passed. Vite warned about chunks over 500 kB.
See `final-install.log`, `final-checks/run.log`, `final-build.log` and
`final-cpu.sha256`. The test command used `OUT=$HOME/w10-m7/final-cpu`.

| Chromium profile | Elapsed through cockpit | Response body bytes | PNGs |
| --- | --- | --- | --- |
| WebGPU 1280 × 800 High | 65.642 s | 8,582,005 | 21 |
| WebGL2 touch 390 × 844 Low | 42.489 s | 5,888,170 | 21 |

Both journeys passed. Each recorded zero optical requests before entry,
one deliberately aborted table request, successful 2,113,536-byte table
and 1,048,576-byte spectrum transfers on retry, and zero page, console or
HTTP errors. The same 18,000 kg, simulation time, ship, journal and
events survived in each pair of save exports. The 50 files under
`final-cpu` passed verification against `final-originals.sha256`.

The ordinary production smoke passed serially in Chromium (19.4 s),
Chrome (21.4 s) and WebKit (8.1 s). See `final-smoke/run.log` and
`final-smoke/results`. Total elapsed time was 53.4 s.

The hosted build, supervised GPU files, native Apple hardware, visual
sign-off and audible output are outside this run. All original evidence
and first failures remain on the assigned Boat disk. No transfer.
