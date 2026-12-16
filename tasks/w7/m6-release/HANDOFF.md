# M6 · Survey guidance and upgrade budgets

W7 source and tests are at `f05eada241051106403d0d8cc1a0c3c22de69b38`
on the M5 game `4cc0372a387503c111174bea3b03befe1a33c7eb`. The card and
M6 interfaces came from `2089117b3aea38a8b87ca51b7433fb8ce00bb517`.

## Player path

- The I205 guide still receives a read-only suggestion. W1 checks the
  committed flight, mode, seed and home ID against the same voyage before
  and during the menu pause. W7 uses that voyage's `home` and rejects
  mismatched starter IDs, excludes Sandbox and checks the journal before
  offering a purchase. A destination only prompts a quote recheck.
- The field objective distinguishes a missing target, a scan, dust and a
  cooling drive. Warnings take precedence. After insertion the primary can
  be in range while the target is empty. Surveying still requires selection.
  The Sol Moon mission and its durable return marker are unchanged.
- The first survey and dust pay 4 data and 2 resources. Jump drive 1 costs
  2 data and 1 resource. Scanner 1 leaves enough for it. Engine 1 leaves a
  deficit of 1 data, shield 1 a deficit of 1 resource. The review shows the
  cost, remaining funds, actual effect and any shortfall before purchase.
  In Sol it also explains the stock-engine Moon course and manual burns.
  No change to awards, physics, save fields or M5 departure authority.

## Reproduce in Bash on Boat

The lead's integration already contained the first W7 source `481a7278`.
The following composition produced local commit
`100e432cfff19289aedee0daba867215a25849d0`, tree
`1edd5822eeb504589f0246c278ac4c47b28e7d76`. The W7 files match the
private source above. Run the browser pilot against this integrated entry.

```sh
base=b25f1a254a553361bbf8625e3a3f5a4a67164436
source_pin=f05eada241051106403d0d8cc1a0c3c22de69b38
git fetch --no-tags origin "$base" "$source_pin"
git switch --detach "$base"
git -c user.name='W7 local verification' -c user.email=w7@localhost cherry-pick 481a7278d892ded03911f9f68c37303d680b6970.."$source_pin"
sfw pnpm install --frozen-lockfile
export C2407_EXPORTS="$HOME/tgu/artifacts/w7/campaign-onboarding/pilot"
sfw pnpm exec vitest run src/game/{campaignHint,guide,survey,codex,journalBound,eventLog,history,archiveVerified}.test.ts src/flight/{journeyOrbit,journeyService}.test.ts tests/m5-travel tests/m6-progress --reporter=verbose
files=(src/game/{campaignHint,campaignHint.test,guide,index}.ts src/ui/upgrades.ts tests/m6-progress)
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
sfw pnpm run typecheck
sfw pnpm exec vite build
OUT="$HOME/w7-m6/b25f1a25-f05eada2/pilot" node tests/m6-progress/purchases.mjs
```

Use a fresh `OUT` directory for each replay. The optional `C2407_EXPORTS`
points to the original nine Chromium, Firefox and WebKit exports on W7's
box. Leave it unset if those historical inputs are absent.

## Evidence

On `bx_9z8rkn32`, the frozen install, 112 tests in 14 focused files,
Prettier, ESLint, type checking and Vite build passed. The build retained
the chunk-size warning. Logs, exports and native screenshots stay under
`~/w7-m6/b25f1a25-f05eada2/`. The focused suite includes the existing
M5 journey tests, the extended C2407 replay and all nine old exports.

Both Sol seed 1 and Unknown seed 42 surveyed, sampled and flew to Ran
(`hyg/16496`) for 500 kg. A second scan finished in 120 ticks instead
of 240. Upgrading during cooldown preserved its remaining 58 seconds.
The early return was refused. After reload and the final tick the return
cost 250 kg and left 17,250 kg, 30 seconds of cooldown and six events.
The verified homes were `sun` and `gen/1/10,-1,1/0`. The alias persisted,
and repeated scans and collection earned nothing.

The action tests compared two otherwise identical flights. Engine 1 raised
delta-v from 6117.71 to 6321.63 m/s on the paused purchase. The next full
throttle tick used 0.877175 kg instead of 0.906414 kg. In a separate hot
65 km Earth pass the next tick lost 0.007644 kg of shield instead of
0.011466 kg. Buying the upgrade left temperature, shielding and integrity
unchanged until flight resumed.

The integrated Chromium pilot passed all three fresh profiles without
page errors. It used real HUD, menu and purchase controls, cancelled an
engine review, checked the disabled drive before dust, and saved each
choice. Sol engine at 1280×720 restored 1 data and 1 resource. Unknown
shield with touch at 390×844 restored 3 data and no resources. Unknown
scanner then drive at 1280×720 restored no data and 1 resource. In each
case the second export after reloading IndexedDB kept the first export's
journal, events and target. The guide still showed the correct shortfall
or the star browser. The files in `pilot/` include both revisions of each
version 3 record and the full-size captures.

The first integrated browser run used tree
`e23c17b64a0855c5772b1f74a67e1ec6d5dc0cbd` in
`~/w7-m6/b25f1a25-fe8c7d9d/`. The lead cleared two original confirmations
in `artifacts/w7/m6-release/`, `sol-engine-1280x720.png` (133,768 bytes)
and `unknown42-shield-390x844.png` (65,324 bytes). Both show readable
prices, effects, shortfalls and separate cancel and buy actions. The phone
image caught touch feedback across the buttons. The pilot now lets it fade
before capture. The review text is identical in both builds.

## First failures and limits

The initial direct merge conflicted in `campaignHint.ts` and `upgrades.ts`
because the composition already included the first source. The detached
checkout was restored after recording `~/w7-m6/first-composition-conflict.log`.
I verified the first pin's files and applied only subsequent commits.
Prettier initially flagged a line wrap in `upgrades.ts` and later one in
`campaignHint.test.ts`. Both were corrected.

The pilot uses Chromium software WebGL2 and emulated touch. Native GPU,
Apple device runs, the release gates and independent review remain with the
lead. A range suggestion does not guarantee fuel or a feasible transfer.

## Shutdown

The last pilot finished at 17:56:34.673 UTC on 16 December 2026.
`boat stop bx_9z8rkn32 --exact` was requested at 17:56:35.022 UTC.
`boat snapshot latest bx_9z8rkn32` reported completed generation 2784,
`2b9dd57b-2ead-4afa-a1dc-97f144a0304e`. `boat info bx_9z8rkn32` confirmed
verification at 17:56:45.093 UTC and a clean stop at 17:56:45.138 UTC.
