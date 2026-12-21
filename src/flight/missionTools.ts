import type {
  MissionBoard,
  MissionBrief,
  MissionCommand,
  MissionScene,
  MissionTracker,
  ReturnTarget,
  Voyage,
} from '../core/contracts'
import { sameMission } from '../core/missions'
import { missionOffers } from '../game/missionOffers'
import { buildMissionBoard } from '../game/missionBrief'
import { createMissionPanel } from '../ui/missionPanel'
import { resolveReturns } from './missionRoutes'

export { missionHint } from '../game/missionBrief'

export interface Office {
  root: HTMLElement
  voyage: Voyage
  tracker: MissionTracker
  signal: AbortSignal
  active(): boolean
  scene(): MissionScene
  close(): void
  route(body: string, system: string): string
  failure(): string
}

/** The panel only describes a selection. All commands are resolved again
 * against this paused voyage, even after an asynchronous atlas lookup. */
export function openOffice(host: Office) {
  const { root, signal, voyage, tracker } = host
  let targets: readonly ReturnTarget[] = []
  let searching = true
  let notice = ''
  let board: MissionBoard
  const panel = createMissionPanel(root, command)
  signal.addEventListener('abort', () => panel.dispose(), { once: true })

  function paint() {
    if (signal.aborted) return
    board = buildMissionBoard(host.scene(), targets, notice || host.failure(), searching)
    panel.update(board)
  }

  function command(c: MissionCommand) {
    if (signal.aborted || !host.active()) return
    if (c.type === 'close') return host.close()
    const scene = host.scene()
    const problem = host.failure()
    if (!scene.flight.paused || scene.ledger !== tracker.ledger) return
    if (problem) notice = problem
    else if (c.type === 'route') {
      // A local target may still be unnamed, and a second port is not
      // necessarily a discovery. Require the exact route we offered.
      const matches = (entry: MissionBrief) =>
        entry.route?.bodyId === c.bodyId && entry.route.systemId === c.systemId
      if (
        !(board.active && matches(board.active)) &&
        !board.offers.some(matches) &&
        !board.returns.some(matches) &&
        !board.reports.some(matches)
      )
        return
      notice = host.route(c.bodyId, c.systemId)
      if (!notice) return
    } else if (c.type === 'accept') {
      const { local, returns } = missionOffers(scene, targets)
      const choices = c.order.kind === 'return' ? returns : local
      const order = choices.find((row) => sameMission(row, c.order))
      notice =
        order && !tracker.ledger.active
          ? tracker.accept(order, scene.flight, scene.journal, scene.shipLog, scene.samples)
          : 'Mission unavailable · choose a current offer'
    } else if (c.type === 'file') notice = tracker.file(scene.flight.time)
    else if (c.type === 'cancel') notice = tracker.cancel()
    paint()
  }

  paint()
  const { journal, flight, ledger } = host.scene()
  const away = ledger.active?.systemId !== flight.sources[0]?.body.id
  void resolveReturns(voyage, journal, signal, away ? ledger.active : null).then(
    (resolved) => {
      if (signal.aborted) return
      searching = false
      targets = resolved
      paint()
    },
    () => {
      if (signal.aborted) return
      searching = false
      notice = 'Some destinations unavailable · reopen Missions to retry'
      paint()
    },
  )
  return panel
}
