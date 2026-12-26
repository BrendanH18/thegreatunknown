import { createVehicle } from '../../../src/render/surfaceVehicle'
import { output, vec4 } from 'three/tsl'
import { createGateRelief as createLowRelief } from '../../worlds/gate-relief/index.mjs'
import { place } from '../../worlds/approach-relief/pose.mjs'
import { grant, terrainGrant } from '../return-optics/budget'
import { skiffEye } from './eye'
import { skiffEye as initialEye } from '../entry-camera/eye'
export { skiffEye }

// Supply once, at returnOptics construction. Its first frozen sample always
// opens in chase. Subsequent ordinary W5 eyes request the unoccupied view.
export function createSkiffDisplay(scene, relief = createLowRelief) {
  const { main, frame, life, hdr, render, cut, pass, live } = scene
  const { camera, observer } = frame
  const view = relief(scene)
  const primary = { frame: frame.primary, body: scene.earth }
  const sources = [{ frame: frame.source, body: scene.sun }]
  const settings = { preset: 'low', reducedMotion: !!scene.reducedMotion }
  let root, hull, trim
  const craft = createVehicle(main, (group, body, detail, frame) => {
    root = group
    hull = body
    trim = detail
    // W5 exposes its linear terrain at 6x. Match the ship's ordinary
    // daylight exposure in the same target, retaining specular contrast.
    const scale = 1 / scene.renderer.toneMappingExposure
    body.material.outputNode = output.mul(vec4(scale, scale, scale, 1))
    frame.material.color.multiplyScalar(scale)
    const flame = group.children[3].children[0].material
    flame.colorNode = flame.colorNode.mul(scale)
  })
  let uploads = 0,
    current,
    pending,
    selected,
    disposed = false
  const aspect = hdr.width / hdr.height
  function update(s) {
    const flight = {
      ship: s.ship,
      controls: s.controls,
      time: s.time,
      density: s.air.density,
      primary,
      sources,
    }
    craft.update(
      { flight, settings, view: 'chase' },
      observer,
      (hdr.height * camera.projectionMatrix.elements[5]) / 2,
      s.air.pressurePa,
    )
  }
  function stage(s, eye, allowance = grant) {
    if (disposed || selected) throw Error('Inactive or already selected')
    if (!Number.isSafeInteger(allowance) || allowance < 0 || allowance > grant)
      throw RangeError('Invalid grant')
    const pose = current ? eye : initialEye(s, aspect)
    const side = pose.skiff
    if (pending && (pending.sample !== s || side !== pending.side))
      throw Error('Cancel the pending chase first')
    if (!pending) {
      const { air, controls, ship } = s
      const gas = scene.earth.atmosphere
      if (!(
        Number.isFinite(air.density) &&
        air.density >= 0 &&
        Number.isFinite(air.pressurePa) &&
        air.pressurePa >= 0 &&
        Math.abs(air.pressurePa - (air.density * gas.pressure) / gas.density) < 1e-6 &&
        (air.density === 0 || air.bodyId === 'earth') &&
        Number.isFinite(ship.fuel) &&
        ship.fuel >= 0 &&
        ship.fuel === s.fuel &&
        controls.throttle === s.throttle &&
        s.throttle >= 0 &&
        s.throttle <= 1
      ))
        throw RangeError('Invalid committed propulsion')
      pending = { sample: s, side }
    }
    // Before publication hdr is private. Upload the two unindexed meshes
    // on exclusive turns. Neither may share a turn with a sky strip or cut.
    if (uploads < 2 || !live.stats().ready) {
      place(scene, s, pose)
      // C2502 passes its full terrain allowance (one MiB less its draw
      // reserve) while opening. Skip preparation under backpressure.
      if (allowance < terrainGrant(grant)) return 'pending'
      if (uploads < 2) {
        update(s)
        hull.visible = uploads === 0
        trim.visible = uploads === 1
        pass.root.visible = cut.root.visible = false
        try {
          render(main, hdr)
          uploads++
        } finally {
          hull.visible = trim.visible = true
          root.visible = false
        }
      } else {
        scene.refresh()
        if (live.stats().error) throw Error(live.stats().error)
        render(scene.far, scene.sky)
      }
      return 'pending'
    }
    const result = view.stage(s, pose, allowance)
    if (result === 'ready') {
      update(s)
      root.visible = false
      selected = pending
      pending = undefined
    }
    return result
  }
  function present() {
    if (!selected) return view.present()
    // The exact same object and logarithmic depth test participate in
    // both main targets. Never include the vehicle in 2x2 staging draws.
    root.visible = !!selected.side
    try {
      const shown = view.present()
      current = { side: selected.side, tick: shown.tick, ...craft.stats() }
      selected = undefined
      return shown
    } finally {
      root.visible = false
    }
  }
  function cancel() {
    pending = selected = undefined
    view.cancel()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    life.signal.removeEventListener('abort', dispose)
    pending = selected = current = undefined
    craft.dispose()
    view.dispose()
  }
  life.signal.addEventListener('abort', dispose, { once: true })
  return {
    ...view,
    stage,
    present,
    cancel,
    dispose,
    stats: () => ({ ...view.stats(), uploads, craft: current && { ...current } }),
  }
}
