import { centre, name, type AtlasView, type Mark } from './geometry'

export function plot(canvas: HTMLCanvasElement, view: AtlasView) {
  const ctx = canvas.getContext('2d')!
  const labels: Mark[] = []
  const stats = { samples: 0, labels: 0, visible: 0, drawMs: 0, rgbaBytes: 0 }
  const gold = '#ffc477',
    ice = '#c3dbed'
  // Reuse soft cores at each temperature bin. Add light only at plotted positions.
  const sprites = new Map<string, HTMLCanvasElement>()
  function sprite(tint: string) {
    let stamp = sprites.get(tint)
    if (!stamp) {
      stamp = document.createElement('canvas')
      stamp.width = stamp.height = 48
      const pen = stamp.getContext('2d')!
      const glow = pen.createRadialGradient(24, 24, 0, 24, 24, 24)
      glow.addColorStop(0, 'white')
      glow.addColorStop(0.12, tint)
      glow.addColorStop(0.2, tint + '88')
      glow.addColorStop(0.45, tint + '21')
      glow.addColorStop(1, tint + '00')
      pen.fillStyle = glow
      pen.fillRect(0, 0, 48, 48)
      sprites.set(tint, stamp)
    }
    return stamp
  }
  function line(x: number, y: number, a: number, b: number) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(a, b)
    ctx.stroke()
  }
  function circle(x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
  }
  function draw(points: Mark[], here: Mark, target: Mark | undefined, survey = false) {
    const start = performance.now()
    const { width: w, height: h, scale: s } = view
    const dpr = Math.min(2, devicePixelRatio, 2048 / Math.max(w, h))
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr)
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const galactic = Math.min(w, h) / s > 12000
    const x = w / 2 + ((galactic ? centre : here.u) - view.x) * s
    const y = h / 2 - ((galactic ? 0 : here.v) - view.y) * s
    const step = Math.min(w * 0.26, h * 0.25, 145) / s
    const base = 10 ** Math.floor(Math.log10(step))
    const unit = base * (step >= 5 * base ? 5 : step >= 2 * base ? 2 : 1)
    const gap = unit * s
    ctx.strokeStyle = '#95cafa26'
    if (Math.hypot(x - w / 2, y - h / 2) < Math.hypot(w, h)) {
      for (let i = 1; i * gap < Math.hypot(w, h) * 1.5; i++) {
        circle(x, y, i * gap)
        ctx.stroke()
      }
      ctx.setLineDash([3, 6])
      line(0, y, w, y)
      line(x, 0, x, h)
      ctx.setLineDash([])
      const r = Math.floor((Math.min(w, h) * 0.45) / gap) * gap
      for (let i = 0; i < 120; i++) {
        const a = (i * Math.PI) / 60,
          end = r + (i % 5 ? 3 : 9)
        line(x + r * Math.cos(a), y + r * Math.sin(a), x + end * Math.cos(a), y + end * Math.sin(a))
      }
    }

    stats.visible = 0
    // Keep sparse samples legible even on a short landscape canvas.
    const sparse = survey && points.length < 1024
    labels.length = 0
    ctx.globalCompositeOperation = 'lighter'
    for (const m of points) {
      view.project(m)
      if (!m.visible) continue
      stats.visible++
      const depth = (Math.abs(m.w - here.w) * s) / Math.min(w, h)
      const bright = Math.max(0, Math.min(1, (12 - m.star.absoluteMagnitude) / 12))
      const intensity = (0.42 + bright * 0.58) / (1 + depth * 2)
      const dense = Math.min(w, h) / s > 100
      if (dense && bright < 0.65) {
        const size = sparse ? 1.5 + bright : Math.min(1, h / 400) * (0.9 + bright)
        ctx.fillStyle = m.tint
        ctx.globalAlpha = 0.34 + bright * 0.43
        ctx.fillRect(m.x - size / 2, m.y - size / 2, size, size)
        continue
      }
      const radius = dense
        ? (2 + bright * 4) * (sparse ? 1 : Math.min(1, h / 500))
        : (3 + intensity * 16) * Math.min(1, 0.48 + h / 650)
      ctx.globalAlpha = galactic ? 0.26 + bright * 0.48 : Math.min(1, 0.22 + intensity)
      ctx.drawImage(sprite(m.tint), m.x - radius, m.y - radius, radius * 2, radius * 2)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    if (here.visible && target?.visible && target !== here) {
      ctx.strokeStyle = gold
      ctx.setLineDash([5, 5])
      line(here.x, here.y, target.x, target.y)
      ctx.setLineDash([])
    }
    if (here.visible) {
      ctx.save()
      ctx.translate(here.x, here.y)
      ctx.rotate(Math.PI / 4)
      ctx.strokeStyle = 'white'
      ctx.strokeRect(-6, -6, 12, 12)
      ctx.restore()
    }
    if (target?.visible) {
      ctx.strokeStyle = gold
      ctx.lineWidth = 2
      circle(target.x, target.y, 13)
      ctx.stroke()
      ctx.lineWidth = 1
    }
    const cap = Math.min(12, Math.max(3, Math.floor((w * h) / 42000)))
    ctx.font = '500 13px system-ui'
    function label(m: Mark, colour: string) {
      if (!m.visible || labels.length >= cap) return
      if (
        m !== target &&
        m !== here &&
        labels.some(
          (l) =>
            Math.hypot(l.x - m.x, l.y - m.y) < 32 ||
            (m.x > l.left - 10 && m.x < l.right + 10 && Math.abs(l.y - m.y) < 21),
        )
      )
        return
      const text = name(m.star) + (m === here ? ' · Here' : '')
      const width = ctx.measureText(text).width + 10
      // A label extending towards the centre can hide most of a compact survey.
      for (const side of survey && galactic && m.x < x ? [-1, 1] : [1, -1]) {
        const left = m.x + (side > 0 ? 18 : -18 - width),
          right = left + width
        const top = m.y - 11
        // Reserve both markers even when their own captions cannot fit.
        const covers = (p: Mark) =>
          p !== m && p.x >= left - 15 && p.x <= right + 15 && Math.abs(m.y - p.y) < 25
        if (
          left < 4 ||
          right > w - 4 ||
          top < 4 ||
          top > h - 55 ||
          (top > h - 62 && left < Math.max(gap + 26, 94)) ||
          covers(here) ||
          (target && covers(target)) ||
          labels.some(
            (l) => left < l.right + 8 && right > l.left - 8 && Math.abs(top - l.top) < 27,
          ) ||
          labels.some(covers)
        )
          continue
        if (m !== target && m !== here) {
          ctx.strokeStyle = colour + '88'
          line(m.x + side * 5, m.y, m.x + side * 18, m.y)
          circle(m.x, m.y, 2)
          ctx.fillStyle = m.tint
          ctx.fill()
        }
        ctx.fillStyle = '#06101dea'
        ctx.fillRect(left, top, width, 22)
        ctx.fillStyle = colour
        ctx.fillText(text, left + 5, top + 16)
        m.left = left
        m.right = right
        m.top = top
        labels.push(m)
        return
      }
    }
    if (target) label(target, gold)
    if (here !== target) label(here, 'white')
    for (const m of points) {
      if (labels.length === cap) break
      if (
        m !== here &&
        m !== target &&
        (m.visited || (!galactic && m.distance * s < h && !m.star.id.startsWith('gen/')))
      )
        label(m, ice)
    }
    ctx.fillStyle = '#06101deb'
    ctx.fillRect(10, h - 39, Math.max(gap + 16, 84), 35)
    ctx.fillRect(w - 124, h - 32, 116, 26)
    ctx.fillStyle = ctx.strokeStyle = ice
    const value = Number(unit.toPrecision(2)) + ' ly'
    ctx.fillText(value, 18, h - 21)
    line(18, h - 12, 18 + gap, h - 12)
    for (const a of [18, 18 + gap]) line(a, h - 17, a, h - 10)
    ctx.fillText('↑ 90°     0° →', w - 109, h - 14)
    canvas.ariaDescription =
      value + ' per ring, centred on ' + (galactic ? 'Galactic centre' : name(here.star))
    stats.labels = labels.length
    stats.rgbaBytes = (canvas.width * canvas.height + sprites.size * 48 * 48) * 4
    stats.samples++
    stats.drawMs = performance.now() - start
  }
  function hit(points: Mark[], x: number, y: number, selected: Mark | undefined) {
    const label = labels.find((m) => x >= m.left && x <= m.right && y >= m.top && y <= m.top + 22)
    if (label) return label
    let best = 18,
      found: Mark | undefined
    // Repeat a tap to cycle an unresolved group, retaining canonical IDs.
    const start = selected ? points.indexOf(selected) + 1 : 0
    for (let i = 0; i < points.length; i++) {
      const m = points[(start + i) % points.length]!
      if (!m.visible) continue
      const d = Math.hypot(x - m.x, y - m.y)
      if (d < best) {
        best = d
        found = m
      }
    }
    return found
  }
  return { draw, hit, stats }
}
