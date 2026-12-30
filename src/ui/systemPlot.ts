import type { Vec3 } from '../core/contracts'
import { brush, type ChartSurface } from './chartSurface'
import { measure } from './readings'
import { type Projection, trace, type ellipse } from './systemGeometry'

export class Marker {
  private readonly position = { x: NaN, y: NaN, z: NaN }
  x = 0
  y = 0
  catalogueName = ''
  name = ''
  label = ''
  caption = ''
  compact = ''
  search: string[] = []
  star = false
  index = 0
  radius = 0
  distance = ''
  color = ''
  visible = false
  left = 0
  right = 0
  top = 0
  path?: ReturnType<typeof ellipse>
  parent?: Marker

  constructor(
    readonly id: string,
    readonly tint = 0,
  ) {
    this.color = '#' + tint.toString(16).padStart(6, '0')
  }

  // Remember parent-relative metres, independent of projected x/y. Even
  // motion perpendicular to the ecliptic changes the distance readouts.
  moved({ x, y, z }: Vec3) {
    const p = this.position
    if (p.x === x && p.y === y && p.z === z) return false
    p.x = x
    p.y = y
    p.z = z
    return true
  }
}

export function plot(surface: ChartSurface, view: Projection) {
  const { canvas } = surface
  const g = canvas.getContext('2d')!
  const labels: Marker[] = []
  const ice = '#bdd5ed'
  let accent = ''
  const { line, circle } = brush(g)

  function grid() {
    const { width, height, scale } = view
    const step = Math.min(135, width * 0.27) / scale
    const base = 10 ** Math.floor(Math.log10(step))
    const metres = base * (step >= base * 5 ? 5 : step >= base * 2 ? 2 : 1)
    const bar = metres * scale
    const gap = bar < 60 ? bar * 2 : bar
    g.strokeStyle = '#92c4eb40'
    for (let x = (width / 2 - view.x * scale) % gap; x < width; x += gap) {
      for (let y = (height / 2 + view.y * scale) % gap; y < height; y += gap) {
        line(x - 2, y, x + 2, y)
        line(x, y - 2, x, y + 2)
      }
    }
    const value = metres >= 1e12 ? metres / 1e12 + ' Tm' : measure(metres).replace(/\.0+ /, ' ')
    return { bar, value }
  }

  function ruler(bar: number, value: string) {
    const y = view.height - 16
    const width = view.width
    g.fillStyle = '#07111ff0'
    g.fillRect(10, y - 28, Math.max(bar + 16, 96), 34)
    g.fillRect(width - 104, y - 16, 100, 24)
    g.fillStyle = g.strokeStyle = ice
    g.font = '12px system-ui'
    g.fillText(value, 18, y - 9)
    line(18, y, 18 + bar, y)
    line(18, y - 4, 18, y + 2)
    line(18 + bar, y - 4, 18 + bar, y + 2)
    g.fillText('+Y ↑    +X →', width - 98, y)
    const description = value + ' per scale bar'
    if (canvas.ariaDescription !== description) canvas.ariaDescription = description
  }

  function draw(markers: Marker[], ship: Marker, target: Marker | undefined, safe: boolean) {
    const { width, height, scale } = view
    const { dpr } = surface
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, width, height)
    accent = safe ? '#ffeb80' : '#87f3e3'
    const { bar, value } = grid()
    let limbs = false
    for (const m of markers) {
      const r = m.radius * scale
      if (
        r >= 13 &&
        r <= 8 * width &&
        m.x + r >= 0 &&
        m.y + r >= 0 &&
        m.x - r <= width &&
        m.y - r <= height
      ) {
        limbs = true
        circle(m.x, m.y, r)
        g.fillStyle = m.color + '42'
        g.fill()
        g.strokeStyle = m.color
        g.lineWidth = 2
        g.stroke()
        g.lineWidth = 1
      }
      if (m.path && m.parent) {
        g.strokeStyle =
          m.path.a * scale > 4 * width
            ? '#58778f99'
            : m === target
              ? accent
              : safe
                ? '#8bbbc9'
                : '#58778f'
        trace(g, view, m.parent, m.path)
      }
    }
    ruler(bar, value)

    labels.length = 0
    for (const m of markers) {
      m.visible =
        m.x >= 0 &&
        m.x <= width &&
        m.y >= 0 &&
        m.y <= height &&
        (m === target || !m.path || m.path.a * scale >= 12)
      if (!m.visible) continue
      const r = (m.star ? 11 : m.parent?.parent ? 4 : 7) * (height < 215 ? 0.75 : 1)
      circle(m.x, m.y, r)
      g.shadowColor = m.color
      g.shadowBlur = m.star ? 26 : 6
      g.fillStyle = m.color
      g.fill()
      g.shadowBlur = 0
      g.strokeStyle = '#eef7ffbf'
      g.stroke()
    }
    if (target?.visible) {
      const { x, y } = target
      g.strokeStyle = accent
      g.lineWidth = 2
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          line(x + dx * 9, y + dy * 15, x + dx * 15, y + dy * 15)
          line(x + dx * 15, y + dy * 9, x + dx * 15, y + dy * 15)
        }
      g.lineWidth = 1
    }

    // Keep the exact ship point and give co-located labels separate leaders.
    ship.visible = ship.x >= 0 && ship.x <= width && ship.y >= 0 && ship.y <= height
    if (ship.visible) {
      g.beginPath()
      g.moveTo(ship.x, ship.y - 8)
      g.lineTo(ship.x + 6, ship.y + 6)
      g.lineTo(ship.x, ship.y + 3)
      g.lineTo(ship.x - 6, ship.y + 6)
      g.closePath()
      g.fillStyle = 'white'
      g.strokeStyle = '#04101e'
      g.fill()
      g.stroke()
    }

    function label(m: Marker, color: string) {
      if (!m.visible) return
      let text = m.caption || m.name
      let w = g.measureText(text).width + 10
      // On a phone, keep the selected label beside its marker even if the
      // usual leader and full name cannot fit on either side of the point.
      if (m === target && w + 10 > Math.max(m.x, width - m.x)) {
        text = m.compact
        w = g.measureText(text).width + 10
      }
      const side = m.parent && m.x < m.parent.x ? -1 : 1
      const up = m.parent && m.y > m.parent.y ? 24 : -24
      for (const dy of [up, -up, 0, 2 * up, -2 * up])
        for (const dx of [side, -side]) {
          const room = dx === 1 ? width - m.x : m.x
          const gap = m === target && dy ? Math.min(24, room - w - 2) : 24
          if (gap < 8) continue
          const left = m.x + (dx === 1 ? gap : -gap - w)
          const top = m.y + dy - 10
          const right = left + w
          if (
            left < 2 ||
            right > width - 2 ||
            top < 3 ||
            top + 20 > height - 38 ||
            labels.some((l) => l.left < right && l.right > left && Math.abs(l.top - top) < 22) ||
            markers.some(
              (p) =>
                p.visible && p.x > left - 12 && p.x < right + 12 && Math.abs(p.y - top - 10) < 22,
            )
          )
            continue
          g.strokeStyle = color + 'aa'
          line(m.x + 10 * dx, m.y, dx === 1 ? left : right, top + 10)
          g.fillStyle = '#07111ff0'
          g.fillRect(left, top, w, 20)
          g.fillStyle = color
          g.fillText(text, left + 5, top + 15)
          Object.assign(m, { left, right, top })
          labels.push(m)
          return
        }
    }
    g.font = '600 14px system-ui'
    if (target) label(target, accent)
    label(ship, '#ffffff')
    g.font = '500 14px system-ui'
    for (const m of markers) if (m !== target) label(m, '#dfedff')
    return limbs
  }

  function hit(markers: Marker[], x: number, y: number) {
    const label = labels.find(
      (m) => m.id && m.left <= x && m.right >= x && m.top <= y && m.top + 20 >= y,
    )
    if (label) return label
    let closest
    let distance = 22
    for (const m of markers) {
      const d = Math.hypot(m.x - x, m.y - y)
      if (m.visible && d < distance) {
        distance = d
        closest = m
      }
    }
    return closest
  }
  return { draw, hit }
}
