import {
  DataTexture,
  Group,
  LinearFilter,
  LinearMipMapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  RedFormat,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three/webgpu'
import { color, dot, mix, normalize, positionLocal, uniform } from 'three/tsl'
import type { CreateWorldFactory, Surface } from '../core/contracts'
import { earth, limb } from '../../shaders/planet/earth'
import { orbital } from './orbital'

// M2 uses the same mean sphere for rendering and surface events.
export const surface: Surface = { height: () => 0 }

const base = '/worlds/earth/'

// Preserve sparse point sources without JPEG ringing. R8 saves 96 MiB
// before mipmaps compared with expanding the night map to RGBA.
async function night(width: number, signal: AbortSignal) {
  const response = await fetch(base + 'lights-' + width + '.bin', { signal })
  if (!response.ok || !response.body) throw new Error('Missing Black Marble')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (bytes.length !== (width * width) / 2) throw new Error('Incorrect Black Marble size')
  const map = new DataTexture(bytes, width, width / 2, RedFormat)
  map.flipY = true
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipMapLinearFilter
  map.needsUpdate = true
  return map
}

export const createWorldFactory: CreateWorldFactory<Object3D> = () => (body, settings) => {
  const radius = body.radius
  const compact = settings.preset === 'low' || settings.preset === 'medium'
  if (body.id !== 'earth') return orbital(body, compact)
  const root = new Group()
  const width = compact ? 4096 : 8192
  const segments = compact ? 256 : 512
  const geometry = new SphereGeometry(1, segments, segments / 2)
  const eye = uniform(new Vector3(2, 0, 0))
  const sun = uniform(new Vector3(1, 0, 0))
  const plain = new MeshBasicNodeMaterial()
  const baseColor = color(body.color)
  const lambert = dot(normalize(positionLocal), sun).max(0)
  plain.colorNode = baseColor.mul(mix(0.035, 1, lambert))
  const globe = new Mesh(geometry, plain)
  globe.scale.setScalar(radius)
  root.add(globe)
  let status = 'loading'
  const maps: Texture[] = []
  const controller = new AbortController()
  const { signal } = controller
  function releaseMaps() {
    controller.abort()
    for (const map of maps) map.dispose()
    maps.length = 0
  }

  const top = body.atmosphere?.top ?? 90000
  const atmosphere = limb(eye, sun, radius, top)
  const sky = new Mesh(geometry, atmosphere)
  sky.scale.setScalar(radius + top)
  root.add(sky)
  const loader = new TextureLoader().setPath(base)
  const prepare = async (pending: Promise<Texture>) => {
    const map = await pending
    if (signal.aborted) map.dispose()
    else {
      map.wrapS = RepeatWrapping
      map.anisotropy = compact ? 1 : 4
      maps.push(map)
    }
    return map
  }
  void Promise.all([
    prepare(loader.loadAsync('day-' + width + '.webp')),
    prepare(night(width, signal)),
    prepare(loader.loadAsync('cloud.webp')),
  ])
    .then(([day, lights, cloud]) => {
      if (signal.aborted) return
      day.colorSpace = SRGBColorSpace
      globe.material = earth(eye, sun, radius, day, lights, cloud)
      plain.dispose()
      status = 'ready'
    })
    .catch(() => {
      if (signal.aborted) return
      status = 'failed'
      releaseMaps()
    })
  return {
    root,
    update(camera, direction) {
      eye.value.copy(camera).multiplyScalar(1 / radius)
      sun.value.copy(direction).normalize()
    },
    stats: () => ({
      status,
      maps: maps.length,
      segments,
      altitude: (eye.value.length() - 1) * radius,
    }),
    dispose() {
      if (status === 'disposed') return
      status = 'disposed'
      root.removeFromParent()
      atmosphere.dispose()
      globe.material.dispose()
      root.clear()
      geometry.dispose()
      releaseMaps()
    },
  }
}
