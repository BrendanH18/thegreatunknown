/* global performance */
import { createSkiffDisplay } from '../../flight/return-skiff/index.mjs'
import { projector } from './receiver.mjs'
export { skiffEye } from '../../flight/return-skiff/index.mjs'

// Supply to C2502 once. C2702 owns the craft, first chase, camera and
// stage protocol. Only a ready frame can publish a new mask or disable it.
export function createSolarDisplay(scene) {
  if (!scene.cut.solar) throw Error('Missing private solar receiver')
  const base = createSkiffDisplay(scene)
  const caster = projector(scene, scene.main.getObjectByName('survey craft'))
  let first = true,
    selected,
    side,
    enabled = true,
    ms = 0
  function stage(s, eye, grant) {
    const status = base.stage(s, eye, grant)
    if (status === 'ready') {
      selected = s
      side = first || !!eye.skiff
    }
    return status
  }
  function present() {
    if (selected) {
      const t = performance.now()
      caster.project(selected, side && enabled)
      ms = performance.now() - t
    }
    const shown = base.present()
    if (shown) {
      first = false
      selected = undefined
    }
    return shown
  }
  function cancel() {
    selected = undefined
    base.cancel()
  }
  function dispose() {
    scene.life.signal.removeEventListener('abort', dispose)
    selected = undefined
    caster.dispose()
    base.dispose()
  }
  scene.life.signal.addEventListener('abort', dispose, { once: true })
  return {
    ...base,
    stage,
    present,
    cancel,
    dispose,
    shadow(value) {
      enabled = value
    },
    stats: () => ({ ...base.stats(), solar: { ...caster.stats, ms } }),
  }
}
