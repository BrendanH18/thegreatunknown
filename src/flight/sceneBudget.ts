import type { Settings } from '../core/contracts'
import { createReservations, type GraphicsTicket } from '../render/reservations'

export class SceneRefusal extends Error {}

type Verdict = ReturnType<GraphicsTicket['adopt']>

export function requireScene(result: Verdict) {
  if (!result.ok) throw new SceneRefusal(result.reason + ' ' + result.alternative)
}

// The source remains charged, even if a driver never confirms retirement.
// A failed fence must not allow another context to claim the same bytes.
export async function retired(ticket: GraphicsTicket) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      ticket.done,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Graphics retirement timed out')), 15000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function createSceneBudget() {
  const ledger = createReservations()
  return {
    reserve(display: { compact: boolean; settings: Settings }) {
      const result = ledger.reserve(display.compact ? 'low' : display.settings.preset)
      if (!result.ok) throw new SceneRefusal(result.reason + ' ' + result.alternative)
      return { ticket: result.ticket, stats: ledger.stats }
    },
    stats: ledger.stats,
  }
}

export type SceneLease = ReturnType<ReturnType<typeof createSceneBudget>['reserve']>

export function sceneMark(lease: SceneLease, phase: string) {
  performance.clearMarks('scene-budget')
  performance.mark('scene-budget', { detail: { phase, ...lease.stats() } })
}

export function sceneStats(lease: SceneLease) {
  const { devices, retiring, charged, measured, peak, measuredPeak } = lease.stats()
  return {
    devices,
    retiring,
    reserved: charged.total,
    used: measured.total,
    mostReserved: peak.total,
    mostUsed: measuredPeak.total,
    temporary: lease.ticket.preview,
  }
}

// A visible flight can still be waiting for its normal Earth detail after
// the old device retired. Observe that short interval outside the draw path.
export function previewNotice(root: HTMLElement, lease: SceneLease, temporary: () => boolean) {
  const status = document.createElement('span')
  status.setAttribute('role', 'status')
  status.dataset.sceneQuality = 'temporary'
  status.style.cssText =
    'position:fixed;top:37%;left:50%;transform:translate(-50%,-50%);padding:4px 10px;border-radius:4px;background:#07131dee;color:#fce2ad;font:500 13px/1.4 system-ui;white-space:nowrap;pointer-events:none'
  root.append(status)
  status.textContent = 'Temporary view · refining detail'
  const timer = setInterval(() => {
    if (temporary()) return
    clear()
    sceneMark(lease, 'detailed')
  }, 160)
  function clear() {
    clearInterval(timer)
    status.remove()
  }
  return clear
}
