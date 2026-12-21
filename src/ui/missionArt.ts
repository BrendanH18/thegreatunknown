import type { MissionKind } from '../core/contracts'
import { rankFor, ranks } from '../core/missions'
import { createRandom } from '../core/random'

const night = '#071427'
const pearl = '#fff9e8'
const silver = '#d5edf8'
const steel = '#7595b2'
const amber = '#ffbc63'
const mint = '#8df6dc'

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
  parent?: SVGElement,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  parent?.append(node)
  return node
}

function canvas() {
  return svg('svg', {
    viewBox: '0 0 160 160',
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    focusable: 'false',
    'pointer-events': 'none',
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
  })
}

function path(parent: SVGElement, fill: string, d: string) {
  return svg('path', { d, fill, stroke: 'none' }, parent)
}

function line(parent: SVGElement, stroke: string, width: number, d: string) {
  return svg('path', { d, fill: 'none', stroke, 'stroke-width': width }, parent)
}

function dot(parent: SVGElement, fill: string, cx: number, cy: number, r: number) {
  return svg('circle', { cx, cy, r, fill, stroke: 'none' }, parent)
}

function star(parent: SVGElement, x: number, y: number, size: number, color = pearl) {
  path(parent, color, 'M0 -12 Q1 -2 9 0 Q1 2 0 12 Q-1 2 -9 0 Q-1 -2 0 -12Z').setAttribute(
    'transform',
    `translate(${x} ${y}) scale(${size / 12})`,
  )
}

// Inline SVG fragment references share the page's ID space, including when
// the same assignment appears in the list and its detail pane together.
let serial = 0
function define(parent: SVGElement, definition: SVGElement) {
  definition.id = 'tgu-insignia-' + ++serial
  parent.append(definition)
  return `url(#${definition.id})`
}

function shading(parent: SVGElement, colors: string[], radial = false) {
  const gradient = radial
    ? svg('radialGradient', { cx: '26%', cy: '18%', r: '85%' })
    : svg('linearGradient', { x2: '18%', y2: '100%' })
  colors.forEach((color, i) =>
    svg('stop', { offset: i / (colors.length - 1), 'stop-color': color }, gradient),
  )
  return define(parent, gradient)
}

function alloy(parent: SVGElement) {
  return shading(parent, [pearl, '#a5c3da', '#547699', silver, '#7391b3'])
}

function sky(parent: SVGElement, bodyId: string) {
  // The anchor changes the star field, independent of flight RNG or aliases.
  const stars = createRandom(0).fork('mission-art/' + bodyId)
  for (const color of [steel, silver]) {
    let points = ''
    for (let i = 0; i < 18; i++) {
      points += `M${12 + (stars.uint32() % 136)} ${12 + (stars.uint32() % 136)}h.1`
    }
    line(parent, color, color === steel ? 1.4 : 2, points)
  }
}

function world(parent: SVGElement, x: number, y: number, radius: number, light: string) {
  const globe = svg('g', { transform: `translate(${x} ${y}) scale(${radius / 32})` }, parent)
  dot(globe, shading(globe, [pearl, light, '#317195', '#162445', night], true), 0, 0, 32)
  path(globe, night, 'M-23 22C15 31 33 -9 16 -27A32 32 0 1 1 -23 22').setAttribute('opacity', '.66')
  path(globe, pearl, 'M-32 0A32 32 0 0 1 12 -29Q-23 -35 -32 0')
  path(
    globe,
    silver,
    'M-28 8Q-14 10 -2 1L-9 8Q4 5 17 -7Q3 11 -13 12L-9 9Z M-22 -7L-8 -13L-14 -7Z',
  ).setAttribute('opacity', '.6')
}

function sunrise(g: SVGGElement) {
  const rays = svg('g', { transform: 'translate(82 77) rotate(-13)' }, g)
  for (let angle = -90; angle <= 90; angle += 15) {
    const length = angle % 30 === 0 ? 61 : 47
    path(rays, amber, `M-5 0L0 -${length}L5 0Z`).setAttribute('transform', `rotate(${angle})`)
  }
  dot(rays, '#ff974d', 0, 0, 34)
  dot(rays, '#ffdb83', 0, 0, 29)
  dot(rays, pearl, 0, 0, 23)
  const limb = 'M-5 119Q62 49 169 77'
  line(g, '#fd9153', 12, limb)
  line(g, pearl, 6, limb)
  path(g, shading(g, ['#7bfff0', '#287991', '#102b4d', night]), limb + 'V160H-5Z')
  path(
    g,
    '#8adede',
    'M17 105Q51 76 104 75L77 80L85 82L52 88L65 87Z M97 79L138 77L153 83L133 81L129 86Z',
  )
  path(g, '#123655', 'M7 130Q79 84 150 98L115 101L87 109L61 110L77 105Z')
  line(g, mint, 1.6, 'M27 125Q67 98 112 95M86 102L122 98')
  star(g, 45, 54, 8)
  star(g, 113, 36, 6)
  star(g, 83, 119, 12)
  line(g, amber, 3, 'M47 132Q81 113 121 112').setAttribute('stroke-dasharray', '0.2 8')
}

function trials(g: SVGGElement) {
  path(g, shading(g, ['#a0ffe9', '#24869c', '#153053']), 'M0 60Q56 66 96 160H0Z')
  line(g, pearl, 3, 'M0 60Q56 66 96 160')
  path(g, '#75ced3', 'M8 71L23 79L22 84L38 89L31 89L50 108L31 98L35 104L3 91Z')
  star(g, 55, 44, 9)
  star(g, 125, 94, 6)
  // The Skiff's three bells and two outer arrays in plan view.
  const hull = svg('g', { transform: 'translate(84 73) rotate(35)' }, g)
  const plume = shading(hull, [pearl, mint, '#368db4'])
  path(hull, plume, 'M-7 25H7L0 112Z M-30 23H-20L-25 83Z M20 23H30L25 83Z')
  path(hull, pearl, 'M-4 26H4L0 67Z M-28 24H-22L-25 51Z M22 24H28L25 51Z')
  path(hull, steel, 'M-34 14V-7H34V14Z')
  for (const side of [-1, 1]) {
    const wing = svg('g', { transform: `scale(${side} 1)` }, hull)
    path(wing, '#75b5da', 'M30 -8L54 -3V17H30Z')
    path(wing, '#174678', 'M31 -6L52 -2V15H31Z')
    line(wing, '#649dca', 1.3, 'M39 -4V15M46 -2V15M31 3L52 5M31 9L52 10')
    path(wing, silver, 'M18 17V-13L23 -22H27L32 -13V17Z')
    path(wing, steel, 'M26 -19L32 -13V17H26Z')
    path(wing, amber, 'M18 1H32V8H18Z')
    path(wing, night, 'M18 15H32V22H18Z')
    line(wing, mint, 3, 'M19 23H31')
  }
  path(hull, pearl, 'M-13 18V-22L-5 -42H5L13 -22V18Z')
  path(hull, '#94b6cc', 'M4 -40L13 -22V18H4Z')
  path(hull, night, 'M-8 -23L-5 -31H5L8 -23L0 -25Z M-13 14H13L10 25H-10Z')
  path(hull, '#d9803e', 'M-13 1H13V8H-13Z')
  path(hull, steel, 'M-8 -18H0V-10H-8Z M-8 -8H0V-5H-8Z')
  line(hull, silver, 1.5, 'M-7 18H7M-6 21H6')
  line(hull, mint, 3, 'M-9 25H9')
}

function bearings(g: SVGGElement) {
  const orbit = 'M26 83A54 54 0 1 0 134 83A54 54 0 1 0 26 83Z'
  line(g, '#6a96ab', 2, orbit).setAttribute('stroke-dasharray', '3 6')
  world(g, 80, 83, 35, mint)
  path(g, '#63ddcb', 'M80 83L37 50A54 54 0 0 1 123 50Z').setAttribute('opacity', '.2')
  line(g, mint, 4, 'M37 50A54 54 0 0 1 123 50')
  for (let i = -3; i <= 3; i++)
    line(g, mint, 1.8, i === 0 ? 'M80 34V41' : 'M80 34V37').setAttribute(
      'transform',
      `rotate(${i * 12} 80 83)`,
    )
  line(g, night, 7, 'M37 50L80 83L123 50')
  line(g, amber, 3.5, 'M37 50L80 83L123 50')
  for (const x of [37, 123]) {
    dot(g, pearl, x, 50, 9)
    dot(g, night, x, 50, 5.5)
    dot(g, amber, x, 50, 3)
  }
  dot(g, night, 80, 83, 8)
  star(g, 80, 83, 10)
  star(g, 110, 119, 8)
}

function field(g: SVGGElement) {
  dot(g, '#ffc277', 58, 69, 30)
  path(g, '#416180', 'M4 101L50 57L93 92L130 63L159 97V160H4Z')
  path(g, '#c6efe9', 'M16 90L50 57L78 80L53 68L56 75L46 69Z M100 88L130 63L121 80Z')
  path(g, '#b66041', 'M0 98L39 88L65 104L114 87L162 95V163H0Z')
  path(g, '#f8af62', 'M9 99L39 88L66 103L114 87L140 91L115 93L66 110L38 96Z')
  path(g, '#562f38', 'M0 112L47 101L87 123L148 99V160H0Z')
  path(g, night, 'M0 115L44 109L89 130L160 101V160H0Z')
  const pick = svg('g', { transform: 'translate(91 66) rotate(34)' }, g)
  path(pick, night, 'M-12 -7H12V74H-12Z M-37 -17H10Q35 -17 45 7L9 5H-37Z')
  path(pick, amber, 'M-8 0H8V69H-8Z')
  path(pick, '#994632', 'M1 0H8V69H1Z')
  path(pick, pearl, 'M-33 -13H9Q29 -13 41 4Q24 -2 12 1H-33Z')
  path(pick, steel, 'M-33 -5H10L28 0L-33 3Z M-8 -18H8V-13H-8Z')
  line(pick, night, 3, 'M-8 48H8M-8 55H8M-8 62H8')
  star(g, 100, 113, 12, mint)
  star(g, 78, 30, 6)
}

function signal(g: SVGGElement) {
  star(g, 112, 35, 14, amber)
  star(g, 45, 41, 7)
  line(g, mint, 4, 'M80 36Q107 42 113 68M68 47Q93 51 101 78')
  path(g, '#337b86', 'M-5 116Q73 97 164 118V160H0Z')
  path(g, '#143f54', 'M0 124L43 106L99 124L127 109L168 129V160H0Z')
  line(g, mint, 2, 'M26 113L43 106L87 119M109 119L127 109')
  path(g, night, 'M29 129L51 115H89L138 132V160H29Z')
  path(g, silver, 'M53 117L65 90H77L89 117H79L71 101L63 117Z')
  line(g, steel, 3, 'M49 118H92')
  path(g, '#6286a9', 'M43 58Q35 127 103 97Z')
  path(g, silver, 'M43 58Q41 112 103 97Z')
  path(g, pearl, 'M43 58Q75 56 103 97Q68 95 43 58Z')
  path(g, '#264d6a', 'M50 63Q75 65 96 92Q69 88 50 63Z')
  line(g, pearl, 2, 'M53 68L84 64L93 89M71 80L84 64')
  dot(g, amber, 84, 64, 5)
  dot(g, night, 66, 98, 6)
  dot(g, amber, 66, 98, 3)
}

function delivery(g: SVGGElement) {
  path(g, shading(g, ['#d5a274', '#a15d4a', '#452e42']), 'M-5 86Q102 90 156 151V171H-5Z')
  line(g, '#ffe0a3', 3, 'M-5 86Q102 90 156 151')
  line(g, '#ffd993', 2, 'M6 101Q33 100 53 107M69 105L84 109M65 114L106 126')
  line(g, mint, 2.5, 'M23 76C31 35 98 24 127 62Q147 96 119 112').setAttribute(
    'stroke-dasharray',
    '6 6',
  )
  star(g, 110, 33, 9)
  // A sealed specimen ampoule. Leave clear glass around the fracture faces.
  const sample = svg('g', { transform: 'translate(80 83) rotate(28)' }, g)
  path(sample, night, 'M-29 -43H29V-25L25 -21V21L29 25V43H-29V25L-25 21V-21L-29 -25Z')
  path(sample, '#246576', 'M-21 -28H21V28H-21Z')
  path(sample, mint, 'M-20 -24H-14V24H-20Z M16 -24H19V24H16Z')
  path(sample, '#12364f', 'M-12 -21H14V22H-12Z')
  path(sample, '#ffb34e', 'M-12 14L-8 -7L4 -14L14 -1L11 19L-6 21Z')
  path(sample, '#c46038', 'M-12 14L3 1L14 -1L11 19L-6 21Z')
  path(sample, '#ffe79f', 'M-8 -7L4 -14L3 1L-12 14Z')
  for (const side of [-1, 1]) {
    const cap = svg('g', { transform: `scale(1 ${side})` }, sample)
    path(cap, silver, 'M-25 28H25V39H-25Z')
    path(cap, steel, 'M1 28H25V39H1Z')
    path(cap, pearl, 'M-20 28H-12V39H-20Z')
    line(cap, amber, 2, 'M-18 24H18')
  }
}

function camp(g: SVGGElement) {
  dot(g, '#ffe6b6', 84, 60, 17)
  path(g, '#46547e', 'M6 104L67 42L96 78L123 59L157 98V160H0Z')
  path(
    g,
    '#e6bead',
    'M20 92L67 42L89 71L67 53L57 73L58 62Z M95 79L123 59L139 78L123 68L117 77L117 69Z',
  )
  path(g, '#263959', 'M0 118L47 77L76 89L102 72L160 101V160H0Z')
  path(g, '#7796ae', 'M11 115Q51 93 91 110L149 83V162H0Z')
  path(g, night, 'M2 118L56 104L86 117L148 96V160H0Z')
  path(g, '#617e9d', 'M72 153Q125 132 74 125Q56 122 67 115Q40 121 70 130Q99 137 52 154Z')
  path(g, night, 'M100 57L71 67L100 81Z')
  line(g, night, 6, 'M100 106V60')
  line(g, pearl, 3, 'M100 106V60')
  path(g, amber, 'M98 60L77 67L98 77Z')
  path(g, night, 'M28 113Q28 75 62 75Q96 75 96 113Z')
  path(g, '#ffad55', 'M32 109Q34 79 62 79Q90 79 92 109Z')
  path(g, '#fff2c7', 'M33 106Q35 80 62 79L51 95Z')
  line(
    g,
    '#66393b',
    2.4,
    'M43 86L50 95L62 79L74 95L83 86M32 109L50 95H74L92 109M50 95L45 109M74 95L79 109',
  )
  path(g, night, 'M54 111V101H70V111Z')
  star(g, 78, 32, 8)
}

function station(g: SVGGElement, transform: string) {
  const port = svg('g', { transform }, g)
  path(port, silver, 'M-35 -5H35V5H-35Z M-7 -21H7V21H-7Z')
  path(port, '#5b94bf', 'M-32 -22H-14V22H-32Z M14 -22H32V22H14Z')
  path(port, '#16376a', 'M-30 -20H-16V20H-30Z M16 -20H30V20H16Z')
  line(
    port,
    '#92c7df',
    1.7,
    'M-23 -20V20M23 -20V20M-31 -10H-15M15 -10H31M-31 10H-15M15 10H31M-31 0H-15M15 0H31',
  )
  dot(port, amber, 0, 0, 13)
  dot(port, night, 0, 0, 9)
  dot(port, mint, 0, 0, 5)
}

function circuit(g: SVGGElement) {
  world(g, 82, 190, 70, '#60b7ec')
  line(g, amber, 3, 'M53 87C12 35 85 14 109 59C164 90 118 141 53 87')
  path(g, pearl, 'M71 28L84 39L67 40Z M109 107L91 110L105 120Z')
  station(g, 'translate(54 89) rotate(-22) scale(.98)')
  station(g, 'translate(109 58) rotate(21) scale(.74)')
  star(g, 105, 92, 8)
}

function voyage(g: SVGGElement) {
  star(g, 79, 32, 14, amber)
  star(g, 59, 48, 5)
  line(g, amber, 3.5, 'M68 122C-4 73 98 23 113 63C128 106 67 79 68 122')
  world(g, 90, 66, 21, '#ffa255')
  line(g, '#ffe5b7', 4, 'M69 63C34 94 139 56 111 57')
  line(g, '#dd8859', 1.6, 'M64 69C40 95 138 63 117 61')
  world(g, 72, 118, 24, mint)
  path(g, pearl, 'M50 70L40 90L34 71L41 78Z')
  star(g, 102, 105, 8)
}

const scenes: Record<MissionKind, [string, string, (g: SVGGElement) => void]> = {
  survey: ['M80 7A73 73 0 1 1 80 153A73 73 0 1 1 80 7Z', '#874133', sunrise],
  shakedown: ['M16 18H144V84Q143 121 80 154Q17 121 16 84Z', '#214e74', trials],
  baseline: ['M80 6L148 43V117L80 154L12 117V43Z', '#104553', bearings],
  field: ['M11 136V82Q11 33 80 6Q149 33 149 82V136L80 151Z', '#a6533f', field],
  return: ['M80 154Q10 117 10 73A70 66 0 0 1 150 73Q150 117 80 154Z', '#165661', signal],
  delivery: ['M41 12H119L148 41V119L119 148H41L12 119V41Z', '#284b72', delivery],
  transect: ['M8 126L64 19Q80 -6 96 19L152 126Q159 144 139 144H21Q1 144 8 126Z', '#87445e', camp],
  circuit: ['M8 54L32 19H128L152 54V106L128 141H32L8 106Z', '#234263', circuit],
  voyage: ['M80 6Q97 37 151 80Q103 119 80 154Q57 119 9 80Q63 37 80 6Z', '#523f77', voyage],
}

export function missionPatch(kind: MissionKind, bodyId: string): SVGSVGElement {
  const result = canvas()
  const [outline, tint, draw] = scenes[kind]
  const clip = svg('clipPath', {})
  path(clip, '#fff', outline)
  const scene = svg('g', { 'clip-path': define(result, clip) }, result)
  path(scene, shading(scene, [night, '#132743', tint]), outline)
  sky(scene, bodyId)
  draw(scene)
  line(scene, night, 14, outline)
  const seam = line(scene, steel, 11, outline)
  seam.setAttribute('stroke-linecap', 'butt')
  seam.setAttribute('stroke-dasharray', '4 6')
  line(result, night, 8, outline)
  line(result, alloy(result), 5, outline)
  return result
}

export function rankPatch(merit: number): SVGSVGElement {
  const result = canvas()
  const tier = ranks.indexOf(rankFor(merit))
  const metal = alloy(result)
  const gold = shading(result, ['#fff4b3', amber, '#da8744', '#ffe0a1'])
  const trim = tier >= 4 ? gold : metal
  const badge = 'M80 22L119 43V98L80 141L41 98V43Z'
  for (const side of [-1, 1]) {
    const wing = svg('g', { transform: `translate(80 0) scale(${side} 1)` }, result)
    for (let i = 0; i < Math.min(tier, 4); i++) {
      const feather = svg('g', { transform: `translate(0 ${i * 19})` }, wing)
      path(feather, trim, `M20 56L${77 - i * 5} 31L${72 - i * 5} 47L20 70Z`)
    }
  }
  path(result, shading(result, ['#254968', night, '#19425a']), badge)
  line(result, trim, 6, badge)
  const count = Math.max(1, Math.min(tier, 3))
  const starY = 70 - count * 5
  for (let i = 0; i < count; i++) {
    const chevron = svg('g', { transform: `translate(80 ${127 - i * 15})` }, result)
    path(
      chevron,
      tier === 0 ? steel : tier >= 4 ? gold : mint,
      'M0 0L-28 -26V-36L0 -11L28 -36V-26Z',
    )
  }
  const compass = svg('g', { transform: `translate(80 ${starY}) scale(1 .86)` }, result)
  path(compass, tier > 0 ? gold : metal, 'M0 -24L7 -6L25 0L7 6L0 24L-7 6L-25 0L-7 -6Z')
  path(compass, pearl, 'M0 0L0 -24L-7 -6Z M0 0L25 0L7 -6Z M0 0L0 24L7 6Z M0 0L-25 0L-7 6Z')
  if (tier === 5) {
    star(result, 80, 13, 13, amber)
    star(result, 52, 21, 9)
    star(result, 108, 21, 9)
  }
  return result
}
