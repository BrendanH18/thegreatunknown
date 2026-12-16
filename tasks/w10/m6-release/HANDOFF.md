# M6 · Campaign flight checks

The private W10 branch starts at `4cc0372a387503c111174bea3b03befe1a33c7eb`.
The changes cover the release pilot, its Playwright configuration, the core
smoke and this handoff. The assigned Boat is `bx_b9demucm`.

The two-profile build is `b43ce369cbed279f7d844d896a390e9c0ed08b08`,
with the four test files matching `3a1fd00dccd78fba4027845f4de31685fdb3c05a`
byte for byte. Each receipt records the game build and origin.
The revised integration `04a73ba5599ec3b09f22bfd434ae99640a7508e5`
contains W10 `4e2e1f2cba35e9000cfac50f18187624c823de48` in a clean detached
checkout. This pilot captures the atlas before confirmation, verifies the
two restored HUD aliases and checks the rocky planet's numeric facts.

## Run the integrated game

Use a clean release checkout and a fresh directory in the Boat home directory.
The standalone journey uses the production root on loopback port 4175.
Every pilot starts in a new context. The same tab and origin survive through
the reload and all three modes. No fixture, storage injection or clock control
is involved. The pilot reads the game's own download after each explicit save.

```sh
sfw pnpm install --frozen-lockfile
pnpm run build
sfw pnpm exec prettier --check tests/m6-flight tests/e2e/m6-flight.spec.ts
sfw pnpm exec eslint tests/m6-flight tests/e2e/m6-flight.spec.ts --max-warnings 0
sfw pnpm exec tsc -p tsconfig.node.json
export OUT="$(mktemp -d "$HOME/w10-m6.XXXXXX")"
sfw pnpm exec unshare -Urn sh -ec 'ip link set lo up; exec xvfb-run -a playwright test tests/e2e/m6-flight.spec.ts --workers=1 --output="$OUT/core"'
sfw pnpm exec unshare -Urn sh -ec 'ip link set lo up; exec xvfb-run -a playwright test -c tests/m6-flight/playwright.config.ts'
```

For a single profile, append `--project=desktop` or `--project=phone` to
the Playwright arguments inside the quotes. The initial pilot used desktop.
The revised integration used phone.

For the lead's hosted pass set `M6_PREVIEW` to the Boat HTTPS release origin
and use a fresh `OUT`. Run the journey with network access and no local server.

```sh
export OUT="$(mktemp -d "$HOME/w10-m6.XXXXXX")"
M6_PREVIEW="${url:?Set the release origin}" sfw pnpm exec xvfb-run -a playwright test -c tests/m6-flight/playwright.config.ts
```

## Player route

1. Select Earth. Scan, collect dust and open Flights → Flight journal.
   Rename Earth to Blue Harbour, read its model and log, then save Sol.
   Cancel the main engine quote, buy it and verify the new balance.
   Cancel replacement once and explicitly replace the original save.
2. Choose New flight, seed 42, The Great Unknown. Survey World 1, collect
   dust, buy the jump drive and open Galaxy → Browse stars → Survey targets.
   Verify the 500 kg fare, cancel the jump, review again and confirm.
   Look up the home star `gen/1/10,-1,1/0` during cooldown.
   Explicitly select World 1 in the new system before scanning.
   Find the second survey by ID. Its model label remains World 1 while the
   journal allocates World 2. Reject the duplicate alias and apply Basalt Reach.
3. Save and reload the page. Load The Great Unknown, save the restored
   flight as revision 2 and export it. Check the ship, records, events and
   remaining cooldown. Coast at 1× and verify an eligible return quote
   without committing another jump.
4. Start Sandbox seed 0. Check all four maximum upgrades, jump and open
   New & saved flights → Service → Refuel. Cancel once, check the tank and
   confirm a second request. Load Sol and verify the named discovery,
   original survey time, paid engine and remaining balance.

## Checks and first failures

- Frozen install reused all 141 packages with pnpm 10.34.5. The browsers
  and Xvfb were already installed. Build and core smoke passed on the M5
  base. The first M6 composition `f63f1cf5` failed TypeScript at
  `src/ui/lunarDraft.ts(31,33)` on a string or boolean passed to a boolean
  argument. W6's fix was present in `b25f1a25`. That build and `b43ce369`
  passed, with Vite's existing large chunk warning.
- The core smoke verifies the Earth survey, dust receipt, cancelled jump
  drive purchase, unchanged balance, first survey log and focus on return.
  It passed all three browsers on each successful build. On `b43ce369`,
  Chromium took 31.2 s, Chrome 32.7 s and WebKit 8.7 s. The clean
  `04a73ba5` build passed again in 36.1 s, 37.0 s and 10.2 s respectively.
- Initial journey source `d12865bc` needed formatting in two files. Its
  desktop pilot completed in 284.24 s with no browser errors. The revised
  source passed focused Prettier, ESLint and the Node TypeScript project.
  The pilot checks the selected button's canonical ID and obtains a second
  Unknown export after reload. A configuration check with `--list` rejected
  an insecure preview URL and a reused output directory. The prior file
  in the test directory survived.

## Player actions and export evidence

- Sol seed 1 surveyed Earth, recorded the first discovery under Blue Harbour
  and collected orbital dust. The engine quote cost 3 data and 1 resource.
  Revision 1 held 4 data and 2 resources at engine level 0. Revision 2 held
  1 data and 1 resource at level 1. The propellant stayed at 18,000 kg
  while available Δv rose from 6,117.71 to 6,321.63 m/s.
- Unknown seed 42 surveyed the ocean world `gen/1/10,-1,1/0/start/p0`.
  It paid 2 data and 1 resource for the drive. The atlas kept the full
  tank on cancellation and inserted the ship after confirmation at
  `gen/1/0,10,0/0/disk/p0`. Both Unknown revisions contain exactly
  17,500 kg, 6 data, 3 resources, one jump upgrade, two sampled IDs and
  the same five events including one arrival. Both first discoveries
  retain their IDs, aliases and times. The journal also preserves the
  labels and facts for Earth, the home ocean and the destination rock.
- Sandbox seed 0 began with four level 3 upgrades. The survey destination
  was `gen/1/10,0,0/0`. Its quote showed approximately 166.67 kg. The HUD
  showed 17,833 kg on arrival and after cancelling free service, then
  18,000 kg only after confirmation. Reloading Sol recovered Blue Harbour
  and the purchased engine.

## Integration evidence

Both Chromium profiles passed the complete journey on `b43ce369`. Each
produced 17 native viewport captures, four export files and one receipt
with no browser exceptions or console errors. Times below are elapsed
seconds from pilot start. The quotes show remaining seconds on the drive.

| Viewport | First flight | Unknown arrival | Restored | Completed | Return quotes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop 1280×720 | 7.85 | 109.77 | 157.30 | 258.04 | 48 → 0 |
| Touch 390×844 | 4.23 | 54.11 | 84.15 | 167.96 | 54 → 0 |

Real-time cooldown continued after loading. The two desktop exports
recorded 25.85 and 13.77 s left. The touch exports recorded 39.22 and
32.33 s. The first home quote was disabled. The same home quote became
available after coasting with the game running.

The touch pilot on `04a73ba5` passed in 178.64 s. The atlas displayed the
unvisited 153 ly route to `TGU 0,10,0 0` before confirmation. The home quote
fell from 54 s to 0 s. Both exports preserved the events and tank, with
39.67 and 32.38 s left. The left flight display was visible in the viewport
and read Basalt Reach after loading Unknown and Blue Harbour after loading
Sol. The survey at the new planet showed a mean radius of 8,501,100 m,
surface gravity of 13.85 m/s² and escape speed of 15,345 m/s.
All 18 PNGs matched the original 390×844 viewport. The page and console
reported zero errors.

## Evidence location and limits

Everything remains in `/home/user/w10-m6` on the assigned Boat. The
`build-*.log`, `check-*.log` and `core-*.log` files record production
builds, focused checks and the browser smoke. Each `journey-*/run.log`
records elapsed milestones. Open the per-profile directories below
`journey-1/journey` for the initial desktop pass, `journey-2/journey`
for both profiles and `journey-3/journey` for the final phone pass.
Each contains `receipt.json`, player exports and the original PNGs.

All 69 originals passed PNG dimension, chunk CRC and decompressed scanline
checks. From the evidence directory, `sha256sum --quiet -c SHA256SUMS`
verified 106 files. The SHA-256 of that manifest is
`7ababd3f75abd2626216b84eddadbdeb210c3b8923fe27eb86ba18ede80c63b5`.

These are Boat software WebGL2 observations with Chromium touch emulation.
Timings include loading and real-time coasting. The scene marker identifies
the submitted star system. Sandbox start and the immediate Sol reload still
showed the temporary refinement notice at capture. The PNG checks cover
file integrity and dimensions. Visual sign-off, physical devices, the
hosted journey and release suites remain separate. No evidence was transferred.

After manifest verification, `boat stop bx_b9demucm --exact` initiated the
final snapshot. `boat snapshot latest bx_b9demucm` confirmed generation 78
completed at 18:02:59 UTC on 16 December 2026. `boat info bx_b9demucm`
confirmed the sandbox was stopped.
