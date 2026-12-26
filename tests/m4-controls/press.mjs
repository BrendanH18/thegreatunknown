/* global document,window,console */
import assert from 'node:assert/strict'
import { build } from 'vite'
import { chromium, webkit } from '@playwright/test'

const bundle = await build({
  configFile: false,
  build: {
    write: false,
    lib: { entry: 'tests/m4-controls/panel.mjs', formats: ['iife'], name: 'deck' },
  },
})
const content = bundle[0].output[0].code
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({ hasTouch: true })
    const origin = 'http://127.0.0.1'
    await page.route(origin + '/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }),
    )
    await page.goto(origin + '/play')
    await page.addScriptTag({ content })
    const button = (name) => page.locator('[data-command="' + name + '"]')
    const offer = (state, actions) =>
      page.evaluate(([s, list]) => window.deck.offer(s, list), [state, actions])
    const tools = ['speed', 'reverse', 'pause', 'abort']
    for (const [width, height] of [
      [1280, 720],
      [390, 844],
      [844, 390],
      [320, 480],
    ]) {
      await page.setViewportSize({ width, height })
      const offered = [...tools, 'descend', 'defer', 'climb']
      await offer('offer', offered)
      const shown = await page
        .locator('[data-command]')
        .evaluateAll((list) => list.map((b) => b.dataset.command))
      assert.deepEqual(shown.sort(), offered.sort())
      const errors = await page.evaluate(() => {
        const problems = []
        for (const b of document.querySelectorAll('button')) {
          const r = b.getBoundingClientRect()
          if (r.width < 44 || r.height < 44) problems.push(b.textContent)
          for (const x of [r.left + 4, r.left + r.width / 2, r.right - 4])
            for (const y of [r.top + 4, r.top + r.height / 2, r.bottom - 4])
              if (!b.contains(document.elementFromPoint(x, y))) problems.push(b.textContent)
        }
        return problems
      })
      assert.deepEqual(errors, [], engine.name() + ' ' + width)
      await button('pause').tap()
      await button('reverse').press('Enter')
      await button('speed').press('Space')
      await offer('gate', [...tools, 'land', 'climb'])
      const r = await button('land').boundingBox()
      await page.mouse.move(r.x + 10, r.y + 10)
      await page.mouse.down()
      await offer('loading', ['abort'])
      await page.mouse.up()
      await offer('supported', ['speed', 'reverse', 'depart', 'sunset', 'abort'])
      await button('sunset').tap()
      await button('depart').click()
      assert.deepEqual(await page.evaluate(() => window.deck.sent.splice(0)), [
        'pause',
        'reverse',
        'speed',
        'sunset',
        'depart',
      ])
      console.log(engine.name(), width, height, 'touch, keyboard, revoked Land and hits passed')
    }
    for (const [reason, heading] of [
      ['Unstable landing', 'Landing stopped'],
      ['Unseparated', 'Liftoff stopped'],
      ['Internal diagnostic', 'Return interrupted'],
    ]) {
      await page.evaluate((value) => window.deck.offer('refused', ['close'], value), reason)
      assert.equal(await page.getByRole('heading').innerText(), heading)
      assert.doesNotMatch(await page.locator('.ri-brief').innerText(), /Internal diagnostic/)
    }
    // Railway still accepts /. On the public host the query can select the game.
    for (const path of ['/play', '/', '/?sound=check&x=1', '/play?x=a%2Bb&x=2']) {
      for (const command of ['restart', 'menu']) {
        await page.goto(origin + path)
        await page.addScriptTag({ content })
        await page.evaluate(() => {
          window.history.replaceState({ flightStarted: true }, '')
          window.deck.finish()
        })
        const link = page.getByRole('link', { name: 'Return to menu' })
        assert.equal(await button('restart').evaluate((b) => b === document.activeElement), true)
        assert.equal(await link.getAttribute('href'), path + '#flights')
        assert.doesNotMatch(await page.locator('body').innerText(), /Internal diagnostic/)
        const action = command === 'restart' ? button('restart') : link
        await Promise.all([page.waitForEvent('domcontentloaded'), action.click()])
        assert.equal(page.url(), origin + path + (command === 'menu' ? '#flights' : ''))
        assert.equal(await page.evaluate(() => window.history.state?.flightStarted), true)
      }
    }
  } finally {
    await browser.close()
  }
}
