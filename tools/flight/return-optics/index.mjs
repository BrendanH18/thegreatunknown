import { localSky } from '../../universe/return-catalogue/hold'
import Decode from '../../../src/core/images/decode.worker?worker&inline'
import Stars from '../../../src/workers/stars.worker?worker&inline'
import Relief from '../../../src/planet/ground/earthRelief.worker?worker&inline'
/* global AbortController,fetch,requestAnimationFrame,cancelAnimationFrame,document,performance */
import * as T from 'three/webgpu'
import { texture } from 'three/tsl'
import { createJobs, createRandom } from '../../../src/core'
import { bodyRotation } from '../../../src/core/frames'
import { propagate } from '../../../src/physics/conics'
import { createVoyage } from '../../../src/universe'
import { solarSystem } from '../../../src/universe/sol'
import { createAtmospherePass } from '../../../src/planet/atmospherePass'
import { earthGround } from '../../../src/planet/ground/earth'
import { createEarthRelief } from '../../../src/planet/ground/earthRelief'
import { createDeepSky } from '../../../src/render/deepSky'
import { atmosphericDaylight, daylight } from '../../../src/render/sky'
import { monitorGraphics } from '../../../src/render/monitorGraphics'
import { createEarthLoans } from '../../../src/render/uploads/earthLoans'
import { createApproachRelief } from '../../worlds/approach-relief/adapter.mjs'
import { camera } from '../../worlds/approach-relief/camera.mjs'
import { budget, grant, terrainGrant } from './budget'

function turn(signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const id = requestAnimationFrame(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    })
    function cancel() {
      cancelAnimationFrame(id)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

// Compact requires 1x for the shared 2K cloud. High uses 4x.
// Select it at allocation, before GL sets parameters or WebGPU caches a sampler.
// No change to a prototype or any other renderer.
async function stream(renderer, loans, loan, signal, observe) {
  const init = renderer.initTexture
  renderer.initTexture = function (map) {
    if (
      map.isDataTexture &&
      map.width === 2048 &&
      map.format === T.RGBAFormat &&
      !map.source.dataReady
    )
      map.anisotropy = loan.width === 8192 ? 4 : 1
    return init.call(this, map)
  }
  try {
    let done = false,
      index = 0
    const settled = () => {
      done = true
    }
    void loan.ready.then(settled, settled)
    while (!done) {
      await turn(signal)
      if (done) break
      signal.throwIfAborted()
      const start = performance.now()
      const bytes = loans.pump(++index, grant)
      observe?.('maps', { bytes, ms: performance.now() - start })
    }
    await loan.ready
  } finally {
    delete renderer.initTexture
  }
}

const v = () => new T.Vector3()
function coordinates(width, height) {
  const bodies = solarSystem().bodies,
    earth = bodies.find((b) => b.id === 'earth')
  const source = { id: 'sun', parent: null, position: v(), velocity: v() }
  const primary = { id: 'earth', parent: source, position: v(), velocity: v() }
  const observer = { id: 'eye', parent: primary, position: v(), velocity: v() }
  const rotation = new T.Quaternion()
  function light(time) {
    propagate(earth.orbit, bodies[0].mu + earth.mu, time, primary)
    bodyRotation(earth, time, rotation)
  }
  const camera = new T.PerspectiveCamera(40, width / height, 0.02, 1e10)
  const frame = {
    source,
    primary,
    observer,
    camera,
    pixelHeight: height,
    time: 0,
    allowance: grant,
  }
  return { frame, earth, light, rotation, eye: v(), sun: bodies[0] }
}

// Exclusive lifetime. The caller owns the samples and schedules ONE stage
// per visible animation turn. Attach the canvas only with a fresh present.
// Await retirement before replacing. A hide during opening cancels the load.
export async function returnOptics({
  id,
  width,
  height,
  first,
  signal,
  visit,
  observe,
  createDisplay = createApproachRelief,
  readStars,
  loadMaps,
  mapWidth,
  loadCoast = (request) => fetch('/land.bin', { signal: request }),
}) {
  let detail = loadMaps?.takeDetail?.()
  const bytes = budget(width, height, mapWidth, !!detail)
  if (!['gpu', 'gl'].includes(id)) throw RangeError('Return backend')
  signal.throwIfAborted()
  const life = new AbortController()
  const stop = () => life.abort(signal.reason)
  const lost = (event) => {
    event.preventDefault()
    life.abort(Error('Return context lost'))
  }
  let opened = false
  const hide = () => {
    if (document.hidden) {
      if (opened) view.cancel()
      else life.abort()
    }
  }
  const renderer = new T.WebGPURenderer({
    forceWebGL: id === 'gl',
    logarithmicDepthBuffer: true,
    alpha: false,
  })
  const monitor = monitorGraphics(renderer)
  monitor.lost.then((message) => life.abort(Error(message)))
  const canvas = renderer.domElement
  signal.addEventListener('abort', stop, { once: true })
  document.addEventListener('visibilitychange', hide)
  canvas.addEventListener('webglcontextlost', lost)
  let jobs, voyage, loans, pass, cut, view, hdr, sky, display, device, gl, strata
  function check() {
    life.signal.throwIfAborted()
    if (monitor.failure || gl?.isContextLost() || gl?.getError())
      throw Error(monitor.failure || 'Return graphics failure')
  }
  async function finish() {
    if (device) await Promise.race([device.queue.onSubmittedWorkDone(), device.lost])
    if (gl && !gl.isContextLost()) gl.finish()
  }
  try {
    hide()
    check()
    await renderer.init()
    ;({ device, gl } = renderer.backend)
    if (device) monitor.watchDevice()
    if (!!device !== (id === 'gpu')) throw Error('Unexpected return backend')
    check()
    renderer.setSize(width, height, false)
    if (gl && (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height))
      throw Error('Return buffer unavailable')
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 6
    renderer.setClearColor(0)
    const base = coordinates(width, height)
    const { eye, earth, sun, frame, light } = base
    const { observer, primary, camera: cam } = frame
    const main = new T.Scene(),
      far = new T.Scene()
    hdr = new T.RenderTarget(width, height, {
      type: T.HalfFloatType,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      depthTexture: new T.DepthTexture(width, height, T.UnsignedIntType),
    })
    sky = new T.RenderTarget(width, height, { type: T.HalfFloatType, depthBuffer: false })
    display = new T.RenderPipeline(renderer, texture(hdr.texture))
    function render(scene, target) {
      renderer.setRenderTarget(target)
      try {
        renderer.render(scene, cam)
      } finally {
        renderer.setRenderTarget(null)
      }
    }
    jobs = createJobs(() => new Stars())
    if (typeof readStars !== 'function') throw Error('Missing return catalogue')
    Object.defineProperty(jobs, localSky, { value: readStars })
    voyage = await createVoyage('sandbox', 0, createRandom(0), jobs, life.signal)
    check()
    const live = createDeepSky(far, voyage, life.signal)
    const refresh = () =>
      live.update(
        eye,
        'sun',
        cam,
        height,
        daylight(sun, eye.clone().negate(), earth, observer.position.clone().negate()),
        false,
        atmosphericDaylight(earth, primary.position, observer.position),
      )
    // Overlap CPU sky integration with map preparation. Do not stage sky
    // textures until the last map interval is over. C2405 validates first.
    const start = camera(first)
    light(first.time)
    observer.position.copy(start.position)
    eye.copy(primary.position).add(observer.position)
    // Let the browser retire the orbital GL surface before starting
    // the loan's timed sky worker alongside the map decoder.
    if (gl) await turn(life.signal)
    refresh()
    loans = createEarthLoans(renderer, {
      cpuBytes: bytes.cost.cpuBytes,
      textureBytes: bytes.cost.textureBytes,
      uploadBytes: grant,
      coastTransfer: 'rows',
      mapInput: { take: loadMaps, start: () => new Decode() },
      loadCoast,
    })
    const loan = loans.prepare(earth, mapWidth, detail)
    await stream(renderer, loans, loan, life.signal, observe)
    check()
    const maps = await loan.input.earth,
      coast = await loan.input.coast,
      tables = await loan.input.tables
    if (maps.cloud.anisotropy !== (mapWidth === 8192 ? 4 : 1))
      throw Error('Invalid return cloud sampler')
    observe?.('loaded', loans.stats())
    check()
    if (detail) {
      // A separate interval after the final loan write. Never overlap
      // the cloud upload with a terrain or sky strip.
      await turn(life.signal)
      check()
      strata = detail.clouds()
      detail = undefined
      renderer.initTexture(strata)
      observe?.('maps', { bytes: bytes.strata })
      await finish()
      check()
    }
    pass = createAtmospherePass(earth, mapWidth, loan.input, life.signal, sky, {
      cloudDepth: true,
      strata,
    })
    await pass.ready
    check()
    const ground = earthGround(coast.bits.image.data.slice(), 596)
    const worker = () => new Relief()
    cut = await createEarthRelief(
      earth,
      596,
      { earth: maps, coast, tables, strata },
      worker,
      life.signal,
      renderer,
      pass.root.material,
    )
    check()
    main.add(pass.root, cut.root)
    pass.root.renderOrder = -5
    const scene = {
      ...base,
      life,
      renderer,
      render,
      main,
      far,
      hdr,
      sky,
      display,
      refresh,
      live,
      ground,
      cut,
      pass,
    }
    view = createDisplay(scene)
    const bounded = {
      ...view,
      stage(sample, pose, allowance = grant) {
        check()
        if (document.hidden) return 'pending'
        return view.stage(sample, pose, terrainGrant(allowance))
      },
      present() {
        check()
        if (document.hidden) return null
        const result = view.present()
        check()
        return result
      },
    }
    await loan.warm(async () => {
      while (true) {
        await turn(life.signal)
        const before = performance.now()
        const ready = bounded.stage(first, start) === 'ready'
        observe?.('warmStage', {
          ms: performance.now() - before,
          ready,
          sky: live.stats().uploadBytes,
          terrain: cut.stats().upload,
        })
        if (ready) break
      }
      const before = performance.now()
      if (bounded.present()?.tick !== first.tick) throw Error('Invalid private frame')
      const submitted = performance.now()
      await finish()
      check()
      observe?.('warmDraw', { ms: submitted - before, drain: performance.now() - submitted })
    })
    check()
    await loan.commit()
    await turn(life.signal)
    check()
    opened = true
    observe?.('committed', { bytes, loan: loans.stats(), sky: live.stats(), detail: !!strata })
    check()
    await visit(scene, bounded)
  } finally {
    const start = performance.now()
    signal.removeEventListener('abort', stop)
    document.removeEventListener('visibilitychange', hide)
    canvas.removeEventListener('webglcontextlost', lost)
    monitor.retire()
    life.abort()
    strata?.dispose()
    jobs?.dispose()
    voyage?.dispose()
    display?.dispose()
    hdr?.dispose()
    sky?.dispose()
    try {
      await loans?.dispose()
    } finally {
      try {
        await finish()
      } finally {
        // The renderer owns its device and destroys it during disposal.
        if (renderer.hasInitialized()) await renderer.dispose()
      }
    }
    observe?.('closed', {
      ms: performance.now() - start,
      loan: loans?.stats(),
      slots: cut?.slots(),
      retired: view?.stats().retired,
    })
  }
}
