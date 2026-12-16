import {
  ACESFilmicToneMapping,
  DataTexture,
  DataUtils,
  Euler,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  Scene,
} from 'three/webgpu'
import { nebulaMaterials } from '../../shaders/planet/nebula'
import { createRandom } from '../core/random'
import { createNebulaWindow } from '../universe/nebulaWindow'
import { targets, type OpenInstrument } from './contracts'
import { station, starlight } from './nebulaField'

export const open: OpenInstrument = async ({ renderer, target, proof, voyage, check, signal }) => {
  check()
  if (
    target.key !== 'nebula' ||
    target.id !== targets[1].id ||
    target.seed !== targets[1].seed ||
    !proof ||
    !('cloud' in proof) ||
    proof.row.id !== target.id ||
    proof.time !== 0 ||
    proof.arrival !== null ||
    proof.progression ||
    proof.row.kind !== 'nebula' ||
    proof.row.mode !== 'sandbox' ||
    proof.row.seed !== target.seed ||
    voyage.authority.mode !== 'sandbox' ||
    voyage.authority.seed !== target.seed ||
    proof.cloud.id !== target.id ||
    proof.cloud.seed !== target.seed ||
    !proof.cloud.sourceId ||
    proof.cloud.sourceId !== proof.row.sourceId
  )
    throw Error('Expected the selected ionized shell')
  const { cloud } = proof
  const frame = station(cloud)
  const gas = createNebulaWindow(voyage)
  const packet = await gas.request(frame.eye, signal).finally(gas.dispose)
  check()
  const source = packet.sources.find((s) => s.id === cloud.id)
  if (
    !source ||
    source.sourceId !== cloud.sourceId ||
    source.seed !== cloud.seed ||
    source.emissivity !== cloud.emissivity ||
    source.radius !== cloud.radius
  )
    throw Error('Inconsistent gas packet')
  const sample = await voyage.sample(packet.eye, cloud.id, signal)
  check()
  const light = starlight(packet, sample, cloud)
  const data = new Uint16Array(packet.data.length)
  for (let i = 0; i < data.length; i++) data[i] = DataUtils.toHalfFloat(packet.data[i]!)
  const rng = createRandom(target.seed).fork(cloud.id + '/filaments')
  const field = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < field.length; i++) field[i] = rng.uint32() & 255
  const sky = new DataTexture(data, packet.width, packet.height, RGBAFormat, HalfFloatType)
  const noise = new DataTexture(field, 256, 256)
  noise.wrapT = RepeatWrapping
  for (const map of [sky, noise]) {
    map.wrapS = RepeatWrapping
    map.minFilter = map.magFilter = LinearFilter
    map.needsUpdate = true
  }
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const aim = new Euler(0, 0, 0, 'YXZ')
  // The fixed roll composes the ridge on a diagonal. Pan about screen
  // axes after that roll so horizontal and vertical input stay independent.
  const home = frame.orientation.multiply(new Quaternion().setFromEuler(new Euler(0, 0, -0.38)))
  const plane = new PlaneGeometry(2, 2)
  const points = new InstancedBufferGeometry()
  points.setIndex(plane.index)
  points.setAttribute('position', plane.attributes.position!)
  points.setAttribute('uv', plane.attributes.uv!)
  points.setAttribute('nebulaRay', new InstancedBufferAttribute(light.rays, 4))
  points.setAttribute('nebulaTint', new InstancedBufferAttribute(light.colours, 3))
  points.instanceCount = light.count
  const optics = nebulaMaterials(sky, noise, frame, 1 / (cloud.emissivity * cloud.radius * 1e6))
  const shell = new Mesh(plane, optics.gas)
  const stars = new Mesh(points, optics.stars)
  shell.frustumCulled = stars.frustumCulled = false
  scene.add(shell, stars)
  let closed = false
  function dispose() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', dispose)
    scene.clear()
    plane.dispose()
    points.dispose()
    optics.gas.dispose()
    optics.stars.dispose()
    sky.dispose()
    noise.dispose()
  }
  signal.addEventListener('abort', dispose, { once: true })
  return {
    caption: 'B star · Modelled filaments · Hα and Hβ in enhanced colour',
    alternateLabel: 'Dust map',
    alternateCaption: 'V-band extinction · brighter dust blocks more starlight',
    dispose,
    draw({ x, y, zoom, alternate }) {
      check()
      if (closed) throw Error('Retired nebula')
      const { width, height } = renderer.domElement
      camera.aspect = width / height
      camera.fov = (360 / Math.PI) * Math.atan(0.8 / Math.sqrt(camera.aspect) / zoom)
      camera.quaternion.setFromEuler(aim.set(y * 0.82, -x * 1.08, 0)).premultiply(home)
      camera.updateProjectionMatrix()
      optics.pixel.value.set(2 / width, 2 / height)
      optics.alternate.value = Number(alternate)
      const { toneMapping, toneMappingExposure } = renderer
      try {
        renderer.toneMapping = ACESFilmicToneMapping
        renderer.toneMappingExposure = 1
        renderer.render(scene, camera)
      } finally {
        renderer.toneMapping = toneMapping
        renderer.toneMappingExposure = toneMappingExposure
      }
    },
  }
}
