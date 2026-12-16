/* global performance */
import {
  DepthTexture,
  FloatType,
  NearestFilter,
  NodeMaterial,
  QuadMesh,
  RedFormat,
  RenderTarget,
} from 'three/webgpu'
import { texture, screenUV, vec4 } from 'three/tsl'
import { createGroundDisplay } from '../ground-shadow/index.mjs'

export function createPlumeDisplay(scene, createDisplay) {
  const { renderer, hdr, life, main, render, frame } = scene
  const { width, height } = hdr
  const saved = new RenderTarget(width, height, {
    type: FloatType,
    format: RedFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  })
  const quad = new QuadMesh(new NodeMaterial())
  quad.name = 'plume depth snapshot'
  quad.geometry = quad.geometry.clone()
  quad.material.depthWrite = quad.material.depthTest = false
  const depth = texture(hdr.depthTexture, screenUV)
  quad.material.fragmentNode = vec4(depth.r, 0, 0, 1)
  const stats = { passes: 0, bytes: width * height * 4, ms: 0, retired: false }
  let presenting = false
  // Pass a scene-local draw callback down to the existing C3205 visitor.
  // The visitor alone selects the HDR or smooth target and camera.
  const base = createGroundDisplay({ ...scene, render: draw }, createDisplay)
  const root = main.getObjectByName('survey craft'),
    jets = root.children[3]
  const material = jets.children[0].material
  material.userData.opaque = saved.texture
  function draw(group, target) {
    if (group !== main) return render(group, target)
    const active = presenting && root.visible && jets.visible && jets.children.some(visible)
    // The blend's smooth target normally has an implicit depth buffer.
    // Request a readable one instead before its very first bind.
    if (presenting && !target.depthTexture) target.depthTexture = new DepthTexture(width, height)
    const was = jets.visible
    jets.visible = false
    try {
      render(group, target)
    } finally {
      jets.visible = was
    }
    if (!active) return
    if (!target.depthTexture || target.width !== width || target.height !== height)
      throw Error('Invalid plume depth')
    const start = performance.now(),
      clear = renderer.autoClear
    try {
      depth.value = target.depthTexture
      renderer.setRenderTarget(saved)
      quad.render(renderer)
      renderer.setRenderTarget(target)
      renderer.autoClear = false
      renderer.render(jets, frame.camera)
      stats.passes += 2
      stats.ms += performance.now() - start
    } finally {
      renderer.autoClear = clear
      renderer.setRenderTarget(null)
    }
  }
  function visible(m) {
    return m.visible
  }
  function present() {
    stats.ms = 0
    presenting = true
    try {
      return base.present()
    } finally {
      presenting = false
    }
  }
  function dispose() {
    if (stats.retired) return
    stats.retired = true
    life.signal.removeEventListener('abort', dispose)
    delete material.userData.opaque
    depth.value = null
    quad.material.dispose()
    quad.geometry.dispose()
    saved.dispose()
    stats.bytes = 0
    base.dispose()
  }
  life.signal.addEventListener('abort', dispose, { once: true })
  return { ...base, present, dispose, stats: () => ({ ...base.stats(), plume: { ...stats } }) }
}
