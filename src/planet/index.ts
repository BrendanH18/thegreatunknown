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
import type { EarthMaps, JobPool, MappedWorldFactory, Random, Surface } from '../core/contracts'
import { earth, limb } from '../../shaders/planet/earth'
import { cloudMotion } from '../../shaders/planet/cloudMotion'
import { validEarthMaps } from './earthMaps'
import { orbitDetail, orbitTextures } from './earthBake'
import { earthVisibility } from './earthVisibility'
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

type Factory = MappedWorldFactory<Object3D, Texture>
export const createWorldFactory: (
  jobs: JobPool,
  random: Random,
) => Factory & Pick<ReturnType<typeof orbitDetail>, 'interactive'> = () => {
  const detail = orbitDetail()
  const make: Factory = (...args) => createWorld(detail, ...args)
  return Object.assign(make, { interactive: detail.interactive })
}

function createWorld(
  detail: ReturnType<typeof orbitDetail>,
  ...[body, settings, supplied, resolution]: Parameters<Factory>
): ReturnType<Factory> {
  const radius = body.radius
  const compact = settings.preset === 'low' || settings.preset === 'medium'
  if (body.id !== 'earth') {
    // A019 supplies maps only to Earth. Drain an accidental rejection too.
    void supplied?.catch(() => {})
    return orbital(body, compact)
  }
  const tail = resolution === 'mip-tail'
  if (tail && (!compact || !supplied)) throw new RangeError('Missing compact Earth mip tail')
  const root = new Group()
  const width = tail ? 1024 : compact ? 4096 : 8192
  const segments = tail ? 128 : compact ? 256 : 512
  const geometry = new SphereGeometry(1, segments, segments / 2)
  const eye = uniform(new Vector3(2, 0, 0))
  const sun = uniform(new Vector3(1, 0, 0))
  const motion = cloudMotion(radius)
  const plain = new MeshBasicNodeMaterial()
  const baseColor = color(body.color)
  const lambert = dot(normalize(positionLocal), sun).max(0)
  plain.colorNode = baseColor.mul(mix(0.035, 1, lambert))
  // Three applies geometry groups only to array materials. Use one slot
  // for every run on a shell and keep full-sphere draws as single materials.
  type Shell = MeshBasicNodeMaterial | [MeshBasicNodeMaterial]
  const land: [MeshBasicNodeMaterial] = [plain]
  const globe = new Mesh<SphereGeometry, Shell>(geometry, plain)
  globe.scale.setScalar(radius)
  root.add(globe)
  let status = 'loading'
  const owned: Texture[] = []
  const controller = new AbortController()
  const { signal } = controller
  function releaseMaps() {
    controller.abort()
    for (const map of owned) map.dispose()
    owned.length = 0
  }

  const top = body.atmosphere?.top ?? 90000
  const air: [MeshBasicNodeMaterial] = [limb(eye, sun, radius, top)]
  const sky = new Mesh<SphereGeometry, Shell>(geometry, air[0])
  const clip = earthVisibility(geometry, 1 + top / radius)
  sky.scale.setScalar(radius + top)
  root.add(sky)
  async function prepare(pending: Promise<Texture>) {
    const map = await pending
    if (signal.aborted) map.dispose()
    else {
      map.wrapS = RepeatWrapping
      map.anisotropy = compact ? 1 : 4
      owned.push(map)
    }
    return map
  }
  async function loadOwned(): Promise<EarthMaps<Texture>> {
    const loader = new TextureLoader().setPath(base)
    const [day, lights, cloud] = await Promise.all([
      prepare(loader.loadAsync('day-' + width + '.webp')),
      prepare(night(width, signal)),
      prepare(loader.loadAsync('cloud.webp')),
    ])
    if (!signal.aborted) day.colorSpace = SRGBColorSpace
    return { day, lights, cloud }
  }
  const borrow = supplied !== undefined
  let refine: (() => void) | undefined
  const amount = uniform(0)
  let started: number | undefined
  void (borrow ? supplied : loadOwned())
    .then((maps) => {
      if (signal.aborted) return
      if (borrow && !validEarthMaps(maps, width)) throw new Error('Invalid Earth maps')
      const { day, lights, cloud } = maps
      const optics = borrow && !tail ? orbitTextures() : undefined
      const tables = optics ? { ...optics.tables, amount } : undefined
      if (optics) {
        owned.push(...optics.maps)
        air[0].dispose()
        sky.material = air[0] = limb(eye, sun, radius, top, tables)
        refine = () => {
          const bake = detail.current()
          if (!bake) return
          optics.fill(bake)
          refine = undefined
          started = performance.now()
        }
      }
      globe.material = land[0] = earth(eye, sun, radius, day, lights, cloud, motion, tables)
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
    update(camera, direction, time) {
      globe.material = land[0]
      sky.material = air[0]
      refine?.()
      if (started !== undefined && amount.value < 1) {
        amount.value = Math.min(1, (performance.now() - started) / 850)
        if (amount.value === 1) {
          performance.clearMarks('earth-detail')
          performance.mark('earth-detail', { detail: 'baked' })
        }
      }
      motion.update(time)
      eye.value.copy(camera).multiplyScalar(1 / radius)
      sun.value.copy(direction).normalize()
    },
    clip(sides) {
      if (clip(eye.value, sides)) {
        globe.material = land
        sky.material = air
      }
    },
    stats: () => ({
      status,
      detail: amount.value,
      maps: status === 'ready' ? (started === undefined ? 3 : 6) : owned.length,
      reservedMaps: refine ? 3 : 0,
      segments,
      altitude: (eye.value.length() - 1) * radius,
      opticalTables: status === 'ready' && (!!refine || started !== undefined),
    }),
    dispose() {
      if (status === 'disposed') return
      status = 'disposed'
      refine = undefined
      root.removeFromParent()
      air[0].dispose()
      land[0].dispose()
      // A retained visual must not keep the texture nodes alive.
      sky.material = globe.material = air[0] = land[0] = plain
      root.clear()
      geometry.dispose()
      releaseMaps()
    },
  }
}
