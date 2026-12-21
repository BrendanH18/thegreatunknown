# Surface exploration

## Play a full excursion

1. Choose **Flights → New & saved flights → Landing**. Use the Moon
   with seed 1. Start a practice landing and descend to stable support.
2. Step outside. Turn toward the first site, walk within 2.5 m, and
   collect. The field log should have one new sample. Check that the
   collected site gets a stake and cannot be collected again.
3. Save while still outside. Load the slot again. For an account, try
   restoring the Sandbox slot on a second browser. Check the walker,
   the log, the marked outcrop, the ship bearing and the fuel reading.
4. Select the ship and face it. Walk back, board, then step outside
   again. The earlier sample should still be marked. Board and launch.
   Once clear of the pads, select orbital ascent to regain lunar orbit.

## Simulation evidence

On `bx_yaqs435z`, 48 tests passed across the traversal, site placement
and landing journey suites. The lunar test passed a saved walker through
the cloud receiver, compression, streamed assembly and voyage authority.
It rejected forged boot height, kept ship fuel constant through two
outings and saved the sample after ascent. A separate flight restored
a v4 parked ship and disembarked from it. Earth and Mars both retained
the walker, one sample and the supported ship through an in-atmosphere
save, restore and departure.

## Limits

The suit follows the surface within a 1 km radio link. A landing on
confined ground can offer fewer than four reachable sites or prevent
egress. Guidance turns the pilot toward the selected destination. It
does not steer around hazards. The terrain survey checks walkable
routes at finite intervals. Walking still tests the ground on each
step. Boarding is required for powered flight and ship photography.
The field log holds 2,048 samples.

## Browser evidence

The deck fixture passed 34 cases in Chromium and WebKit
on Boat. Stable Chrome flew the full Moon trip on the production build. The first download of
the controls on the receiving device was interrupted deliberately. Load
kept the current flight available and the second attempt restored
the astronaut and the styles. The text of the field entry matched the
desktop entry. The pilot boarded with the same fuel and launched on
touch controls. The guest test copies IndexedDB to simulate continuing
on a smaller viewport. It does not use the account service.

Set `FIELD_CAPTURE=1` when running the
[Playwright journey](../../../tests/e2e/field-flight.spec.ts) to write
desktop and small-screen PNGs under `artifacts/expansion/field/live`.

## Return to an earlier landing

After a second landing, look for the stake on the old outcrop. It
still marks the recorded position even if the new route offers four
fresh stops. The visor shows up to twelve additional stakes near
the pilot, excluding points under the gear. All entries stay in the
field log. The six-metre relanding, date-line walk and renderer tests
passed with the other 56 focused cases on `bx_ve7ew7ta`.

## Release verification

All 18 PR checks passed on `45cbb710`. The production release from
`097d4c42` passed main CI, Railway's private object write/read/delete,
and the Chrome hosted checks for both the custom and legacy origins.
The public guest walk ran in 45.4 s. The same field entry survived a move
to the phone viewport, an interrupted controls import, another load,
boarding and powered launch. Production images are under
`artifacts/expansion/field/prod`. The account journey ran against the
isolated test service. No production user or cloud save was used.
