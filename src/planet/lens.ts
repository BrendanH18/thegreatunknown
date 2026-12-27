import {
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  LinearMipMapLinearFilter,
  LinearFilter,
  Matrix3,
  NodeMaterial,
  QuadMesh,
  RedFormat,
  RenderTarget,
  RepeatWrapping,
  RGBAFormat,
  Vector2,
  Vector3,
  type WebGPURenderer,
  type Texture,
} from 'three/webgpu'
import { uniform, uv, vec2, vec4 } from 'three/tsl'
import { develop, radiance, trace } from '../../shaders/planet/lens'
import type { Random, Vec3 } from '../core/contracts'
import { width, height, limit } from '../universe/deflection'

export interface Telescope {
  observer: Readonly<Vec3> // static position relative to the hole, metres
  up: Readonly<Vec3> // inertial reference for image vertical
  pole: Readonly<Vec3> // prograde disc normal, unit
  verticalFov: number // degrees
  aimX: number // angular aim offsets in radians
  aimY: number
  time: number // elapsed source coordinate time in seconds
  exposure: number
  mode: 'disc' | 'unlit'
}

export function lensPose(rs: number) {
  const period = (64 * rs) / 299792458
  if (!(period > 0 && Number.isFinite(period))) throw RangeError('Invalid Schwarzschild radius')
  const right = new Vector3(),
    north = new Vector3(),
    N = new Vector3(),
    K = new Vector3()
  const X = new Vector3(),
    Y = new Vector3()
  const basis = uniform(new Matrix3()),
    pole = uniform(new Vector3()),
    discX = uniform(new Vector3()),
    discY = uniform(new Vector3())
  const R = uniform(0),
    scale = uniform(new Vector2()),
    aim = uniform(new Vector2()),
    clock = uniform(0),
    pixel = uniform(0),
    exposure = uniform(0),
    mode = uniform(0)
  const project = (v: Vector3, out: Vector3) => out.set(v.dot(right), v.dot(north), v.dot(N))
  function update(camera: Telescope, w: number, h: number) {
    const { observer, up, verticalFov, aimX, aimY, time } = camera
    N.copy(observer)
    const measured = N.length() / rs
    // Allow roundoff at both endpoints after rotating an SI offset.
    const distance = Math.max(2e5, Math.min(1e6, measured))
    N.normalize()
    right.copy(up).normalize().cross(N)
    K.copy(camera.pole)
    const field = distance * Math.tan((verticalFov * Math.PI) / 360)
    const x = distance * Math.tan(aimX),
      y = distance * Math.tan(aimY)
    const kind = camera.mode === 'disc' ? 0 : camera.mode === 'unlit' ? 1 : -1
    if (!(
      Math.abs(measured - distance) < 1e-9 &&
      right.lengthSq() > 1e-12 &&
      Math.abs(K.lengthSq() - 1) < 1e-10 &&
      verticalFov > 0 &&
      verticalFov < 1 &&
      field >= 0.01 &&
      Math.abs(aimX) < 0.001 &&
      Math.abs(aimY) < 0.001 &&
      Math.hypot(Math.abs(x) + (field * w) / h, Math.abs(y) + field) <
        limit * Math.sqrt(1 - 1 / distance) &&
      camera.exposure > 0 &&
      camera.exposure <= 100 &&
      Number.isFinite(time) &&
      kind >= 0
    ))
      throw RangeError('Outside telescope domain')
    right.normalize()
    north.crossVectors(N, right)
    basis.value.set(right.x, north.x, N.x, right.y, north.y, N.y, right.z, north.z, N.z)
    project(K, pole.value)
    // Inertial meridian, independent of the observer and the roll.
    X.set(1, 0, 0)
    if (Math.abs(K.x) > 0.999999) X.set(0, 1, 0)
    X.addScaledVector(K, -K.dot(X)).normalize()
    Y.crossVectors(K, X)
    project(X, discX.value)
    project(Y, discY.value)
    R.value = distance
    scale.value.set((2 * field * w) / h, -2 * field)
    aim.value.set(x, y)
    pixel.value = (2 * field) / h
    clock.value = (((time % period) / period + 1) % 1) * 64
    exposure.value = camera.exposure
    mode.value = kind
  }
  return { update, basis, pole, discX, discY, R, scale, aim, clock, pixel, exposure, mode }
}

export function lensTable(table: Float32Array) {
  if (table.length !== width * height || table[0] !== 0 || table[1023]! < 5)
    throw RangeError('Invalid v1 lens transfer')
  for (let i = 0; i < table.length; i++) {
    const value = table[i]!
    const valid =
      i < width
        ? value >= 0 && value < 4 * Math.PI && (i % 1024 === 0 || value > table[i - 1]!)
        : i < 2 * width
          ? value === 0
          : value > table[i - width]! && value <= 1
    if (!valid) throw RangeError('Invalid v1 lens sample')
  }
  return new DataTexture(table.slice(), width, height, RedFormat, FloatType)
}

// Keep the seeded draw loops independent of the interpolation.
function fillNoise(values: Float32Array, length: number, random: Random) {
  for (let k = 0; k < length; k++) values[k] = random.next() - 0.5
}
function packNoise(bytes: Uint8ClampedArray, field: Float32Array, channel: number, random: Random) {
  for (let i = 0; i < field.length; i++) {
    bytes[4 * i + channel] = 127 + field[i]! * 119
    bytes[4 * i + 2 + channel] = random.next() * 255
  }
}

// Periodic gas, turbulence and two independent star-placement channels.
function atlas(random: Random) {
  const n = 512
  const bytes = new Uint8ClampedArray(n * n * 4)
  const field = new Float32Array(n * n)
  // Reuse the largest octave's grid. Fill only the active prefix to keep
  // the seeded draw order and Float32 rounding at every lattice vertex.
  const values = new Float32Array(n * 256)
  for (let channel = 0; channel < 2; channel++) {
    field.fill(0)
    for (let f = 4; f <= 256; f *= 2) {
      const cols = f,
        rows = channel ? f : Math.min(n, 8 * f)
      fillNoise(values, rows * cols, random)
      const amplitude = Math.pow(4 / f, 0.35)
      for (let y = 0; y < n; y++) {
        const j = Math.floor((y * rows) / n)
        const v = (y * rows) / n - j
        const top = j * cols
        const bottom = ((j + 1) % rows) * cols
        for (let x = 0; x < n; x++) {
          const i = Math.floor((x * cols) / n)
          const u = (x * cols) / n - i
          const next = (i + 1) % cols
          const a = values[top + i]! * (1 - u) + values[top + next]! * u
          const b = values[bottom + i]! * (1 - u) + values[bottom + next]! * u
          const index = y * n + x
          field[index] = field[index]! + (a * (1 - v) + b * v) * amplitude
        }
      }
    }
    packNoise(bytes, field, channel, random)
  }
  const map = new DataTexture(new Uint8Array(bytes.buffer), n, n)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipMapLinearFilter
  map.magFilter = LinearFilter
  return map
}

function discSpectrum(transfer: Float32Array) {
  const pixels = new Uint16Array(transfer.length)
  for (let i = 0; i < pixels.length; i++) pixels[i] = DataUtils.toHalfFloat(transfer[i]!)
  const texture = new DataTexture(pixels, 512, 128, RGBAFormat, HalfFloatType)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const inputs = width * height * 4 + 512 * 512 * 4
// Full mip chains for the RGBA8 atlas and RGBA16F target. The cloned
// fullscreen triangle owns three xyz positions and three uv pairs.
export function lensBytes(w: number, h: number) {
  if (!(
    Number.isInteger(w) &&
    Number.isInteger(h) &&
    w >= 64 &&
    h >= 64 &&
    w <= 4096 &&
    h <= 4096 &&
    w * h <= 3840 * 2160
  ))
    throw RangeError('Lens target size')
  let bytes = 0
  for (;;) {
    bytes += 8 * w * h
    if (w === 1 && h === 1) return bytes + width * height * 4 + 1398100 + 60
    w = Math.max(1, w >> 1)
    h = Math.max(1, h >> 1)
  }
}

// W2 owns the initialized renderer. Use as an exclusive full-canvas pass.
export function createLens(
  renderer: WebGPURenderer,
  rs: number,
  table: Float32Array,
  random: Random,
  tier: 'detail' | 'compact',
  stellarField: Texture, // Borrowed linear HDR. Caller accounts for and releases it.
  transfer?: Float32Array,
) {
  if ('isWebGLBackend' in renderer.backend) {
    const gl = renderer.getContext() as WebGL2RenderingContext
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    )
      throw Error('Lens requires floating-point colour targets')
  }
  const pose = lensPose(rs)
  // Filterable on both backends without requiring float32-filterable.
  const spectrum = transfer ? discSpectrum(transfer) : undefined
  const lut = lensTable(table)
  const map = atlas(random.fork('lens/v1'))
  lut.needsUpdate = map.needsUpdate = true
  const hdr = new RenderTarget(1, 1, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipMapLinearFilter,
    depthBuffer: false,
  })
  const raw = new NodeMaterial(),
    film = new NodeMaterial()
  const quad = new QuadMesh(raw)
  // QuadMesh shares a default geometry with other renderer passes.
  quad.geometry = quad.geometry.clone()
  const xy = uv().sub(0.5).mul(pose.scale).add(pose.aim)
  const ray = trace(lut, vec2(xy), pose.R, pose.pole)
  const d = pose.basis.mul(ray.direction)
  raw.fragmentNode = vec4(
    radiance(
      ray,
      map,
      d,
      pose.discX,
      pose.discY,
      pose.clock,
      pose.mode,
      pose.pixel,
      stellarField,
      spectrum,
      'isWebGLBackend' in renderer.backend,
    ),
    1,
  )
  film.fragmentNode = vec4(develop(hdr.texture, pose.exposure, pose.mode), 1)
  raw.toneMapped =
    film.toneMapped =
    raw.depthTest =
    raw.depthWrite =
    film.depthTest =
    film.depthWrite =
      false
  const size = new Vector2()
  const stats = {
    tier,
    frames: 0,
    bytes: 0,
    peakBytes: 0,
    decoded: inputs + (transfer ? transfer.byteLength * 1.5 : 0),
    width: 0,
    height: 0,
    disposed: false,
  }
  function render(camera: Telescope) {
    if (stats.disposed || renderer.getRenderTarget()) throw Error('Lens requires the active canvas')
    renderer.getDrawingBufferSize(size)
    const factor = tier === 'detail' ? 2 : 1
    const w = size.x * factor,
      h = size.y * factor
    const bytes = lensBytes(w, h) + (transfer ? transfer.byteLength / 2 : 0)
    pose.update(camera, w, h)
    hdr.setSize(w, h)
    stats.width = w
    stats.height = h
    stats.bytes = bytes
    stats.peakBytes = Math.max(bytes, stats.peakBytes)
    try {
      renderer.setRenderTarget(hdr)
      quad.material = raw
      quad.render(renderer)
    } finally {
      renderer.setRenderTarget(null)
    }
    quad.material = film
    quad.render(renderer)
    stats.frames++
  }
  function dispose() {
    if (stats.disposed) return
    stats.disposed = true
    stats.decoded = stats.bytes = 0
    spectrum?.dispose()
    for (const resource of [quad.geometry, raw, film, hdr, map, lut]) resource.dispose()
  }
  return { render, dispose, stats: (): Readonly<typeof stats> => stats }
}
