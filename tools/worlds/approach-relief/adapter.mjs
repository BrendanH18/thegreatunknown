import { RenderPipeline, RenderTarget, HalfFloatType, NearestFilter } from 'three/webgpu'
import { mix, texture, uniform } from 'three/tsl'
import { place } from './pose.mjs'
import { weight } from './blend.mjs'

// One private C2205 visitor per lifetime. Staging never writes either
// target sampled by the presentation pipeline, even under backpressure.
export function createApproachRelief(scene, { overlap = false, land } = {}) {
  const { renderer, hdr, frame, pass, display, render, main, far, sky, cut, refresh, live, life } =
    scene
  life.signal.throwIfAborted()
  const { width: w, height: h } = hdr
  const target = (x, y) =>
    new RenderTarget(x, y, {
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    })
  const scratch = target(2, 2)
  const smooth = target(w, h)
  const opacity = uniform(0)
  const blend = new RenderPipeline(
    renderer,
    mix(texture(smooth.texture), texture(hdr.texture), opacity),
  )
  let pending,
    selected,
    current,
    prepared,
    retired = false
  const stats = {
    held: 0,
    staged: 0,
    cancelled: 0,
    shown: 0,
    repeated: 0,
    dual: 0,
    bytes: 0,
    retired: false,
  }
  const lost = () => {
    if (!retired) life.abort()
  }
  // Three filters deliberate WebGPU destruction out of onDeviceLost.
  // This exclusive visitor ends with the renderer, including on replacement.
  if (renderer.backend.isWebGPUBackend) renderer.backend.device.lost.then(lost)
  const previous = renderer.onDeviceLost
  renderer.onDeviceLost = lost
  life.signal.addEventListener('abort', dispose, { once: true })
  function active() {
    if (retired || !pass.root || cut.stats().status === 'retired') throw Error('Retired Earth view')
    if (
      renderer.domElement.width !== w ||
      renderer.domElement.height !== h ||
      renderer.getRenderTarget()
    )
      throw Error('Invalid Earth output')
  }
  function stage(sample, eye, allowance = 1048576) {
    active()
    if (selected) throw Error('Present or cancel the selected frame first')
    if (!Number.isSafeInteger(allowance) || allowance < 0 || allowance > 1048576)
      throw RangeError('Invalid terrain budget')
    const q = place(scene, sample, eye)
    if (
      pending &&
      (q.tick !== pending.tick ||
        q.time !== pending.time ||
        q.h !== pending.h ||
        q.normal.distanceToSquared(pending.normal) !== 0 ||
        q.direction.distanceToSquared(pending.direction) !== 0 ||
        q.right.distanceToSquared(pending.right) !== 0 ||
        q.fov !== pending.fov ||
        pending.velocity.distanceToSquared(frame.observer.velocity) !== 0)
    )
      throw Error('Cancel before replacing a pending frame')
    pending ??= { ...q, velocity: frame.observer.velocity.clone() }
    frame.allowance = allowance
    pass.root.visible = false
    // The optional low pass can prepare both independent loans on the
    // same turn. Keep a finished cut fixed while the sky drains.
    const status = prepared ?? cut.update(frame)
    if (status === 'pending') {
      if (cut.root.visible) {
        render(main, scratch)
        cut.submitted()
        stats.staged++
      }
      if (!overlap) {
        stats.held++
        return 'pending'
      }
    } else {
      if (status !== 'ready' && status !== 'smooth') throw RangeError('Invalid surface ' + status)
      if (overlap) prepared = status
    }
    if (status !== 'pending' || !live.stats().ready) {
      refresh()
      const skyState = live.stats()
      if (skyState.error) throw Error(skyState.error)
      if (skyState.ready && status !== 'pending') {
        selected = { ...q, status, weight: weight(q.h) }
        prepared = pending = undefined
        return 'ready'
      }
      render(far, sky)
    }
    stats.held++
    return 'pending'
  }
  function present() {
    active()
    if (selected) {
      if (land && selected.status === 'ready') land(selected)
      pass.prepare(renderer, far, frame)
      const t = selected.weight
      if (t > 0 && t < 1) {
        cut.root.visible = false
        try {
          render(main, smooth)
        } finally {
          cut.root.visible = true
        }
        stats.dual++
      }
      render(main, hdr)
      cut.submitted()
      opacity.value = t
      current = selected
      selected = undefined
      stats.shown++
    } else if (current) stats.repeated++
    else return null
    if (current.weight > 0 && current.weight < 1) blend.render()
    else display.render()
    return current
  }
  function cancel() {
    if (pending || selected) stats.cancelled++
    prepared = pending = selected = undefined
  }
  function dispose() {
    if (retired) return
    retired = stats.retired = true
    life.signal.removeEventListener('abort', dispose)
    if (renderer.onDeviceLost === lost) renderer.onDeviceLost = previous
    prepared = pending = selected = current = undefined
    blend.dispose()
    smooth.dispose()
    scratch.dispose()
    stats.bytes = 0
  }
  // Conservative RGBA16F + depth allocation for both auxiliary targets.
  stats.bytes = (w * h + 4) * 12
  return {
    stage,
    present,
    cancel,
    dispose,
    stats: () => ({
      ...stats,
      tick: current?.tick,
      pending: pending?.tick,
      selected: selected?.tick,
    }),
  }
}
