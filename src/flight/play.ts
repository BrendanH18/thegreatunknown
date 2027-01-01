import { supply } from '../../tools/flight/orbit-transfer/index'
import { bind as bindOrbit } from '../../tools/flight/orbit-hold/index'
import { createAudio } from '../audio'
import { createInput, writeSettings } from '../core'
import { watchSettings } from '../core/settings'
import { missionDone } from '../core/missions'
import { surfaceModule } from '../core/surfaceModule'
import type {
  Dispatch,
  Input,
  JobPool,
  LandingCommand,
  PortCommand,
  PortPanel,
  Random,
  Settings,
  StarSystem,
  Stats,
} from '../core/contracts'
import { createProgression } from '../game'
import { createMissionTracker } from '../game/missionTracker'
import type { Passage } from './journey'
import { connectJourney } from './journeyPanels'
import { createOrbitStepper, createForecast } from '../physics'
import { flightSurface } from './journeyOrbit'
import { createPilot } from '../ship'
import { createHud, type LessonAdapter } from '../ui'
import { reviewSharedFlight } from '../ui/locationNotice'
import type { createLandingPanel } from '../ui/landing'
import { createActions } from './actions'
import { autopilotFirst } from './autopilot'
import { arrive, createCamera } from './arrival'
import { createAtlasRoute } from './atlasRoute'
import { createLanding } from './landing'
import { flightObservatory } from './observatory'
import { orbitFraming } from './orbitFraming'
import { pacedSteps } from './pace'
import { flightPhotos, type PhotoView } from './photos'
import { createTicks } from './ticks'
import { createWalkCamera } from './walkCamera'

export const loadDeck = /* @__PURE__ */ surfaceModule('landing', () => import('../ui/landing'))

export const loadPortTools = /* @__PURE__ */ surfaceModule('portTools', () => import('./portTools'))
type PortTools = Awaited<ReturnType<typeof loadPortTools>>
interface PlayOptions {
  berthTools?: PortTools
  surfaceReady?: () => boolean
  canvas: HTMLCanvasElement
  root: HTMLElement
  settings: Settings
  qualityNotice: () => string
  passage?: Passage
  photoView?: PhotoView
  resetClock?: () => void
  isolated: boolean
  automated: boolean
  seed: number
  random: Random
  jobs: JobPool
  system: StarSystem
  diagnostics: () => Record<string, Stats>
}

export function createPlay({
  surfaceReady,
  berthTools,
  canvas,
  root,
  settings,
  qualityNotice,
  passage,
  photoView,
  resetClock,
  isolated,
  automated,
  system,
  seed,
  random,
  jobs,
  diagnostics,
}: PlayOptions) {
  const earth = system.bodies.find((b) => b.id === 'earth')
  if (!earth && !passage) throw new Error('Missing insertion body')
  const { time, ship } = passage ?? arrive(earth!, isolated)
  const surface = flightSurface(seed)
  const { dynamics: sim, beginPrediction } = createForecast(system, surface)
  const record = passage?.record
  const snapshot = record?.voyage.snapshot
  const missions =
    passage && !isolated && !automated
      ? createMissionTracker(record && 'missions' in record ? record.missions : undefined)
      : undefined
  const game = createProgression(
    passage?.voyage.authority.mode ?? (isolated ? 'sandbox' : 'sol'),
    seed,
    snapshot?.journal,
    missions,
    system.star.id,
  )
  const pilot = createPilot()
  const t = createTicks(
    ship,
    time,
    sim,
    createOrbitStepper(system, surface),
    pilot,
    game.journal.upgrades.engine,
    beginPrediction,
    record && {
      temperatureK: record.temperatureK,
      shieldKg: record.shieldKg,
      integrity: ship.integrity,
    },
    surface,
    system,
    passage && missions
      ? {
          createLanding,
          missions,
          ...passage.landing,
          seed,
          journal: game.journal,
          legacyLanding: record?.voyage.prefix.landedOn ?? null,
          ...(record &&
            'expedition' in record && {
              expedition: record.expedition,
            }),
          ...(record && 'shipLog' in record && { shipLog: record.shipLog }),
        }
      : undefined,
  )
  if (passage?.departure) t.select(null)
  else if (snapshot) {
    t.select(snapshot.targetId)
    if (snapshot.nodes.length) {
      // An older plan may use the whole tank. Load it for the pilot to edit.
      const issue = t.planning.edit(snapshot.nodes, time, 0)
      if (issue) {
        t.dispose()
        game.dispose()
        throw new Error(issue)
      }
      t.planning.close()
    }
  }
  const camera = createCamera(
    sim.presentation,
    ship,
    passage?.framePrimary ? t.current().primary.body : undefined,
  )
  let walkingCamera: ReturnType<typeof createWalkCamera> | undefined
  const audio = passage?.sound?.audio ?? createAudio(random.fork('sound'))
  const events = new AbortController()
  let deck: ReturnType<typeof createLandingPanel> | null = null
  let portPanel: PortPanel | undefined
  let portCamera: ReturnType<PortTools['createPortCamera']> | undefined
  let portVisible = false
  let portPending = false
  let mounting = false
  let retryDeck = false
  let onDeck = false
  const options = { signal: events.signal }
  const focus = () => canvas.focus({ preventScroll: true })
  canvas.tabIndex = 0
  const campaign = passage && {
    live: false,
    ...(passage.player && { firstOrbit: passage.player.firstOrbit }),
  }
  let physical: ReturnType<typeof createInput> | undefined
  function refreshChart(panel: 'orbit' | 'system' | 'autopilot') {
    if (!t.nav.paused || covered() || (campaign && !campaign.live)) return
    const session = actions.read()
    if (session.panel === panel) hud.update({ ...session, flight: t.present(0) })
  }
  const human: Dispatch = (a) => {
    if (automated || covered() || (campaign && !campaign.live)) return
    if (journey?.handle(a)) return
    if (a.type === 'capture' && photos) return photos.open()
    const plan = a.type === 'burn' ? t.nav.nodes : undefined
    actions.dispatch(a)
    // A key or pad can cut the engine while a finger still holds Thrust.
    if (a.type === 'control' && a.axis === 'throttle' && !a.value) hud.releaseThrust()
    // The page can close before the next frame marks this edit unsaved.
    journey?.observe()
    // An accepted edit replaces the list. Spend at most one bounded slice
    // on the new path while handling that gesture. Resample the paused
    // view immediately, without advancing time, audio or the pilot.
    if (plan && plan !== t.nav.nodes && t.nav.paused && actions.read().panel === 'orbit') {
      t.planning.slice(game.journal.upgrades.engine, 3)
      refreshChart('orbit')
    }
  }
  const input: Input = {
    read(out) {
      physical?.read(out)
    },
    rebind(bindings) {
      physical?.rebind(bindings)
    },
    cut() {
      physical?.cut()
    },
    dispose() {
      physical?.dispose()
    },
    stats() {
      return physical?.stats() ?? { replay: true }
    },
  }
  const diagnosticsPane = document.createElement('pre')
  diagnosticsPane.className = 'telemetry'
  diagnosticsPane.hidden = true
  root.append(diagnosticsPane)
  const entryInstrument = isolated ? undefined : t.entry
  const actions = createActions(t, {
    input,
    audio,
    game,
    settings,
    qualityNotice,
    entryInstrument: !!entryInstrument,
    ...(campaign && { campaign }),
    isolated,
    store: writeSettings,
    focus() {
      // The modal makes the canvas inert. Dismiss it on an accepted return
      // (including Execute and Engage) before the next key can arrive.
      // A rejected command keeps its panel open to explain the problem.
      hud.dismissPanel()
      focus()
    },
    diagnostics: () => ({
      ...diagnostics(),
      hud: hud.stats(),
      atlas: atlas?.stats() ?? {},
      journey: journey?.stats() ?? {},
      ...(journey?.missions && { missions: journey.missions() }),
      ...(photos && { photograph: photos.stats() }),
      ...(observatory && { observatory: observatory.stats() }),
      physics: sim.stats(),
      pilot: pilot.stats(),
      ...(t.landing && { landing: t.landing.stats(), ...t.landing.diagnostics() }),
      ...(deck && { landingPanel: deck.stats() }),
      ...(t.ports && { stations: t.ports.stats() }),
      ...(portPanel && { stationPanel: portPanel.stats() }),
      ...(portCamera && { stationCamera: portCamera.stats() }),
    }),
  })
  function restoreFlight(paused: boolean) {
    actions.pause(paused)
    // Restore the instruments under the modal. Otherwise closing it can
    // briefly expose the pause tray and move the controls before the next
    // presentation, even though the pilot already has input focus.
    hud.update({ ...actions.read(), flight: t.current() })
  }
  const photos: ReturnType<typeof flightPhotos> | undefined =
    passage && !isolated && photoView
      ? flightPhotos(photoView, canvas, root, t, actions, restoreFlight)
      : undefined
  const observatory: ReturnType<typeof flightObservatory> | undefined = photos
    ? flightObservatory(canvas, root, t, actions, jobs, restoreFlight, resetClock)
    : undefined
  // An Observatory link opens directly on its subject. On return, the
  // underlying fresh orbit needs the same consent as a shared landing.
  const occupied =
    passage?.initial && passage.shared && passage.progress?.replacing
      ? passage.progress.header
      : undefined
  let reviewing = !!occupied
  function covered() {
    return reviewing || photos?.visible() || observatory?.visible()
  }
  // The observer still records the real session. Hide its invitation and
  // planner instructions while entry or the terminal message needs the room.
  const lesson = actions.lesson
  const visibleLesson: LessonAdapter | undefined = lesson
    ? (editor, edge) => {
        const urgent =
          t.contact ||
          t.destroyed ||
          !!t.landing?.field.display ||
          !!t.ports?.active ||
          t.entry.sample().bodyId !== null ||
          t.entry.read().heat > 0.01
        const display = lesson(editor, urgent ? undefined : edge)
        const invitation = typeof display === 'string' && display !== 'replay'
        return urgent || (invitation && t.missions?.ledger.active) ? null : display
      }
    : undefined
  function portInput(c: PortCommand) {
    if (!campaign?.live || !t.ports?.active || events.signal.aborted) return
    if (t.nav.paused || covered() || actions.read().panel !== 'flight' || document.hidden) return
    if (c.type === 'pause') return human({ type: 'pause' })
    if (c.type === 'flights' || c.type === 'missions') {
      if (t.ports.attached)
        human({ type: 'panel', panel: c.type === 'flights' ? 'menu' : 'missions' })
      return
    }
    // The drive cooldown and scans count real seconds, not the transfer coast.
    const elapsed = t.portCommand(c, game.journal.upgrades.engine, game.journal.upgrades.shield)
    if (elapsed) {
      game.advance(t.current(), 0)
      if (c.type === 'confirmHigh')
        actions.note(`Jupiter high orbit · ${(elapsed / 86400).toFixed(1)} days elapsed`)
    }
    if (c.type !== 'move') journey?.observe()
    if (!t.ports.active) {
      actions.release()
      focus()
    }
    if (c.type !== 'move') showPorts()
  }
  function showPorts() {
    if (!t.ports || !portPanel || !campaign?.live) return
    const visible =
      t.ports.active && !t.nav.paused && !covered() && actions.read().panel === 'flight'
    if (!visible && !portVisible) return
    if (visible !== portVisible) {
      hud.stationVisible(visible)
      portVisible = visible
      if (!visible) t.ports.release()
    }
    const active = t.missions?.ledger.active
    portPanel.update(t.ports.display, visible, t.ports.attached && !!active && missionDone(active))
  }
  function installPort(tools: PortTools) {
    portPanel ??= tools.createPortPanel(
      root,
      portInput,
      focus,
      settings,
      journey?.stationCheckpoint,
    )
    portCamera ??= tools.createPortCamera()
    const issue = t.openPort(tools)
    if (issue) return actions.refuse(issue)
    actions.pause(false)
    game.act({ type: 'pause' }, t.current())
    actions.dispatch({ type: 'view', view: 'chase' })
    showLanding()
    showPorts()
  }
  function openPort() {
    if (!campaign?.live || portPending || covered() || !t.ports) return
    if (t.ports.active) {
      actions.pause(false)
      return showPorts()
    }
    // Keep a paused ship stopped until the tools and approach are available.
    const paused = t.nav.paused
    portPending = true
    void loadPortTools()
      .then((tools) => {
        if (
          events.signal.aborted ||
          !campaign.live ||
          t.nav.paused !== paused ||
          document.hidden ||
          covered() ||
          actions.read().panel !== 'flight'
        )
          return
        installPort(tools)
      })
      .catch(() => {
        if (!events.signal.aborted)
          actions.note('Station controls unavailable · open Flights to retry', 'alert')
      })
      .finally(() => {
        portPending = false
      })
  }
  function toggleLanding() {
    if (!t.landing || !campaign?.live || covered() || document.hidden) return
    if (t.ports?.active) return landingInput({ type: 'toggle' })
    if (t.nav.paused) {
      actions.pause(false)
      // Resume the same trim and selection from the read-only deck.
      if (t.landing.active) return showLanding()
    }
    if (t.landing.field.display) return actions.note('Board the ship first', 'alert')
    landingInput({ type: 'toggle' })
  }
  function landingInput(command: LandingCommand) {
    if (t.ports?.active)
      return actions.note(
        t.ports.attached ? 'Depart the station first' : 'Close station controls first',
        'alert',
      )
    if (
      !t.landing ||
      t.nav.paused ||
      events.signal.aborted ||
      !campaign?.live ||
      covered() ||
      actions.read().panel !== 'flight' ||
      document.hidden
    )
      return
    const outside = !!t.landing.field.display
    if (command.type === 'disembark' && surfaceReady && !surfaceReady())
      return actions.note('Waiting for the surface view · try again in a moment', 'alert')
    if (command.type === 'toggle') retryDeck = false
    // One Cut for every button, key and pad. Steering carries on. Thrust held
    // on the ground was not meant for the launch either.
    if (command.type === 'cut' || command.type === 'launch') {
      physical?.cut()
      human({ type: 'control', axis: 'throttle', value: 0 })
    }
    t.landing.command(command)
    if (command.type === 'sample') journey?.observe()
    if (outside !== !!t.landing.field.display) {
      actions.release()
      actions.dispatch({ type: 'view', view: 'chase' })
      focus()
    } else if (outside && command.type === 'face') {
      actions.look.yaw = actions.look.pitch = 0
    }
    if (!t.landing.active) focus()
    if (command.type !== 'walk') showLanding()
  }
  function showLanding() {
    const landing = t.landing
    if (!landing || !campaign?.live) return
    // Preserve the camera's deck clearance through pause. A walk must
    // still release its movement controls and an ended flight owns the HUD.
    const visible =
      landing.active &&
      !t.endCause &&
      !(t.nav.paused && landing.field.display) &&
      !covered() &&
      actions.read().panel === 'flight'
    if (visible && !deck && !mounting && !retryDeck) {
      mounting = true
      void loadDeck()
        .then(({ createLandingPanel }) => {
          if (events.signal.aborted) return
          deck = createLandingPanel(root, landingInput, settings)
          showLanding()
        })
        .catch(() => {
          mounting = false
          if (events.signal.aborted) return
          retryDeck = true
          landing.command({ type: 'close' })
          actions.note('Landing controls unavailable · open Flights to retry', 'alert')
        })
    }
    if (!deck || (!onDeck && !visible)) return
    if (visible !== onDeck) {
      hud.landingVisible(visible)
      onDeck = visible
    }
    const display = landing.view()
    const session = actions.read()
    if (display)
      deck.update(
        display,
        visible,
        session.assignment,
        t.nav.paused,
        actions.landingHint(),
        session,
      )
  }
  const hud: ReturnType<typeof createHud> = createHud(
    root,
    human,
    !!passage,
    visibleLesson,
    photos?.open,
    entryInstrument,
    observatory && (() => observatory.open()),
    refreshChart,
    passage?.player?.configured,
    t.landing ? toggleLanding : undefined,
    t.ports ? openPort : undefined,
    passage?.sound?.controls,
    t.landing?.instruments,
    occupied ? undefined : passage?.rejectedLocation,
    { helm: actions.helm, cut: () => physical?.cut(), zero: (reveal) => !!deck?.zeroReady(reveal) },
  )
  const framing = isolated ? undefined : orbitFraming(root, canvas, events.signal)
  const atlas: ReturnType<typeof createAtlasRoute> | null = isolated
    ? null
    : createAtlasRoute(
        root,
        human,
        system.star,
        game.journal,
        random,
        jobs,
        actions.preview,
        (time) => {
          if (t.ports?.active) return 'Leave station controls before jumping'
          if (t.autopilot?.busy) return autopilotFirst(t.autopilot.display)
          if (t.planning.display.guidance || t.ship.hold === 'pilot')
            return 'Abort the active burn first'
          if (t.landing?.local) return 'Climb clear of the surface before jumping'
          if (t.inGas()) return 'Leave the atmosphere before jumping'
          // Manual thrust can make a saved plan unaffordable. The departure
          // record requires a valid plan, even when the jump itself is cheap.
          const plan = t.planning.validate(time)
          return plan ? plan + ' · Edit or clear the burns in Orbit' : null
        },
        actions.prepareJump,
      )
  const journey: ReturnType<typeof connectJourney> | undefined =
    passage && connectJourney(root, passage, game, t, actions, atlas!, human)
  let displayed: ReturnType<typeof diagnostics> | null = null
  function activate() {
    if (automated) return
    physical = createInput(canvas, human, settings, () => !!t.landing?.field.display, actions.helm)
    if (!isolated) watchSettings(actions.syncSettings, events.signal)
    journey?.adopt()
    if (campaign) {
      campaign.live = true
      if (berthTools && t.ports?.attached) installPort(berthTools)
      // A newly adopted journey must show its own paid state immediately.
      // Reading the committed tick here has no simulation or audio effects.
      hud.update({ ...actions.read(), flight: t.current() })
      showLanding()
    }
    canvas.addEventListener('pointerdown', focus, options)
    canvas.addEventListener('dblclick', () => human({ type: 'recenter' }), options)
    const target = passage?.observatory
    if (occupied || (target && observatory)) {
      // Reveal the new root before focusing a modal. A link opened in a
      // background tab gets the same target on its first visible frame.
      const show = () => {
        if (events.signal.aborted || document.hidden) return
        document.removeEventListener('visibilitychange', show)
        if (occupied) {
          reviewSharedFlight(
            root,
            occupied,
            passage?.player?.details(occupied) ?? {},
            !!passage?.rejectedLocation,
            events.signal,
            () => {
              actions.release()
              resetClock?.()
              reviewing = false
              focus()
            },
          )
        }
        if (target && observatory) observatory.open(target)
      }
      document.addEventListener('visibilitychange', show, options)
      queueMicrotask(show)
    }
    window.addEventListener('blur', actions.release, options)
    document.addEventListener('visibilitychange', actions.release, options)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && actions.read().panel === 'galaxy') atlas?.suspend()
      },
      options,
    )
  }
  function update(alpha: number, seconds: number) {
    const session = actions.present(alpha, seconds, hud.trayInstruments(t.nav.paused))
    if (campaign?.live) journey?.update(session.panel, seconds)
    // Hidden preparation draws must not prime the HUD sample interval.
    if (!campaign || campaign.live) hud.update(session)
    showLanding()
    showPorts()
    atlas?.visible(session.panel === 'galaxy' && !document.hidden)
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
  if (passage && campaign && !isolated && !automated && system.star.id === 'sun')
    bindOrbit(canvas, {
      passage,
      ticks: t,
      ship,
      pilot,
      sim,
      journal: game.journal,
      read: actions.read,
      lifetime: events.signal,
      live: () => campaign.live && !!physical && !covered() && !root.hidden,
    })
  if (earth && passage && campaign && !isolated && !automated && system.star.id === 'sun')
    supply(
      canvas,
      { earth, ship, epoch: time, pilot, t, dynamics: sim },
      events.signal,
      record !== undefined &&
        passage.departure === undefined &&
        passage.serviceNotice === undefined,
      journey?.leaving,
    )
  return {
    ship,
    settings,
    activate,
    dispatch: actions.dispatch,
    photos,
    step(dt: number) {
      if (covered()) return
      pacedSteps(t, actions.step, campaign?.live ? journey?.switched : undefined, dt)
    },
    read: actions.read,
    look: actions.look,
    release: actions.release,
    preserve: () => journey?.preserve(),
    update,
    pose(aspect: number) {
      const s = actions.read()
      if (portCamera && s.flight.station?.selected && s.view === 'chase')
        return portCamera.read(s.flight, aspect)
      const pose = camera(
        s.flight.ship,
        s.view,
        aspect,
        s.settings.fov,
        actions.look.yaw,
        actions.look.pitch,
        actions.framing,
        onDeck,
        s.flight,
        !s.flight.excursion && !covered() && s.panel === 'flight'
          ? framing?.(s.settings.reducedMotion)
          : undefined,
      )
      if (!s.flight.excursion) return pose
      walkingCamera ??= createWalkCamera(surface)
      return walkingCamera(pose, s.flight, aspect, actions.look.yaw, actions.look.pitch)
    },
    dispose() {
      events.abort()
      portPanel?.dispose()
      portCamera?.dispose()
      deck?.dispose()
      observatory?.dispose()
      photos?.dispose()
      journey?.dispose()
      atlas?.dispose()
      hud.dispose()
      diagnosticsPane.remove()
      actions.dispose()
    },
  }
}
export type Play = ReturnType<typeof createPlay>
