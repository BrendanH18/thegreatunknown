import { centre, name, type AtlasView, type Mark } from './geometry'
import { galaxyLayer, opacity } from './galaxy'

export function plot(canvas: HTMLCanvasElement, view: AtlasView, schedule = () => {}) {
  const ctx = canvas.getContext('2d')!
  const labels: Mark[] = []
  const regions = new Map<string, Mark>()
  const galaxy = galaxyLayer(schedule)
  const stats = Object.assign(galaxy.stats, {
    samples: 0,
    labels: 0,
    visible: 0,
    drawMs: 0,
    rgbaBytes: 0,
  })
  let disposed = false
  const selected = '#83f3cf',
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
  function draw(
    points: Mark[],
    here: Mark,
    target: Mark | undefined,
    survey = false,
    seed?: number,
  ) {
    if (disposed || view.width < 1 || view.height < 1) return
    const start = performance.now()
    const { width: w, height: h, scale: s } = view
    const dpr = Math.min(2, devicePixelRatio, 2048 / Math.max(w, h))
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr)
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr)
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    ctx.fillStyle = '#02050a'
    ctx.fillRect(0, 0, w, h)
    galaxy.draw(ctx, view, seed)
    const field = Math.min(w, h) / s
    const blend = opacity(field)
    const galactic = blend >= 0.5
    const x = view.screenX(galactic ? centre : here.u)
    const y = view.screenY(galactic ? 0 : here.v)
    const step = Math.min(w * 0.26, h * 0.25, 145) / s
    const base = 10 ** Math.floor(Math.log10(step))
    const unit = base * (step >= 5 * base ? 5 : step >= 2 * base ? 2 : 1)
    const gap = unit * s
    // Fade the rings through the change from pilot to Galactocentric origin.
    ctx.globalAlpha = Math.abs(2 * blend - 1)
    ctx.strokeStyle = galactic ? '#b1c6e21f' : '#95cafa26'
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
      for (let i = 0; r > 60 && i < 120; i++) {
        const a = (i * Math.PI) / 60,
          end = r + (i % 5 ? 3 : 9)
        line(x + r * Math.cos(a), y + r * Math.sin(a), x + end * Math.cos(a), y + end * Math.sin(a))
      }
    }

    ctx.globalAlpha = 1
    stats.visible = 0
    regions.clear()
    let sol: Mark | undefined
    // Keep sparse samples legible even on a short landscape canvas.
    const sparse = survey && points.length < 1024
    labels.length = 0
    // Thousands of local stars can project to the same pixel on the disc.
    ctx.globalCompositeOperation = galactic ? 'source-over' : 'lighter'
    for (const m of points) {
      view.project(m)
      if (!m.visible) continue
      stats.visible++
      if (m.star.id === 'sun') sol = m
      if (galactic && m.region) {
        const old = regions.get(m.region)
        if (!old || m.star.absoluteMagnitude < old.star.absoluteMagnitude) regions.set(m.region, m)
      }
      const depth = (Math.abs(m.w - here.w) * s) / Math.min(w, h)
      const bright = Math.max(0, Math.min(1, (12 - m.star.absoluteMagnitude) / 12))
      const intensity = (0.42 + bright * 0.58) / (1 + depth * 2)
      const dense = field > 100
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
      ctx.strokeStyle = selected
      ctx.setLineDash([5, 5])
      line(here.x, here.y, target.x, target.y)
      ctx.setLineDash([])
    }
    if (here.visible) {
      ctx.save()
      ctx.translate(here.x, here.y)
      ctx.rotate(Math.PI / 4)
      ctx.strokeStyle = '#03080e'
      ctx.lineWidth = 4
      ctx.strokeRect(-6, -6, 12, 12)
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 1.5
      ctx.strokeRect(-6, -6, 12, 12)
      ctx.restore()
    }
    if (target?.visible) {
      circle(target.x, target.y, 13)
      ctx.strokeStyle = '#03080e'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = selected
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.lineWidth = 1
    }
    // Keep one anchor per regional sample. A caption and the plotted star
    // point to the same returned address, even in a crowded central cell.
    const anchors = [here]
    if (target && target !== here) anchors.push(target)
    if (sol && !anchors.includes(sol)) anchors.push(sol)
    for (const m of regions.values())
      if (!anchors.some((p) => p.region === m.region)) anchors.push(m)
    const cap = Math.min(12, Math.max(anchors.length, 3, Math.floor((w * h) / 42000)))
    ctx.font = '500 13px system-ui'
    const scaleEnd = Math.max(gap + 26, 94)
    const compass = '⊙ N    ↑ 90°    0° →'
    const compassStart = w - 20 - ctx.measureText(compass).width
    const showCompass = compassStart > scaleEnd + 4
    function label(m: Mark, colour: string, anchor: boolean) {
      if (!m.visible || labels.length >= cap) return
      if (!anchor && labels.some((p) => Math.hypot(p.x - m.x, p.y - m.y) < 32)) return
      const text = (galactic && m.region ? m.region : name(m.star)) + (m === here ? ' · Here' : '')
      const width = ctx.measureText(text).width + 10
      const side = galactic && m.x < x ? -1 : 1
      for (const offset of anchor ? [side, -side, 2, -2] : [side, -side]) {
        const vertical = Math.abs(offset) === 2
        const left = vertical
          ? Math.max(4, Math.min(w - 4 - width, m.x - width / 2))
          : m.x + (offset > 0 ? 18 : -18 - width)
        const right = left + width
        const top = m.y - 11 + (vertical ? (offset > 0 ? -30 : 30) : 0)
        const covers = (p: Mark) => {
          const pad = p === target ? 15 : p === here ? 11 : 5
          return (
            p !== m &&
            p.visible &&
            p.x >= left - pad &&
            p.x <= right + pad &&
            p.y >= top - pad &&
            p.y <= top + 22 + pad
          )
        }
        if (
          left < 4 ||
          right > w - 4 ||
          top < 4 ||
          top > h - 26 ||
          (top > h - 64 && left < scaleEnd) ||
          (showCompass && top > h - 56 && right > compassStart) ||
          anchors.some(covers) ||
          labels.some(covers) ||
          labels.some((l) => left < l.right + 5 && right > l.left - 5 && Math.abs(top - l.top) < 25)
        )
          continue
        if (m !== target && m !== here) {
          ctx.strokeStyle = colour + 'b0'
          if (vertical) line(m.x, m.y - offset * 2, m.x, m.y - offset * 10)
          else line(m.x + offset * 4, m.y, m.x + offset * 18, m.y)
          circle(m.x, m.y, 2.5)
          ctx.lineWidth = 2
          ctx.strokeStyle = '#03080e'
          ctx.stroke()
          ctx.lineWidth = 1
          ctx.fillStyle = m.tint
          ctx.fill()
        }
        ctx.fillStyle = '#050d19dc'
        ctx.beginPath()
        ctx.roundRect(left, top, width, 22, 4)
        ctx.fill()
        ctx.fillStyle = colour
        ctx.fillText(text, left + 5, top + 16)
        m.left = left
        m.right = right
        m.top = top
        labels.push(m)
        return
      }
    }
    if (target) label(target, selected, true)
    for (const m of anchors) if (m !== target) label(m, m === here ? 'white' : ice, true)
    for (const m of points) {
      if (labels.length === cap) break
      if (
        !anchors.includes(m) &&
        (m.visited || (!galactic && m.distance * s < h && !m.star.id.startsWith('gen/')))
      )
        label(m, ice, false)
    }
    ctx.fillStyle = '#02050ac9'
    ctx.fillRect(10, h - 39, scaleEnd - 10, 35)
    if (showCompass) ctx.fillRect(compassStart, h - 32, w - compassStart - 6, 26)
    ctx.fillStyle = ctx.strokeStyle = ice
    const value = Number(unit.toPrecision(2)) + ' ly'
    ctx.fillText(value, 18, h - 21)
    line(18, h - 12, 18 + gap, h - 12)
    for (const a of [18, 18 + gap]) line(a, h - 17, a, h - 10)
    if (showCompass) ctx.fillText(compass, compassStart + 7, h - 14)
    canvas.ariaDescription =
      value +
      ' per ring, centred on ' +
      (galactic ? 'Galactic centre' : name(here.star)) +
      '. Galactic north faces you. Longitude 90 degrees up, 0 degrees right.'
    stats.labels = labels.length
    stats.rgbaBytes =
      (canvas.width * canvas.height + sprites.size * 48 * 48) * 4 + stats.galaxyBytes
    stats.samples++
    stats.drawMs = performance.now() - start
  }
  function hit(points: Mark[], x: number, y: number, selected: Mark | undefined) {
    const label = labels.find((m) => x >= m.left && x <= m.right && y >= m.top && y <= m.top + 22)
    if (disposed) return
    if (label && points.includes(label)) return label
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
  function dispose() {
    disposed = true
    galaxy.dispose()
    labels.length = 0
    regions.clear()
    for (const stamp of sprites.values()) stamp.width = stamp.height = 0
    sprites.clear()
    canvas.width = canvas.height = 0
    stats.labels = stats.visible = stats.rgbaBytes = 0
  }
  return { draw, hit, stats, dispose }
}
