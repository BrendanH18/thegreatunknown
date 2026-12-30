# G96 · Survey targets and the first shield purchase

Apply `506a1558` and `3bda75e6` in order on `001b545f`. The lead approved
the shared trade decision in `guide.ts` and the field objective in
`index.ts`. Progression, prices, trade eligibility and saves are unchanged.

## Reproductions and results

- [Jupiter](../../../../tests/autopilot/jupiterAdvice.test.ts) uses G16's high
  orbit and a completed Earth and Moon journal with Main engine 2, one
  data and one resource. Selecting the sampled Moon used to suggest
  checking Jupiter range. At 17,500 kg the guide now proposes Callisto
  subject to a quote leaving two fares. At 10,000 kg it points to service
  and a Stormwatch high orbit quote. An unsampled Moon or Europa remains
  selected for survey advice. A spent Callisto still leaves Ganymede.
- [World 2](../../../../tests/m6-progress/driveTrade.test.ts) starts with a
  real first scan, sample and shield purchase on seed 42. In a circular
  orbit at 800 km the original guide offered a trade while the objective
  invited a scan. The scan ends the exchange, dust needs 500 km and a
  direct drive purchase still lacks one resource. The test verifies the
  exchange succeeds before that scan and fails afterwards.
- Both displays now ask the pilot to check dust access first. The guide
  gives a limit to compare with **Autopilot → Change altitude**. It
  reserves the fitted fare to Sol and the existing 100 kg station approach
  allowance. At 1,100 kg the limit was 322 m/s. The 450 km quote was
  161.98 m/s. Autopilot reached 449.998 km with 844.00 kg remaining.
  The pilot scanned, collected dust, bought the drive, kept the shield and
  received an unblocked 500 kg Sol quote. A temporary instrumented replay
  on Boat supplied those measurements.
- With 650 kg the limit falls to 33 m/s. At one fare the advice preserves
  the exchange, including a 400 kg relay fare. Below the fare it points to
  saved flights. An orbit already returning through dust range keeps the
  scan invitation and an unsettled high pass gets approach advice.

## Verification and limits

Both new cases failed against the original source. On Boat
`bx_ep2hbndf` in the supplied `~/repair` checkout, the final
`pnpm exec vitest run src/game tests/m6-guide tests/m6-progress src/ui/jumpReserve.test.ts tests/autopilot/jupiterAdvice.test.ts`
passed 508 tests across 31 files. `pnpm run typecheck`,
`pnpm exec eslint --max-warnings 0` and `pnpm exec prettier --check`
passed with the latter two scoped to all five changed TypeScript files.
The sandbox was deleted and its lookup returned 404 at 11:11 UTC.

The test supplies the arrival orbit and fuel directly. It flies the
altitude change through the game loop and stops at the Sol quote.
The budget does not guarantee a particular trajectory or successful
docking. The pilot must check the live estimate and can still choose
to scan early. The lead owns the integrated browser checks and
independent Opus review.
