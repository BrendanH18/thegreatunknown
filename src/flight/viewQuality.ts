import type { Scenario, Session, Settings, Stats } from '../core/contracts'
import type { Width } from '../render/uploads/earthLoansBudget'

// The compact layout keeps the same texture budget after Transfer.
// Even the smaller maps need a known, compatible renderer limit.
export function returnMapWidth(limit: number | undefined, compact = false): Width | undefined {
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 4096) return
  return !compact && limit >= 8192 ? 8192 : 4096
}

const low = [1920, 1080, 1] as const
const high = [2560, 1440, 1] as const

// Use the same physical pixel requirement for the request and for every
// captured frame, including the first one after a device change.
export function requiredSize(route: Scenario | 'game' | 'standby') {
  if (route === 'low') return low
  if (route === 'high' || route === 'heap' || route === 'terrain') return high
  return undefined
}

function displayNotice(stats: Stats) {
  const { width, height, sizeFallback, aaFallback, antiAliasing } = stats
  if (sizeFallback === 'none' && aaFallback === 'none') return ''
  let reason = ''
  switch (sizeFallback) {
    case 'device':
      reason = 'device limit'
      break
    case 'budget':
      reason = 'memory limit'
      break
    case 'dpr':
      reason = '2× pixel limit'
      break
    case 'output':
      reason = '4096 px limit'
      break
  }
  const size = reason ? `${width}×${height} (${reason})` : `${width}×${height}`
  const filter =
    aaFallback === 'none'
      ? antiAliasing
      : `${antiAliasing} (${aaFallback === 'device' ? 'device' : 'memory'} limit)`
  return `${size} · ${filter}`
}

// Only the renderer sees the effective preset. A compact first flight or
// weaker adapter must never rewrite the player's device-independent choices.
export function createQuality(settings: Settings, compact: boolean, maxTextureSize: number) {
  if (maxTextureSize > 0 && maxTextureSize < 4096)
    throw new Error('Texture size below the available Earth maps')
  let display = ''
  let cached = ''
  let preferred: Settings['preset'] | undefined

  function active() {
    if (compact) return 'low'
    const preset = settings.preset
    if (!(maxTextureSize >= 8192) && (preset === 'high' || preset === 'ultra')) return 'medium'
    return preset
  }

  return {
    active,
    applied(stats: Stats) {
      display = displayNotice(stats)
      preferred = undefined
    },
    notice() {
      if (preferred === settings.preset) return cached
      preferred = settings.preset
      const override = compact
        ? 'Low active on compact screens. Your preset is kept.'
        : 'Medium active for this texture limit. Your preset is kept.'
      cached = active() === preferred ? display : display ? override + ' ' + display : override
      return cached
    },
    presentation(initial: Session) {
      const effective = { ...settings }
      const frame = { ...initial, settings: effective }
      return (session: Session): Session => {
        const preset = active()
        if (preset === settings.preset) return session
        Object.assign(effective, settings)
        effective.preset = preset
        Object.assign(frame, session)
        frame.settings = effective
        return frame
      }
    },
  }
}
