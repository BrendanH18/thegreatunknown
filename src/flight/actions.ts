import { defaultSettings } from '../core'
import type {
  Action,
  Binding,
  CockpitAudio,
  Controls,
  Dispatch,
  Input,
  Journal,
  Panel,
  Progression,
  Session,
  Settings,
  Stats,
  View,
} from '../core/contracts'
import { zeroControls } from './telemetry'
import { warpRates, type Ticks } from './ticks'

const defaultKeys = defaultSettings().bindings
const keys = Object.keys(defaultKeys) as Binding[]
const axes = Object.keys(zeroControls()) as (keyof Controls)[]
const maxPitch = (89 * Math.PI) / 180

function applyPatch(before: Settings, patch: Partial<Settings>): Settings | null {
  const next = { ...before, ...patch }
  if (
    !['low', 'medium', 'high', 'ultra'].includes(next.preset) ||
    !['standard', 'colorblind'].includes(next.palette) ||
    typeof next.subtitles !== 'boolean' ||
    typeof next.reducedMotion !== 'boolean' ||
    !Number.isFinite(next.scale + next.fov + next.volume) ||
    !(
      next.scale >= 0.5 &&
      next.scale <= 2 &&
      next.fov >= 30 &&
      next.fov <= 120 &&
      next.volume >= 0 &&
      next.volume <= 1
    )
  )
    return null
  if (patch.bindings) {
    const layout = { ...defaultKeys }
    for (const name of keys) {
      const code: string | undefined = patch.bindings[name]
      if (code === undefined || code === defaultKeys[name]) continue
      const other = keys.find((k) => layout[k] === code)
      if (!other) return null
      layout[other] = layout[name]!
      layout[name] = code
    }
    next.bindings = layout
  }
  return next
}

interface IO {
  input: Input
  audio: CockpitAudio
  game: Progression
  settings: Settings
  qualityNotice?(): string
  isolated: boolean
  store(s: Settings): boolean
  focus(): void
  diagnostics(): Record<string, Stats>
}

export function createActions(t: Ticks, io: IO) {
  const { input, audio, game, settings, isolated } = io
  const extra = zeroControls()
  const controls = t.nav.controls
  const keyboard = zeroControls()
  const look = { yaw: 0, pitch: 0 }
  const session = {
    flight: t.present(0),
    planner: t.planning.display,
    view: 'chase' as View,
    panel: 'flight' as Panel,
    settings,
    journal: game.journal as Journal,
    scanProgress: 0,
    message: '',
    debug: null as Record<string, Stats> | null,
  }
  let info = false
  let debugIn = 0
  let timeout = 0
  let restorePause = false
  let disposed = false

  function release() {
    for (const axis of axes) extra[axis] = keyboard[axis] = controls[axis] = 0
    input.rebind(settings.bindings)
  }
  function note(text: string, cue: Parameters<CockpitAudio['cue']>[0] = 'select') {
    timeout = 4
    session.message = text
    audio.cue(cue)
  }
  function pause(value: boolean) {
    release()
    if (value) {
      if (game.scanProgress) note('Scan cancelled · paused')
      game.act({ type: 'pause' }, t.current())
    }
    t.pause(value)
  }
  function panel(name: Panel) {
    if (name === session.panel) name = 'flight'
    if (name !== 'flight' && name !== 'settings' && name !== 'system' && name !== 'orbit')
      return note('This chart is unavailable in this build', 'alert')
    session.message = ''
    if (session.panel === 'orbit') t.planning.close()
    if (name === 'flight') {
      if (session.panel !== 'flight') pause(restorePause)
      io.focus()
    } else if (session.panel === 'flight') {
      restorePause = t.nav.paused
      pause(true)
    }
    session.panel = name
    if (name === 'orbit') t.planning.project(t.current().time)
    audio.cue('select')
  }
  function view(mode: View) {
    if (mode === 'photo') return note('Photo mode is unavailable in this build', 'alert')
    look.yaw = look.pitch = 0
    session.view = mode
    audio.cue('select')
  }

  const dispatch: Dispatch = (a: Action) => {
    if (disposed) return
    if (
      isolated &&
      (a.type === 'new' || a.type === 'save' || a.type === 'load' || a.type === 'jump')
    )
      return note('New flights, saves and jumps are disabled during this test', 'alert')
    const planning = t.planning
    if (a.type === 'abortBurn') {
      if (planning.display.guidance) {
        planning.cancel()
        if (session.panel === 'orbit') planning.project(t.current().time)
        note(planning.message(), 'alert')
      }
      return
    }
    if (a.type === 'panel') return panel(a.panel)
    if (a.type === 'execute' || a.type === 'burn') {
      if (session.panel !== 'orbit' || t.contact)
        return note('Use the orbit planner in free flight', 'alert')
      if (a.type === 'burn') {
        const issue = planning.edit(a.nodes, t.current().time)
        const stopped = planning.message()
        if (issue || stopped) return note(issue || stopped, 'alert')
        return note(a.nodes.length ? 'Plan updated · no burn armed' : 'Plan cleared')
      }
      const issue = planning.arm(t.current().time, game.journal.upgrades.engine)
      if (issue) return note(issue, 'alert')
      restorePause = false
      panel('flight')
      return note('Burn armed · steer to cancel')
    }
    if (a.type === 'settings') {
      const updated = applyPatch(settings, a.patch)
      if (!updated) return note('Invalid flight settings', 'alert')
      Object.assign(settings, updated)
      if (a.patch.bindings) release()
      if (!isolated && !io.store(settings)) note('Settings changed for this flight only', 'alert')
      return
    }
    if (
      session.panel !== 'flight' &&
      !((session.panel === 'system' || session.panel === 'orbit') && a.type === 'target')
    )
      return
    switch (a.type) {
      case 'control': {
        if (!t.nav.paused && axes.includes(a.axis) && Number.isFinite(a.value))
          extra[a.axis] = Math.max(a.axis === 'throttle' ? 0 : -1, Math.min(1, a.value))
        return
      }
      case 'pause':
        pause(!t.nav.paused)
        if (t.contact) return note('Surface contact · free flight ended', 'alert')
        audio.cue('select')
        return
      case 'debug':
        info = !info
        debugIn = 0
        return
      case 'look':
        if (Number.isFinite(a.yaw + a.pitch)) {
          look.yaw = (look.yaw + a.yaw) % (2 * Math.PI)
          look.pitch = Math.min(maxPitch, Math.max(-maxPitch, look.pitch + a.pitch))
        }
        return
      case 'cycleView':
        return view(session.view === 'chase' ? 'cockpit' : 'chase')
      case 'view':
        return view(a.view)
      case 'slower':
      case 'faster':
      case 'warp': {
        const i = warpRates.findIndex((x) => x === t.nav.warp)
        const rate = a.type === 'warp' ? a.factor : warpRates[i + (a.type === 'faster' ? 1 : -1)]
        if (rate === undefined) return
        if (
          rate > 1 &&
          (planning.display.guidance ||
            t.ship.hold === 'target' ||
            t.ship.hold === 'prograde' ||
            t.ship.hold === 'retrograde')
        )
          return note('Switch to manual or damp before time warp', 'alert')
        if (rate > 1 && planning.coastLeft(t.current().time) <= 0)
          return note('Approaching burn · execute or clear the plan', 'alert')
        if (t.nav.paused || !t.warp(rate)) return note('Warp unavailable', 'alert')
        if (rate >= 1000) note('Coasting on Kepler orbits · thrust returns to 1×')
        else audio.cue('select')
        return
      }
      case 'target': {
        if (a.id !== null && !t.current().sources.some((b) => b.frame.id === a.id))
          return note('No such target', 'alert')
        const progress = game.scanProgress
        t.select(a.id)
        game.act(a, t.current())
        if (session.panel === 'orbit') planning.project(t.current().time)
        const stopped = planning.message()
        if (stopped) return note(stopped, 'alert')
        if (progress && !game.scanProgress) return note('Scan cancelled · target changed')
        session.message = ''
        audio.cue('select')
        return
      }
      case 'hold':
        if (!t.hold(a.hold)) return note('Attitude hold unavailable', 'alert')
        return note(planning.message() || 'Attitude · ' + a.hold)
      case 'scan':
      case 'collect':
      case 'rename':
      case 'upgrade': {
        const outcome = game.act(a, t.current())
        if (outcome.accepted && a.type === 'upgrade' && a.item === 'engine') {
          t.refresh(game.journal.upgrades.engine)
          t.synchronize()
        }
        return note(
          outcome.message,
          !outcome.accepted ? 'alert' : a.type === 'scan' ? 'scan' : 'select',
        )
      }
      default:
        return note('Command unavailable in this build', 'alert')
    }
  }

  function step(dt: number) {
    if (disposed) return
    // read() may itself dispatch a gamepad pause or open a panel.
    input.read(keyboard)
    if (t.nav.paused) return
    let override = false
    for (const axis of axes) {
      const value = extra[axis] + keyboard[axis]
      if (extra[axis] || keyboard[axis]) override = true
      controls[axis] = Math.max(axis === 'throttle' ? 0 : -1, Math.min(1, value))
    }
    if (override && t.planning.display.guidance) {
      const throttle = controls.throttle
      t.planning.cancel('aborted by pilot')
      controls.throttle = throttle
    }
    const drops = t.stats().warpDrops
    t.tick(dt, game.journal.upgrades.engine)
    const message = t.planning.message()
    if (t.contact) {
      release()
      note('Surface contact · free flight ended', 'alert')
    } else if (message) note(message, message.startsWith('Burn complete') ? 'select' : 'alert')
    else if (t.stats().warpDrops !== drops) note('Back to 1× · ' + t.stats().reason)
  }

  function present(alpha: number, seconds: number): Session {
    if (session.panel === 'orbit') t.planning.slice(game.journal.upgrades.engine)
    const count = game.journal.discoveries.length
    const previousData = game.journal.data
    const progress = game.scanProgress
    game.advance(t.current(), seconds)
    timeout -= seconds
    if (timeout <= 0 && !t.contact) session.message = ''
    if (session.panel === 'settings' && timeout <= 0) session.message = io.qualityNotice?.() ?? ''
    if (game.journal.discoveries.length > count) {
      const d = game.journal.discoveries[count]!
      const body = t.current().target?.body
      const detail = body && d.bodyId === body.id ? ' · ' + Math.round(body.temperature) + ' K' : ''
      note(d.name + detail + ' · +' + (game.journal.data - previousData) + ' data', 'discovery')
    } else if (progress && !game.scanProgress) note('Scan cancelled · out of range', 'alert')
    session.flight = t.present(alpha)
    session.scanProgress = game.scanProgress
    if (!info) session.debug = null
    else if ((debugIn -= seconds) <= 0) {
      debugIn = 0.25
      session.debug = {
        ...io.diagnostics(),
        ticks: t.stats(),
        forecast: t.planning.stats,
        input: input.stats(),
        audio: audio.stats(),
        game: game.stats(),
      }
    }
    audio.update(session, seconds)
    return session
  }

  return {
    dispatch,
    step,
    present,
    release,
    look,
    read: (): Session => session,
    dispose() {
      if (disposed) return
      disposed = true
      release()
      input.dispose()
      audio.dispose()
      game.dispose()
      t.dispose()
    },
  }
}
