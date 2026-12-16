import { NoToneMapping, Vector3 } from 'three/webgpu'
import { readExact } from '../core/images/encoded'
import { createTelescope, slewLimits, type TelescopeView } from '../render/telescope'
import { targets, type OpenInstrument, type View } from './contracts'
import { discTransfer } from './holeTransfer'

export function framing(lightTime: number) {
  const limits = { maxSpan: 0, aimRadius: 0 }
  const frame: TelescopeView = { x: 0, y: 0, span: 0 }
  return (aspect: number, view: Readonly<View>) => {
    const { x, y, zoom } = view
    const maxSpan = slewLimits(aspect, 0.1, limits).maxSpan
    frame.span = Math.min(11.8 / Math.min(1, aspect), maxSpan) / zoom
    const radius = slewLimits(aspect, frame.span, limits).aimRadius
    const pan = Math.min(4.8, (radius * 0.999) / Math.max(1, Math.hypot(x, y)))
    frame.x = x * pan
    frame.y = y * pan
    frame.grade = view.alternate ? 'deep' : 'illustration'
    frame.seconds = view.seconds * 2 * lightTime
    return frame
  }
}

export const open: OpenInstrument = async ({ target, renderer, proof, voyage, signal, check }) => {
  check()
  const { id, seed } = targets[0]
  if (
    target.key !== 'hole' ||
    target.id !== id ||
    target.seed !== seed ||
    proof?.display !== 'telescope' ||
    proof.row.id !== id ||
    proof.row.seed !== seed ||
    proof.row.mode !== 'sandbox' ||
    proof.time !== 0 ||
    proof.arrival !== null ||
    proof.progression !== false ||
    !proof.route.observation ||
    !proof.route.arrival ||
    proof.route.blocked
  )
    throw RangeError('Expected a verified black hole station')

  const response = await fetch('/v1.r32f', { signal, redirect: 'error', mode: 'same-origin' })
  if (!response.ok || !response.body || signal.aborted) {
    void response.body?.cancel().catch(() => {})
    check()
    throw Error('Missing deflection table')
  }
  check()
  const bytes = await readExact(response.body, 2113536)
  check()
  // Orient the illustrative sheet relative to the verified equatorial eye.
  // Never move the observer to get the composition.
  const eye = new Vector3().copy(proof.route.observation.state.position).normalize()
  const pole = new Vector3(0, 0, 1)
    .applyAxisAngle(eye, -0.19)
    .addScaledVector(eye, Math.tan(0.22))
    .normalize()
  const transfer = await discTransfer(signal)
  check()
  const pass = createTelescope(
    renderer,
    voyage,
    seed,
    new Float32Array(bytes.buffer),
    pole,
    signal,
    transfer,
  )
  try {
    const station = await pass.prepare(id, 0, 'compact', signal)
    check()
    if (JSON.stringify(station.route) !== JSON.stringify(proof.route))
      throw Error('Mismatched station')
    const frame = framing(station.route.profile.schwarzschildRadius / 299792458)
    return {
      caption: transfer
        ? 'Model · Slow-motion disc with Doppler beaming · 1× gain'
        : 'Model · Beamed disc with approximate colours · 1× gain',
      alternateLabel: 'Dark sky',
      alternateCaption: 'Unlit hole · Lensed starlight at 64× gain',
      moving: true,
      draw(view) {
        check()
        const { toneMapping, toneMappingExposure, domElement } = renderer
        try {
          renderer.toneMapping = NoToneMapping
          renderer.toneMappingExposure = 1
          pass.draw(station, frame(domElement.width / domElement.height, view))
        } finally {
          renderer.toneMapping = toneMapping
          renderer.toneMappingExposure = toneMappingExposure
        }
      },
      dispose: pass.dispose,
    }
  } catch (error) {
    pass.dispose()
    throw error
  }
}
