import type { JobPool, Journal, Random, Star } from '../core/contracts'
import { starterLayout } from '../core/spot'
import { createVoyage } from '../universe'
import { createAtlasCells } from '../universe/atlasCells'
import { binarySurvey } from './binarySurvey'
import { surveyDestinations } from './surveyDestinations'

// Fill a sparse survey beyond the catalogue in six directions. Each cell
// is a 10 ly cube, at signed distances 100–130 ly from Sol on one axis.
// This preview does not present the whole disk as a complete star list.
export async function survey(journal: Journal, random: Random, jobs: JobPool, signal: AbortSignal) {
  signal.throwIfAborted()
  const { mode, seed } = journal
  const voyage = await createVoyage(mode, seed, random, jobs, signal, starterLayout(journal))
  try {
    const stars: Star[] = [...(await voyage.catalogue(signal))]
    const observed = stars.length
    const nearby: (readonly Star[])[] = []
    for (let i = 10; i < 13; i++) {
      signal.throwIfAborted()
      const far = -1 - i
      const cells = await Promise.all([
        voyage.cell(i, 0, 0),
        voyage.cell(0, i, 0),
        voyage.cell(0, 0, i),
        voyage.cell(far, 0, 0),
        voyage.cell(0, far, 0),
        voyage.cell(0, 0, far),
      ])
      if (i === 10) nearby.push(...cells)
      for (const rows of cells) stars.push(...rows)
    }
    signal.throwIfAborted()
    const extra = mode === 'unknown' && !stars.some((star) => star.id === voyage.home.id)
    const modelled = stars.length - observed
    if (extra) stars.push(voyage.home)
    return {
      voyage,
      open(current: string, visited: readonly string[]) {
        const chart = createAtlasCells(voyage, current, visited)
        return {
          ...chart,
          async surveys(time: number, caller: AbortSignal) {
            // Re-read the live journal on each request, even on a cached atlas reopen.
            // The first 32 keep their order. Read on past them once they are used.
            const pool = stars.slice(observed)
            const rows = await chart.survey(
              (s) => surveyDestinations(voyage, pool, current, journal, time, s),
              caller,
            )
            const focusId = rows[0]?.id
            return {
              stars: rows,
              pages: 1,
              description: focusId
                ? 'Unscanned planet in scan and dust range on arrival'
                : 'No new targets left · Try Regions',
              ...(focusId && { focusId }),
            }
          },
          async binaries(caller: AbortSignal) {
            const stars = await chart.survey((s) => binarySurvey(voyage, nearby, s), caller)
            const focusId = stars.find((star) => star.id !== current)?.id
            return {
              stars,
              pages: 1,
              description:
                stars.length === 1 ? '1 generated pair' : stars.length + ' generated pairs',
              ...(focusId && { focusId }),
            }
          },
        }
      },
      stars,
      description:
        observed + ' local · ' + modelled + ' modelled in 18 cells' + (extra ? ' · plus home' : ''),
    }
  } catch (error) {
    voyage.dispose()
    throw error
  }
}
