# G71 · Spending the last jump fare

In Exploration, the Galaxy atlas warns when the selected jump would
leave less than one more jump at the fitted price and the destination
has no station. It compares the unrounded balance after the debit with
the quoted cost. The warning gives the balance and shortage and says
the pilot could be stranded. A positive amount below 0.01 kg reads
“under 0.01 kg”. Sol, free travel, Sandbox service, a sufficient return
fare and blocked departures keep their usual messages.

**Review jump** refreshes the price after preparing the clock. The
review names the destination and repeats the warning. **Cancel** gets
focus and the primary styling. **Jump anyway** still allows the trip.
The warning is a live region and describes the review button, the
confirmation dialog and the risky action. The only contract change is
the optional `JumpQuote.freeService` field. The atlas route sets it
for Sandbox, which still quotes fuel and offers free refuelling.
No change to fuel costs, saves, flight commands or station access.

## Flight evidence

The [browser test](../../../../tests/e2e/last-jump.spec.ts) loads the
[Earth archive](../../../../tests/fixtures/archive/flight-v3.txt)
with a basic drive and sets the opening tank to 1,138 kg to represent
the lunar return budget. It starts in Earth orbit with one survey.
Both jumps use the production game. The lunar test clock schedules
animation timestamps during the cooldown.

1. The pilot left Earth without a warning. The guest slot at Lalande
   21185 held 638 kg. Selecting Ran during cooldown disabled review
   and showed the cooling message.
2. After 61 seconds in flight, the [paused preview](chromium-last-fare.png)
   showed 500 kg to jump, 138 kg left and a 362 kg shortfall. The
   [review](chromium-last-fare-review.png) repeated the warning.
   Enter cancelled. Reviewing Sol offered **Confirm jump** without a warning.
3. The [320 × 480 preview](chromium-last-fare-phone.png) and
   [review](chromium-last-fare-phone-review.png) kept the warning
   and actions in view. After rotation to [568 × 320](chromium-last-fare-landscape.png),
   tapping **Jump anyway** completed the trip. The guest slot at Ran
   held 138 kg.

## Reproduction

```sh
pnpm run bundle
pnpm run typecheck
pnpm exec vitest run src/ui/atlas
TGU_ATLAS_PROOF=1 pnpm exec playwright test --workers=1 \
  --project=chromium --project=webkit --project=chrome \
  last-jump.spec.ts atlas-search.spec.ts atlas.spec.ts mission-atlas.spec.ts
```

Boat `bx_jv64upa4` used the prepared dependency snapshot with the
changes through `7dc2c2c1` and this patch. TypeScript, scoped ESLint,
Prettier and 17 atlas unit tests passed. The production bundle built
with Vite's large chunk advisory. The tests include the exact two-fare
boundary, a fractional fitted fare, blocked quotes, Sandbox service
and rejecting a changed quote.

The first browser test draft looked for the compact filter before the
desktop atlas had appeared. It now waits for the atlas and its controls.
Two Linux WebKit contexts crashed in MiniBrowser during creation in the
combined Xvfb run, before the test pages loaded. All four atlas search
cases passed together on the separate WebKit run without Xvfb. All
11 cases passed in each of Chromium, Chrome and Linux WebKit across
these runs. The production journey passed in each browser on the final
patch. The sandbox was deleted. See the WebKit [preview](webkit-last-fare-phone.png)
and [review](webkit-last-fare-phone-review.png). The tests checked
accessible descriptions, focus, contrast and touch hit areas. Native
devices, screen reader speech and signed-in flights remain untested.
