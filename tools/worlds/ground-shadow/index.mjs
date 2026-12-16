/* global performance */
import { projector } from './receiver.mjs'

export function createGroundDisplay(scene, createDisplay) {
  if (!scene.cut.solar?.map.depthTexture) throw Error('Missing private ground receiver')
  const base = createDisplay(scene)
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
      const start = performance.now()
      caster.project(selected, side && enabled)
      ms = performance.now() - start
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
