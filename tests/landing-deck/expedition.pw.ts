import { expect, test, type Page } from '@playwright/test'
import type * as Core from '../../src/core'
import type { Controls, ExcursionDisplay, FieldSample } from '../../src/core/contracts'
import type * as Hud from '../../src/ui/glass'
import type * as Panel from '../../src/ui/landing'
import { button, last, mount, publish } from './fixture'

test.beforeEach(mount)

declare global {
  interface Window {
    readFlight: () => { axes: Controls; actions: string[] }
  }
}

const walker = {
  bodyId: 'earth',
  latitude: 48.3,
  longitude: -123.1,
  altitude: 34.5,
  distance: 23.5,
  heading: 354,
}
const sites: ExcursionDisplay['sites'] = [
  {
    kind: 'vein',
    name: 'Mineral vein',
    finding: 'Fine pale streaks.',
    latitude: 48.302,
    longitude: -123.101,
    altitude: 33.2,
    sampled: false,
  },
  {
    kind: 'fragment',
    name: 'Impact fragment',
    finding: 'Dark glass.',
    latitude: 48.301,
    longitude: -123.104,
    altitude: -2.8,
    sampled: false,
  },
]
const walk: ExcursionDisplay = {
  walker,
  sites,
  stakes: [],
  speed: 1.8,
  shipDistance: 26.4,
  shipBearing: 193.4,
  canBoard: false,
  selected: 0,
  distance: 12.5,
  bearing: 4.1,
  canSample: false,
  message: '',
}
const sample: FieldSample = { ...sites[0]!, bodyId: 'earth', time: 18064.25 }
const neutral = { type: 'walk', forward: 0, turn: 0, strafe: 0, brisk: false }
const outside = (page: Page, change: Partial<ExcursionDisplay> = {}) =>
  publish(page, { phase: 'supported', excursion: { ...walk, ...change } })

test('the module carries both deck styles through a retry and removes them on disposal', async ({
  page,
}) => {
  await page.evaluate(async () => {
    window.deck.dispose()
    const module = 'landing.ts?retry=1'
    const { createLandingPanel }: typeof Panel = await import('/src/ui/' + module)
    window.deck = createLandingPanel(document.querySelector('main')!, () => {})
    window.deck.update(window.display, true)
  })
  const style = page.locator('.landingDeck > style')
  await expect(style).toHaveCount(1)
  const css = await style.textContent()
  expect(css).toContain('.ldCommands')
  expect(css).toContain('.ldPad')
  await outside(page)
  await expect(page.locator('.ldPad')).toHaveCSS('position', 'fixed')
  await page.evaluate(() => {
    window.deck.dispose()
    const probe = document.createElement('section')
    probe.className = 'landingDeck'
    document.body.append(probe)
  })
  await expect(style).toHaveCount(0)
  await expect(page.locator('.landingDeck')).toHaveCSS('position', 'static')
})

test('egress requires support and switches the deck from flight to the selected ground site', async ({
  page,
}) => {
  await expect(button(page, 'Step outside')).toBeHidden()
  await publish(page, { phase: 'supported', canFly: false })
  await expect(button(page, 'Step outside')).toBeHidden()
  await publish(page, { canFly: true })
  await button(page, 'Step outside').tap()
  expect(await last(page)).toEqual({ type: 'disembark' })
  await outside(page)
  await expect(button(page, 'Launch')).toBeHidden()
  await expect(button(page, 'Close surface flight')).toBeHidden()
  await expect(button(page, 'Collect sample')).toBeDisabled()
  await expect(button(page, 'Board')).toBeDisabled()
  await expect(page.locator('.ldDirection')).toContainText('004° · 10° right')
  await expect(button(page, 'Guide to ship')).toContainText('26.4 m')
  await expect(button(page, 'Guide to ship')).toContainText('193°')
  const choices = page.getByRole('combobox', { name: 'Choose site' })
  await choices.selectOption({ label: 'Impact fragment' })
  expect(await last(page)).toEqual({ type: 'guide', index: 1 })
  await outside(page, { selected: 1, bearing: 350, distance: 1.8, canSample: true })
  await expect(page.locator('.ldDirection')).toContainText('350° · 4° left')
  await button(page, 'Face target').press('Enter')
  expect(await last(page)).toEqual({ type: 'face' })
  await button(page, 'Collect sample').tap()
  expect(await last(page)).toEqual({ type: 'sample' })
  await outside(page, {
    sites: [{ ...sites[0]!, sampled: true }, sites[1]!],
    message: 'Sample collected',
  })
  await expect(button(page, 'Field log')).toContainText('1/2 sites')
  await expect(button(page, 'Collect sample')).toBeDisabled()
  await expect(page.getByRole('status')).toHaveText('Sample collected')
  await button(page, 'Guide to ship').tap()
  expect(await last(page)).toEqual({ type: 'guide', index: -1 })
  await outside(page, { selected: -1, canBoard: true, distance: 6.4 })
  await expect(choices).toHaveValue('-1')
  await button(page, 'Board').tap()
  expect(await last(page)).toEqual({ type: 'board' })
  await publish(page, { excursion: null, phase: 'supported' })
  await expect(button(page, 'Launch')).toBeVisible()
  await expect(choices).toBeHidden()
})

test('walking shows the active field instruction and gives priority to warnings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const hint = page.locator('.ldHint')
  const task = 'Too close · Sample at least 0.25° away'
  await publish(page, { phase: 'supported', excursion: walk }, true, task)
  await expect(hint).toHaveText(task)
  await expect(hint).toBeInViewport({ ratio: 1 })
  await publish(page, {}, true, 'Collect sample')
  await expect(hint).toHaveText('Collect sample')
  await publish(page, { excursion: { ...walk, message: 'Steep ground' } }, true, task)
  await expect(hint).toHaveText('Steep ground')
  await publish(page, { excursion: walk, fuel: 0 }, true, task)
  await expect(hint).toHaveText(task)
  await publish(page, { excursion: { ...walk, message: 'Steep ground' } }, true, task)
  await expect(hint).toHaveText('Steep ground')
  await publish(page, { excursion: walk }, true, task)
  await publish(page, { fuel: 15000, phase: 'offline' }, true, task)
  await expect(hint).toContainText('Face target')
  await publish(page, { phase: 'supported', excursion: { ...walk, selected: -1 } }, true, task)
  await expect(hint).toContainText('to board')
  await publish(page, { excursion: null }, true, 'Launch')
  await expect(page.locator('.ldMission')).toHaveText('Mission · Launch')
  await expect(hint).toBeHidden()
})

test('flight shortcuts cannot take over a walk and held input clears across interruptions', async ({
  page,
}) => {
  await page.evaluate(async () => {
    window.deck.dispose()
    const core = 'core'
    const { createInput, defaultSettings }: typeof Core = await import('/src/' + core + '/index.ts')
    const actions: string[] = []
    const input = createInput(
      document.querySelector('canvas')!,
      (action) => actions.push(action.type),
      { ...defaultSettings(), bindings: { settings: 'KeyW' } },
      () => !!window.display.excursion,
    )
    window.readFlight = () => {
      const axes = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
      input.read(axes)
      return { axes, actions }
    }
    const file = 'landing'
    const { createLandingPanel }: typeof Panel = await import('/src/ui/' + file + '.ts')
    window.deck = createLandingPanel(document.querySelector('main')!, (command) => {
      window.commands.push(command)
      window.deck.update(window.display, true)
    })
  })
  await page.keyboard.press('Shift+Escape')
  await outside(page)
  await page.keyboard.down('w')
  await page.keyboard.down('a')
  await page.keyboard.down('e')
  await page.keyboard.down('Shift')
  expect(await last(page)).toEqual({ ...neutral, forward: 1, turn: -1, strafe: 1, brisk: true })
  expect(await page.evaluate(() => window.readFlight())).toEqual({
    axes: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
    actions: [],
  })
  await page.keyboard.down('s')
  await page.keyboard.down('d')
  await page.keyboard.down('q')
  expect(await last(page)).toEqual({ ...neutral, brisk: true })
  for (const key of ['s', 'd', 'q', 'Shift']) await page.keyboard.up(key)
  const log = button(page, 'Field log')
  await log.tap()
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  for (const key of ['a', 'e', 'w']) await page.keyboard.up(key)
  await page.keyboard.down('s')
  expect(await last(page)).toEqual({ ...neutral, forward: -1 })
  await page.keyboard.down('Shift')
  expect(await last(page)).toEqual({ ...neutral, forward: -1, brisk: true })
  await page.keyboard.press('m')
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape') // repeat must not immediately resume
  await page.keyboard.up('Escape')
  expect(await page.evaluate(() => window.readFlight().actions)).toEqual(['pause'])
  await publish(page, {}, false)
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('Shift')
  for (const key of ['Control', 'Alt', 'Meta']) await page.keyboard.press(key + '+Shift+Escape')
  expect(await page.evaluate(() => window.readFlight().actions)).toEqual(['pause'])
  await outside(page)
  await page.keyboard.down('s') // repeat from before Pause
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('s')
  await page.keyboard.down('d')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('d')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.keyboard.down('q')
  expect(await last(page)).toEqual({ ...neutral, strafe: -1 })
  await page.evaluate(() => window.deck.dispose())
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('q')
  expect(await page.evaluate(() => window.commands.every((c) => c.type === 'walk'))).toBe(true)
  await page.keyboard.press('w')
  expect(await page.evaluate(() => window.readFlight().actions)).toEqual(['pause', 'panel'])
})

test('touch, pointer capture, held buttons and brisk pace mix without sticking', async ({
  page,
  browserName,
}) => {
  await outside(page)
  const forward = button(page, 'Walk forward')
  await button(page, 'Brisk pace').tap()
  expect(await last(page)).toEqual({ ...neutral, brisk: true })
  const box = (await forward.boundingBox())!
  await page.mouse.move(box.x + 8, box.y + 8)
  await page.mouse.down()
  await page.keyboard.down('d')
  expect(await last(page)).toEqual({ ...neutral, forward: 1, turn: 1, brisk: true })
  await page.mouse.move(5, 5)
  await page.mouse.up()
  await expect.poll(() => last(page)).toEqual({ ...neutral, turn: 1, brisk: true })
  await page.keyboard.up('d')
  await button(page, 'Brisk pace').tap()
  await button(page, 'Strafe right').tap()
  await expect
    .poll(() => page.evaluate(() => window.commands.slice(-2)))
    .toEqual([{ ...neutral, strafe: 1 }, neutral])
  await button(page, 'Turn right').focus()
  await page.keyboard.down('Space')
  expect(await last(page)).toEqual({ ...neutral, turn: 1 })
  await page.keyboard.up('Space')
  expect(await last(page)).toEqual(neutral)
  await button(page, 'Walk backward').evaluate((node: HTMLButtonElement) => node.click())
  await expect.poll(() => last(page)).toEqual(neutral)
  expect(await page.evaluate(() => window.commands.at(-2))).toEqual({ ...neutral, forward: -1 })
  if (browserName === 'chromium') {
    const device = await page.context().newCDPSession(page)
    const other = (await button(page, 'Turn left').boundingBox())!
    const touchPoints = [box, other].map(({ x, y }, id) => ({ x: x + 12, y: y + 12, id }))
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    expect(await last(page)).toEqual({ ...neutral, forward: 1, turn: -1 })
    await device.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect.poll(() => last(page)).toEqual(neutral)
    await device.detach()
  }
})

test('a quick tap takes one short step that any interruption ends at once', async ({ page }) => {
  await outside(page)
  const forward = button(page, 'Walk forward')
  const count = () => page.evaluate(() => window.commands.length)
  const before = await count()
  // Time each run of taps in the page, where nothing else can delay it.
  const step = (taps: number, hold = 0) =>
    forward.evaluate(
      async (node, { taps, hold }) => {
        node.setPointerCapture = () => {}
        const send = (type: string) =>
          node.dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true }))
        const walking = () => node.classList.contains('held')
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        for (let i = 0; i < taps; i++) {
          send('pointerdown')
          if (hold) await wait(hold)
          send('pointerup')
        }
        const start = performance.now()
        while (walking() && performance.now() - start < 2000) await wait(5)
        return performance.now() - start
      },
      { taps, hold },
    )
  const one = await step(1)
  expect(one).toBeGreaterThan(100)
  expect(one).toBeLessThan(500)
  expect(await count()).toBe(before + 2)
  expect(await last(page)).toEqual(neutral)
  expect(await step(10)).toBeLessThan(500)
  expect(await count()).toBe(before + 4)
  // A normal hold already lasted long enough and stops with the finger.
  expect(await step(1, 400)).toBeLessThan(50)
  expect(await last(page)).toEqual(neutral)

  const stopped = (stop: string) =>
    forward.evaluate((node, stop) => {
      node.setPointerCapture = () => {}
      const send = (type: string) =>
        node.dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true }))
      send('pointerdown')
      if (stop !== 'pointercancel' && stop !== 'lostpointercapture') send('pointerup')
      const before = node.classList.contains('held')
      if (stop === 'blur') window.dispatchEvent(new Event('blur'))
      else if (stop === 'hidden') window.deck.update(window.display, false)
      else if (stop === 'dialog') {
        const note = document.createElement('dialog')
        note.innerHTML = '<button>Close</button>'
        document.body.append(note)
        note.showModal()
        window.deck.update(window.display, true)
        note.remove()
      } else send(stop)
      const after = node.classList.contains('held')
      window.dispatchEvent(new Event('focus'))
      document.getElementById('space')!.focus()
      window.deck.update(window.display, true)
      return [before, after]
    }, stop)
  for (const stop of ['pointercancel', 'lostpointercapture', 'blur', 'hidden', 'dialog']) {
    expect(await stopped(stop), stop).toEqual([true, false])
    expect(await last(page), stop).toEqual(neutral)
  }
})

test('no available sites, refusals, a full log and modal interruption keep the ship reachable', async ({
  page,
}) => {
  await outside(page, { sites: [], selected: -1, canBoard: true })
  await expect(page.getByRole('status')).toContainText('No sites nearby')
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(button(page, 'Board')).toBeEnabled()
  await outside(page, { message: 'Steep ground <button>', canBoard: false })
  await expect(page.getByRole('status')).toHaveText('Steep ground <button>')
  await expect(page.locator('.ldHint button')).toHaveCount(0)
  await publish(page, { samples: Array.from({ length: 2048 }, () => sample) })
  await outside(page, { canSample: true })
  await expect(page.getByRole('status')).toContainText('Field log full')
  await expect(button(page, 'Collect sample')).toBeDisabled()
  await page.keyboard.down('w')
  await page.evaluate(() => {
    const picker = document.createElement('dialog')
    picker.innerHTML = '<input>'
    document.body.append(picker)
    picker.showModal()
  })
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('w')
  await page.keyboard.type('wad')
  await expect(page.getByRole('textbox')).toHaveValue('wad')
  expect(await page.evaluate(() => window.commands.length)).toBe(2)
})

async function walkingPad(page: Page) {
  await page.evaluate(() => {
    const axes = [0, 0, 0, 0]
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [
        {
          axes,
          buttons,
          mapping: 'standard',
          id: 'test pad',
          index: 0,
          connected: true,
        },
      ],
    })
  })
  await outside(page)
  return (axes: number[], pressed: number[] = []) =>
    page.evaluate(
      ({ axes, pressed }) => {
        const pad = navigator.getGamepads()[0]!
        Object.assign(pad.axes, axes)
        pad.buttons.forEach((b, i) =>
          Object.assign(b, { pressed: pressed.includes(i), value: Number(pressed.includes(i)) }),
        )
        window.deck.update(window.display, true)
      },
      { axes, pressed },
    )
}

test('holding a flight button before moving the stick still lets the pilot walk', async ({
  page,
}) => {
  const poll = await walkingPad(page)
  for (const button of [6, 8, 10, 11, 14, 15]) {
    await poll([], [button])
    await poll([0, -1], [button])
    expect(await last(page), 'walking with button ' + button).toEqual({ ...neutral, forward: 1 })
    await poll([0, 0])
    expect(await last(page)).toEqual(neutral)
  }
  expect(await page.evaluate(() => window.commands.every((c) => c.type === 'walk'))).toBe(true)
})

test('gamepads arm at neutral, edge-trigger actions and require neutral again after pause', async ({
  page,
}) => {
  const poll = await walkingPad(page)
  await poll([1, -1, -1], [7])
  expect(await last(page)).toEqual({ ...neutral, forward: 1, strafe: 1, turn: -1, brisk: true })
  await publish(page, {}, false)
  expect(await last(page)).toEqual(neutral)
  await poll([1, -1, -1], [7])
  expect(await last(page)).toEqual(neutral)
  await poll([0, 0, 0])
  await poll([], [4])
  await poll([], [4])
  expect(await last(page)).toEqual({ type: 'guide', index: -1 })
  await poll([], [12])
  expect(await last(page)).toEqual({ type: 'face' })
  await outside(page, { canSample: true })
  await poll([], [13])
  expect(await last(page)).toEqual({ type: 'sample' })
  await poll([])
  await outside(page, { canBoard: true })
  await poll([], [13])
  expect(await page.evaluate(() => window.commands.map((c) => c.type))).toEqual([
    'walk',
    'walk',
    'guide',
    'face',
    'sample',
    'board',
  ])
})

test('field log follows a flight from the site through boarding into orbit, including other worlds', async ({
  page,
}) => {
  const samples = [sample, { ...sample, kind: 'core' as const, bodyId: 'moon', time: 18100 }]
  await publish(page, { samples })
  await outside(page)
  const log = page.getByRole('dialog', { name: 'Field log' })
  for (const excursion of [walk, null]) {
    await publish(page, { excursion })
    await button(page, 'Field log').tap()
    await expect(log.getByRole('listitem').first()).toContainText('Core · moon')
    await expect(log).toContainText('48.302000° N · 123.101000° W')
    await expect(log).toContainText('33.2 m altitude')
    await expect(log).toContainText('2000-01-01 17:01:04 TDB')
    await expect(log.getByTitle('18064.25 s from J2000 TDB')).toBeVisible()
    await button(page, 'Close field log').tap()
  }
  await publish(page, { phase: 'free', canFly: false })
  await button(page, 'Field log').press('Enter')
  await expect(log).toContainText('Vein · Earth')
  await publish(page, {}, false)
  await expect(log).toBeHidden()
  await publish(page, { samples: Array.from({ length: 2048 }, (_, i) => ({ ...sample, time: i })) })
  await button(page, 'Field log').tap()
  await expect(log.getByRole('listitem')).toHaveCount(12)
  await expect(log).toContainText('#2048')
  await button(page, 'Older').tap()
  await expect(log).toContainText('#2036')
  await button(page, 'Newer').tap()
  await expect(log).toContainText('#2048')
})

// Mount the real flight header and its styles. The blank canvas and sound
// options are fixture data. Only the integrated flight can verify framing.
test('the two banks leave the centre clear and preserve the header, audio and 44 px targets', async ({
  page,
  browserName,
}) => {
  await page.evaluate(async () => {
    for (const path of [
      'ui/hud.css',
      'ui/entry.css',
      'ui/compact.css',
      'ui/flightSpace.css',
      'audio/flightSound.css',
    ])
      await import('/src/' + path)
    const glass = 'glass'
    const hud: typeof Hud = await import('/src/ui/' + glass + '.ts')
    const root = document.querySelector('main')!
    const game = document.createElement('div')
    root.id = 'hud'
    root.append(game)
    game.innerHTML = `<div class="tgu with-entry landingOpen">${hud.glass(true, true)}</div>`
    game.querySelector('button.pause')!.ariaLabel = 'Pause'
    game.append(root.querySelector('.landingDeck')!)
    root.insertAdjacentHTML(
      'beforeend',
      `<div class="flight-sound"><span>Sound off</span>
      <button>Enable</button><button>Fly silent</button>
      <button class="soundOptions" aria-label="Sound options" aria-expanded="false">♫</button></div>`,
    )
    document.body.style.background = '#52606c'
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none'
    document.querySelector('canvas')!.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;outline:none'
  })
  await outside(page)
  await expect(page.locator('.tgu footer')).toBeHidden()
  const captures = process.env.TGU_DECK_CAPTURES
  for (const [width, height, base] of [
    [1280, 800],
    [390, 844],
    [390, 844, 34],
    [844, 390],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page
      .locator('.landingDeck')
      .evaluate(
        (element, base) =>
          (element as HTMLElement).style.setProperty('--base', base ? base + 'px' : ''),
        base,
      )
    await outside(
      page,
      width === 568
        ? {
            walker: { ...walker, distance: 1025 },
            distance: 985.3,
            shipDistance: 998.9,
            bearing: 174,
            message: 'Radio limit. Turn back towards the ship.',
          }
        : { selected: 0, distance: 12.5, shipDistance: 26.4 },
    )
    if (captures)
      await page.screenshot({
        path: `${captures}/${browserName}-walk-${width}${base ? '-inset' : ''}.png`,
      })
    await expect(button(page, 'Pause')).toBeVisible()
    await expect(button(page, 'Flights')).toBeVisible()
    await expect(page.locator('.ldRoute')).toBeVisible()
    for (const control of await page.locator('.ldPad button').all())
      await expect(control).toBeVisible()
    const faults = await page.evaluate(() => {
      const faults: string[] = []
      const navigator = document.querySelector<HTMLElement>('.ldRoute')!
      if (navigator.scrollWidth > navigator.clientWidth) faults.push('Ground readings overflow')
      for (const button of document.querySelectorAll<HTMLElement>('button,select')) {
        if (!button.getClientRects().length) continue
        const { left, top, width, height, right } = button.getBoundingClientRect()
        const label = button.ariaLabel || button.className || button.textContent
        if (width < 44 || height < 44) faults.push(label + ' too small')
        for (const x of [4, width - 4])
          for (const y of [4, height - 4]) {
            if (!button.contains(document.elementFromPoint(left + x, top + y)))
              faults.push(label + ' covered at ' + (left + x) + ',' + (top + y))
          }
        if (!button.closest('.ldField')) continue
        if (innerWidth < 760 && innerHeight >= innerWidth) {
          if (top < innerHeight * 0.62 - 1) faults.push(label + ' above reserved area')
        } else if (right > innerWidth * 0.39 && left < innerWidth * 0.61)
          faults.push(label + ' in centre')
      }
      return faults
    })
    expect.soft(faults, width + ' x ' + height + ' inset ' + (base ?? 0)).toEqual([])
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await publish(page, {
    samples: [sample],
    excursion: {
      ...walk,
      distance: 1.2,
      speed: 0,
      sites: [{ ...sites[0]!, sampled: true }, sites[1]!],
      message: 'Sample collected. Choose another site or the ship.',
    },
  })
  if (captures) await page.screenshot({ path: `${captures}/${browserName}-collected.png` })
  await button(page, 'Field log').tap()
  if (captures) await page.screenshot({ path: `${captures}/${browserName}-log.png` })
  await button(page, 'Close field log').tap()
  await page.evaluate(() => {
    Object.assign(window.display.reading, { gap: 0, vertical: 0, east: 0, north: 0, tilt: 0 })
    window.display = {
      ...window.display,
      excursion: null,
      throttle: 0,
      mode: 'manual',
      message: 'Aboard',
    }
    window.deck.update(window.display, true)
  })
  await expect(page.locator('.tgu footer')).toBeVisible()
  if (captures)
    await page
      .locator('.landingDeck')
      .screenshot({ path: `${captures}/${browserName}-onboard.png` })
})
