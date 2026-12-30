import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  RedFormat,
  Vector2,
  Vector3,
} from 'three/webgpu'
import { color, mix, materialColor, positionLocal, uniform, vec2, vec3 } from 'three/tsl'
import type { Session } from '../core/contracts'
import { wholeReading } from '../core/labels'

// A display face and a strip of digits. Numeric readings steer existing
// UVs instead of repainting the atlas.
function paint(canvas: HTMLCanvasElement, primary: string, target: string, unit: string) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const scale = canvas.width / 512
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, 512, 128)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = '600 17px system-ui'
  for (const [x, labels] of [
    [10, ['REF', 'TGT', 'Pe']],
    [312, ['FUEL', 'HEAT', 'THR']],
  ] as const)
    labels.forEach((word, i) => ctx.fillText(word, x, 19 + 31 * i))
  ctx.fillText(unit, 141, 81)
  ctx.fillText('kg', 447, 19)
  ctx.fillText('%', 447, 50)
  ctx.fillText('%', 447, 81)
  ctx.font = '600 22px system-ui'
  // Leave enough room for the eleven-character Sol names. Elide longer
  // discovery names at a code point boundary instead of crushing the glyphs.
  function label(name: string) {
    const points = Array.from(name)
    return points.length > 11 ? points.slice(0, 10).join('') + '…' : name
  }
  ctx.fillText(label(primary), 63, 19, 112)
  ctx.fillText(label(target), 63, 50, 112)
  ctx.textAlign = 'center'
  ctx.font = '600 21px monospace'
  const glyphs = '0123456789- <'
  for (let i = 0; i < glyphs.length; i++) ctx.fillText(glyphs[i]!, 8 + 16 * i, 114)
  ctx.globalAlpha = 0.62
  for (let i = 0; i < 36; i++) {
    ctx.save()
    ctx.translate(242, 50)
    ctx.rotate((i * Math.PI) / 18)
    ctx.fillRect(-1, -50, 2, i % 3 === 0 ? 6 : 3)
    ctx.restore()
  }
  ctx.globalAlpha = 1
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

function selected(session: Session) {
  const body = session.flight.target?.body
  if (!body) return '—'
  const discoveries = session.journal.discoveries
  for (let i = 0; i < discoveries.length; i++) {
    const d = discoveries[i]!
    if (d.bodyId === body.id) return d.name
  }
  return body.name
}

export function instruments() {
  const positions: number[] = []
  const indices: number[] = []
  const coords: number[] = []
  function quad(x: number, y: number, w: number, h: number) {
    const n = positions.length / 3
    const z = n ? 0.8 : 0
    positions.push(x, y, z, x, y - h, z, x + w, y - h, z, x + w, y, z)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
    coords.push(0, 1, 0, 1 - h / 128, w / 512, 1 - h / 128, w / 512, 1)
  }
  quad(-242, 50, 484, 100)
  const digits = new Int8Array(18).fill(-1)
  function row(end: number, y: number, n: number) {
    for (let i = 0; i < n; i++) quad(end - (i + 1) * 14, y + 13, 14, 26)
  }
  row(-107, -31, 7)
  row(199, 31, 5)
  row(199, 0, 3)
  row(199, -31, 3)
  const uv = new Float32BufferAttribute(coords, 2)
  const geometry = new BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', uv)
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas')
  // Upload only glyph coverage. Keep the colours in the material so the
  // first Low draw can also replace every star and draw the entire seat.
  const map = new DataTexture(null, 0, 0, RedFormat)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  let mipBytes = 0
  const material = new MeshBasicNodeMaterial({ map })
  // Body-fixed attitude ball. A surface normal on the visible hemisphere
  // corresponds to the ray through that point looking down local -Z.
  const up = uniform(new Vector3())
  const p = positionLocal.xy.div(42)
  const radius = p.length()
  const level = vec3(p, p.dot(p).oneMinus().max(0).sqrt().negate()).dot(up)
  // Filter in screen space, including near the foreshortened edge of
  // the ball. Keep one crisp horizon at every orientation and scale.
  const width = level.fwidth().clamp(0.012, 0.075)
  const sky = level.smoothstep(width.negate(), width)
  const horizon = level.abs().smoothstep(0.009, width.add(0.022)).oneMinus()
  const pitch = level.abs().sub(0.5).abs().smoothstep(0.002, width.add(0.016)).oneMinus()
  const along = p.dot(vec2(up.y, up.x.negate())).abs()
  const marks = horizon.add(pitch.mul(along.smoothstep(0.19, 0.2).oneMinus()).mul(0.65))
  const ball = mix(vec3(0.16, 0.066, 0.032), vec3(0.015, 0.19, 0.39), sky)
  const wings = p.x.abs().sub(0.39).abs().sub(0.2).max(p.y.abs().sub(0.04))
  const cue = wings.min(radius.sub(0.075)).smoothstep(-0.02, 0.02).oneMinus()
  const face = mix(ball.add(marks), vec3(2, 0.73, 0.05), cue)
  const levels = uniform(new Vector2())
  const t = positionLocal.x.sub(70).div(160)
  const rail = positionLocal.y.add(11)
  const y = rail.add(15.5).abs().sub(15.5).abs()
  const amount = mix(levels.y, levels.x, rail.step(-15.5))
  const line = t.min(t.oneMinus()).min(y.oneMinus()).step(0)
  const bar = mix(vec3(0.06, 0.12, 0.17), vec3(1.7, 0.61, 0.08), amount.step(t))
  const nameColumn = positionLocal.x.add(122).abs().lessThan(64)
  const targetLabel = nameColumn.and(positionLocal.y.abs().lessThan(15))
  const value = nameColumn.and(positionLocal.y.greaterThan(15)).or(positionLocal.z.greaterThan(0))
  const ink = value.select(color(0xf4fbff), targetLabel.select(color(0xffc073), color(0x99b9cd)))
  // The atlas stores coverage. Refine its stroke transitions after
  // minification so ACES does not lift the fringe of every bright digit.
  const coverage = materialColor.r.smoothstep(0.09, 0.89)
  const text = mix(color(0x0c1e2c), ink.mul(1.65), coverage)
  // On short phones the side keys cover both sets of figures. Keep the
  // horizon and its graduations lit while the tray carries the readings.
  const legends = uniform(1)
  const show = positionLocal.x.abs().lessThan(55).select(1, legends)
  const readouts = mix(color(0x0c1e2c), mix(text, bar, line), show)
  material.colorNode = mix(face, readouts, radius.smoothstep(0.98, 1))
  const mesh = new Mesh(geometry, material)
  mesh.name = 'instruments'
  let dirty = false,
    atlasUpdates = 0,
    digitUpdates = 0
  let primary: string | undefined, target: string | undefined, unit: string | undefined
  function writeNumber(value: number | '<1', start: number, count: number) {
    const small = value === '<1'
    let n = small ? 1 : Math.abs(value)
    let sign = small || value < 0
    const prefix = small ? 12 : 10
    const overflow = !Number.isFinite(n) || n >= 10 ** (count - Number(sign))
    for (let i = 0; i < count; i++) {
      const digit = overflow ? 10 : i === 0 || n > 0 ? n % 10 : sign ? prefix : 11
      if (!n) sign = false
      n = Math.floor(n / 10)
      const slot = start + i
      if (digits[slot] === digit) continue
      dirty = true
      digits[slot] = digit
      const u = digit / 32
      const j = 4 + slot * 4
      uv.setXY(j, u + 1 / 512, 27 / 128)
      uv.setXY(j + 1, u + 1 / 512, 1 / 128)
      uv.setXY(j + 2, u + 15 / 512, 1 / 128)
      uv.setXY(j + 3, u + 15 / 512, 27 / 128)
    }
  }

  return {
    mesh,
    up: up.value,
    update(session: Session) {
      legends.value = session.trayInstruments ? 0 : 1
      const { flight } = session
      const ref = flight.primary.body
      const name = selected(session)
      const pe = flight.orbit.periapsis - ref.radius
      const distance = Math.abs(pe)
      const scale = distance < 10000 ? 1 : distance < 1e9 ? 1e3 : distance < 1e12 ? 1e6 : 1e9
      const suffix = scale === 1 ? 'm' : scale === 1e3 ? 'km' : scale === 1e6 ? 'Mm' : 'Gm'
      // Low has 1 MiB for the entire first seat draw, including the
      // surround and housing. Keep the original 2x face on larger presets.
      const width = session.settings.preset === 'low' ? 768 : 1024
      const resize = canvas && canvas.width !== width
      if (primary !== ref.name || target !== name || unit !== suffix || resize) {
        if (resize) {
          if (atlasUpdates) map.dispose()
          canvas.width = width
          canvas.height = width / 4
          map.image = { width, height: canvas.height, data: new Uint8Array(width * canvas.height) }
          mipBytes = 0
          for (let w: number = width; w; w >>= 1) mipBytes += w * Math.max(1, w >> 2)
        }
        primary = ref.name
        target = name
        unit = suffix
        if (canvas) {
          const rgba = paint(canvas, primary, target, unit)
          const data = map.image.data!
          for (let y = 0; y < canvas.height; y++) {
            const row = (canvas.height - 1 - y) * width
            for (let x = 0; x < width; x++) data[row + x] = rgba[(y * width + x) * 4 + 3]!
          }
        }
        map.needsUpdate = true
        atlasUpdates++
      }
      dirty = false
      const throttle = flight.ship.fuel > 0 ? flight.controls.throttle : 0
      levels.value.set(flight.ship.heat, throttle)
      writeNumber(Math.round(pe / scale), 0, 7)
      writeNumber(wholeReading(flight.ship.fuel), 7, 5)
      writeNumber(Math.round(100 * flight.ship.heat), 12, 3)
      writeNumber(wholeReading(100 * throttle), 15, 3)
      if (dirty) {
        digitUpdates++
        uv.needsUpdate = true
      }
    },
    stats: () => ({
      cockpitSideReadings: Boolean(legends.value),
      atlasUpdates,
      digitUpdates,
      ...(canvas && {
        cockpitTextureBytes: mipBytes,
        cockpitCanvasBytes: canvas.width * canvas.height * 4,
      }),
    }),
    dispose() {
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
