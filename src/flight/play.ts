import { createAudio } from '../audio'
import { createInput, writeSettings } from '../core'
import type { Dispatch, Input, Random, Settings, StarSystem, Stats } from '../core/contracts'
import { createProgression } from '../game'
import { createOrbitStepper, createForecast } from '../physics'
import { surface } from '../planet'
import { createPilot } from '../ship'
import { createHud } from '../ui'
import { createActions } from './actions'
import { arrive, createCamera } from './arrival'
import { createTicks } from './ticks'

interface PlayOptions {
  canvas: HTMLCanvasElement
  root: HTMLElement
  settings: Settings
  qualityNotice: () => string
  isolated: boolean
  automated: boolean
  seed: number
  random: Random
  system: StarSystem
  diagnostics: () => Record<string, Stats>
}

export function createPlay({
  canvas,
  root,
  settings,
  qualityNotice,
  isolated,
  automated,
  system,
  seed,
  random,
  diagnostics,
}: PlayOptions) {
  const earth = system.bodies.find((b) => b.id === 'earth')
  if (!earth) throw new Error('Missing insertion body')
  const { time, ship } = arrive(earth, isolated)
  const { dynamics: sim, beginPrediction } = createForecast(system, surface)
  const game = createProgression(isolated ? 'sandbox' : 'sol', seed)
  const pilot = createPilot()
  const t = createTicks(
    ship,
    time,
    sim,
    createOrbitStepper(system, surface),
    pilot,
    game.journal.upgrades.engine,
    beginPrediction,
  )
  const camera = createCamera(sim.presentation, ship)
  const audio = createAudio(random.fork('sound'))
  const events = new AbortController()
  const options = { signal: events.signal }
  const focus = () => canvas.focus({ preventScroll: true })
  canvas.tabIndex = 0
  const human: Dispatch = (a) => {
    if (!automated) actions.dispatch(a)
  }
  const input: Input = automated
    ? {
        read() {},
        rebind() {},
        dispose() {},
        stats() {
          return { replay: true }
        },
      }
    : createInput(canvas, human, settings)
  const hud = createHud(root, human)
  const diagnosticsPane = document.createElement('pre')
  diagnosticsPane.className = 'telemetry'
  diagnosticsPane.hidden = true
  root.append(diagnosticsPane)
  const actions = createActions(t, {
    input,
    audio,
    game,
    settings,
    qualityNotice,
    isolated,
    store: writeSettings,
    focus,
    diagnostics: () => ({
      ...diagnostics(),
      hud: hud.stats(),
      physics: sim.stats(),
      pilot: pilot.stats(),
    }),
  })
  let displayed: ReturnType<typeof diagnostics> | null = null
  if (!automated) {
    const unlock = () => {
      void audio.unlock()
    }
    window.addEventListener('pointerdown', unlock, { ...options, capture: true })
    window.addEventListener('keydown', unlock, { ...options, capture: true })
    canvas.addEventListener('pointerdown', focus, options)
    canvas.addEventListener(
      'dblclick',
      () => {
        actions.dispatch({ type: 'view', view: actions.read().view })
      },
      options,
    )
    window.addEventListener('blur', actions.release, options)
    document.addEventListener('visibilitychange', actions.release, options)
  }
  function update(alpha: number, seconds: number) {
    const session = actions.present(alpha, seconds)
    hud.update(session)
    if (displayed !== session.debug) {
      displayed = session.debug
      diagnosticsPane.hidden = displayed === null
      diagnosticsPane.textContent = displayed
        ? Object.entries(displayed)
            .map(
              ([name, values]) =>
                name +
                '   ' +
                Object.entries(values)
                  .map(([k, v]) => k + ' ' + (typeof v === 'number' ? Number(v.toFixed(3)) : v))
                  .join('    '),
            )
            .join('\n')
        : ''
    }
    return session
  }
  return {
    settings,
    dispatch: actions.dispatch,
    step: actions.step,
    read: actions.read,
    release: actions.release,
    update,
    pose(aspect: number) {
      const s = actions.read()
      return camera(
        s.flight.ship,
        s.view,
        aspect,
        s.settings.fov,
        actions.look.yaw,
        actions.look.pitch,
      )
    },
    dispose() {
      events.abort()
      hud.dispose()
      diagnosticsPane.remove()
      actions.dispose()
    },
  }
}
export type Play = ReturnType<typeof createPlay>
