// Run with Node in Boat. All storage and device doubles belong to fresh browser contexts.
/* global window, document, navigator, localStorage, KeyboardEvent, Event, performance */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium, webkit } from '@playwright/test'
import { createServer } from 'vite'

const fixture = `<!doctype html><html lang="en"><title>W1 input probe</title>
<style>body{background:#091322;color:#edf6ff;font:18px system-ui;margin:32px}
canvas{display:block;border:1px solid #9fb1cd;margin:16px 0;touch-action:none}
pre{font:16px/1.65 monospace}
output{display:block;color:#ffd38e;margin-top:20px}input,button{font:inherit}</style>
<h1>Flight controls test</h1><canvas tabindex="0" aria-label="Drag to look"></canvas>
<label>Call sign <input></label> <button>Scan</button>
<dialog aria-modal="true"><button>Resume</button></dialog><output></output></html>`

async function setup() {
  const core = await import('/src/core/index.ts')
  const canvas = document.querySelector('canvas')
  canvas.focus()
  const actions = []
  const input = core.createInput(canvas, (action) => actions.push(action), core.defaultSettings())
  const out = {}
  function read() {
    input.read(out)
    return out
  }
  function key(code, options, type = 'keydown') {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, code, ...options })
    document.activeElement.dispatchEvent(event)
    return event.defaultPrevented
  }
  function check(condition, message) {
    if (!condition) throw new Error(message)
  }
  window.test = { input, actions, key, read, check, core }
}

async function keyboard() {
  const { input, actions, key, read, check } = window.test
  const release = (code) => key(code, {}, 'keyup')
  for (const code of ['KeyW', 'KeyA', 'KeyQ', 'KeyL', 'KeyI', 'KeyU', 'Space'])
    check(key(code), code)
  check(
    Object.values(read()).every((x) => x === 1),
    'positive axes',
  )
  for (const code of ['KeyS', 'KeyD', 'KeyE', 'KeyJ', 'KeyK', 'KeyO', 'KeyX']) key(code)
  check(
    Object.values(read()).every((x) => x === 0),
    'opposed and cut',
  )
  check(
    JSON.stringify(actions.splice(0)) ===
      '[{"type":"abortBurn"},{"type":"control","axis":"throttle","value":0}]',
    'cut dispatch',
  )
  input.rebind({ pitchUp: 'KeyF' })
  key('KeyW')
  key('KeyW', { repeat: true })
  key('KeyF')
  check(read().pitch === 1 && actions.length === 1 && actions.pop().type === 'scan', 'swap')
  document.addEventListener('keyup', (e) => e.stopPropagation(), { once: true })
  release('KeyF')
  check(!read().pitch, 'keyup during capture')
  input.rebind({})
  key('KeyW')
  check(read().pitch === 1, 'pitch held before Meta')
  document.addEventListener('keydown', (e) => e.stopPropagation(), { once: true })
  key('MetaLeft', { metaKey: true })
  check(!read().pitch, 'Meta down clears held pitch before UI capture')
  release('MetaLeft')
  check(!read().pitch, 'missing W release')
  key('Space')
  release('MetaRight')
  check(!read().throttle, 'Meta up alone clears thrust')
  key('KeyA')
  key('KeyF', { metaKey: true })
  check(!read().yaw, 'Meta chord without modifier event')
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'isComposing'])
    check(!key('KeyF', { [modifier]: true }), modifier)
  document.addEventListener('keydown', (e) => e.preventDefault(), { once: true })
  key('KeyF')
  check(!actions.length && !key('Tab'), 'UI capture and navigation')
  key('Space')
  key('Escape')
  key('Escape', { repeat: true })
  check(actions.length === 1 && actions.pop().type === 'pause' && !read().throttle, 'pause')
  const dialog = document.querySelector('dialog')
  dialog.addEventListener('keydown', () => dialog.close(), { once: true })
  dialog.showModal()
  check(!key('Escape') && !actions.length, 'modal close restores focus')
  const modal = document.createElement('section')
  modal.setAttribute('aria-modal', 'true')
  modal.hidden = true
  document.body.append(modal)
  key('Space')
  check(read().throttle, 'hidden modal')
  modal.hidden = false
  await Promise.resolve()
  check(!read().throttle, 'opening modal clears held thrust without a key event')
  check(!key('Space'), 'unfocused modal')
  modal.remove()
  key('Space')
  check(read().throttle, 'flight after modal removal')
  document.body.append(modal)
  modal.remove()
  check(!read().throttle, 'transient modal in one task')
  key('Space')
  document.body.append(modal)
  check(!read().throttle, 'modal insertion before observer delivery')
  modal.hidden = true
  key('Space')
  modal.hidden = false
  modal.hidden = true
  await Promise.resolve()
  check(!read().throttle, 'transient modal attribute')
  modal.remove()
  for (const type of ['blur', 'pagehide', 'visibilitychange']) {
    key('KeyW')
    check(read().pitch === 1, type)
    const target = type === 'visibilitychange' ? document : window
    target.dispatchEvent(new Event(type))
    window.dispatchEvent(new Event('focus'))
    if (type === 'pagehide') {
      check(!key('Space'), 'suspended until pageshow')
      window.dispatchEvent(new Event('pageshow'))
    }
    key('KeyW', { repeat: true })
    check(!read().pitch, type + ' reset')
  }
  for (const [code, type] of [
    ['KeyV', 'cycleView'],
    ['Digit0', 'recenter'],
    ['BracketLeft', 'slower'],
    ['BracketRight', 'faster'],
    ['KeyB', 'capture'],
    ['KeyC', 'collect'],
    ['Enter', 'execute'],
    ['Backquote', 'debug'],
  ]) {
    key(code)
    check(actions.pop().type === type, code)
  }
  for (const [code, panel] of [
    ['KeyM', 'orbit'],
    ['KeyN', 'system'],
    ['KeyG', 'galaxy'],
    ['Comma', 'settings'],
  ]) {
    key(code)
    check(actions.pop().panel === panel, code)
  }
  for (const [code, hold] of [
    ['KeyH', 'manual'],
    ['KeyZ', 'damp'],
    ['KeyP', 'prograde'],
    ['KeyR', 'retrograde'],
    ['KeyT', 'target'],
  ]) {
    key(code)
    check(actions.pop().hold === hold, code)
  }
  key('Space')
}

async function remap(page) {
  const defaults = await page.evaluate(() => window.test.core.defaultSettings().bindings)
  const duplicate = { ...defaults, thrust: 'KeyG' }
  const normalized = { ...duplicate, galaxy: 'Space' }
  const complete = { ...defaults, pitchUp: 'KeyS', pitchDown: 'KeyW', scan: 'KeyG', galaxy: 'KeyF' }
  const swapped = { ...complete, thrust: 'KeyG', scan: 'Space' }
  for (const [bindings, expected] of [
    [duplicate, normalized],
    [complete, complete],
    [swapped, swapped],
    [{ thrust: 'KeyG' }, normalized],
    [swapped, swapped],
    [duplicate, normalized],
    [{}, defaults],
  ]) {
    await page.evaluate((map) => {
      window.test.settings = { ...window.test.core.defaultSettings(), bindings: Object.freeze(map) }
    }, bindings)
    for (const volume of [0.3, 0.3, 0.9]) {
      await page.keyboard.down('w')
      const stored = await page.evaluate((level) => {
        const { core, input, settings, check, read } = window.test
        settings.volume = level
        input.rebind(settings.bindings)
        check(!read().pitch, 'rebind releases W')
        check(core.writeSettings(settings), 'write layout')
        return core.readSettings()
      }, volume)
      await page.keyboard.up('w')
      assert.deepEqual(stored.bindings, expected)
      assert.equal(stored.volume, volume)
      await page.keyboard.down('w')
      assert.equal(
        await page.evaluate(() => window.test.read().pitch),
        expected.pitchUp === 'KeyW' ? 1 : -1,
      )
      await page.keyboard.up('w')
      await page.keyboard.down(expected.thrust)
      assert.equal(await page.evaluate(() => window.test.read().throttle), 1)
      await page.keyboard.up(expected.thrust)
      assert.ok(await page.evaluate(() => Object.values(window.test.read()).every((x) => x === 0)))
      await page.keyboard.press(expected.scan)
      await page.keyboard.press(expected.galaxy)
      assert.deepEqual(await page.evaluate(() => window.test.actions.splice(0)), [
        { type: 'scan' },
        { type: 'panel', panel: 'galaxy' },
      ])
    }
  }
}

function gamepad() {
  const { actions, read, key, check } = window.test
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
  const pad = { index: 1, mapping: 'standard', connected: true, buttons, axes: [0.15, 0, 0, 0] }
  const pads = [null, pad]
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads })
  check(!read().yaw, 'dead zone')
  pad.axes = [-1, -0.575, 2, 1]
  buttons[0].pressed = buttons[4].pressed = buttons[13].pressed = true
  buttons[7].value = 1
  const { yaw, pitch, strafe, lift, roll, surge, throttle } = read()
  check(yaw === 1 && Math.abs(pitch - 0.5) < 1e-6 && strafe === 1 && lift === -1, 'sticks')
  check(roll === 1 && surge === -1 && throttle === 1, 'pad buttons')
  key('Space')
  buttons[1].pressed = true
  check(!read().throttle && !read().throttle && actions.length === 3, 'edge and cut')
  check(
    JSON.stringify(actions) ===
      '[{"type":"scan"},{"type":"abortBurn"},{"type":"control","axis":"throttle","value":0}]',
    'pad commands',
  )
  actions.length = 0
  pad.connected = false
  check(!read().yaw, 'disconnect')
  pad.connected = true
  check(!read().throttle && !actions.length, 'held on reconnect')
  pad.axes = [0, NaN, 0, 0]
  for (const b of buttons) {
    b.pressed = false
    b.value = 0
  }
  read()
  buttons[7].value = 1
  check(!read().throttle, 'invalid samples cannot arm')
  pad.axes[1] = 0
  check(!read().throttle, 'invalid sample recovery requires neutral')
  buttons[7].value = 0
  read()
  buttons[7].value = 1
  check(read().throttle === 1, 'recovery')
  document.querySelector('input').focus()
  check(!read().throttle, 'editing')
  document.querySelector('canvas').focus()
  check(!read().throttle, 'neutral required')
  buttons[7].value = 0
  read()
  key('KeyA')
  buttons[9].pressed = true
  check(!read().yaw && actions.pop().type === 'pause', 'pad pause clears keyboard immediately')
  Object.defineProperty(navigator, 'getGamepads', {
    value() {
      throw new Error('blocked')
    },
  })
  check(!read().throttle, 'permissions policy')
  delete navigator.getGamepads
}

function storage(label) {
  const { core, check, read, input, actions, key } = window.test
  const settings = core.defaultSettings()
  settings.volume = 5
  check(core.writeSettings(settings) && core.readSettings().volume === 1, 'storage')
  const name = localStorage.key(0)
  localStorage.setItem(name, '{"volume":0}'.padEnd(4097))
  check(core.readSettings().volume > 0, 'size limit')
  localStorage.removeItem(name)
  for (const size of [1048576, 16384, 256]) {
    const chunk = 'x'.repeat(size)
    try {
      for (let n = 0; n < 64; n++) localStorage.setItem(size + '-' + n, chunk)
    } catch (error) {
      check(error.name === 'QuotaExceededError', error.message)
    }
  }
  check(!core.writeSettings(settings), 'quota')
  localStorage.clear()
  Object.defineProperty(window, 'localStorage', {
    get() {
      throw new Error('blocked')
    },
  })
  check(!core.writeSettings(settings) && core.readSettings().volume < 1, 'denied storage')
  const start = performance.now()
  for (let i = 0; i < 10000; i++) read()
  const ms = performance.now() - start
  input.dispose()
  input.dispose()
  check(!key('KeyF') && !actions.length && !read().pitch, 'disposal')
  const report = document.createElement('pre')
  report.textContent = [
    label + '   /   10,000 idle reads in ' + ms.toFixed(1) + ' ms',
    'PASS   Repeated remaps, Meta and context menu recovery',
    'PASS   Text entry, modal close and pointer drag',
    'PASS   Simulated gamepad disconnect and recovery',
    'PASS   Storage size, quota and denied access',
  ].join('\n')
  document.querySelector('canvas').replaceWith(report)
  document.querySelector('output').textContent = 'All checks passed. Input listeners disposed.'
  return ms
}

async function run(browser, name) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/controls.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: fixture }),
  )
  await page.goto('http://127.0.0.1:5173/controls.html')
  await page.evaluate(setup)
  await page.keyboard.down('w')
  assert.equal(await page.evaluate(() => window.test.read().pitch), 1)
  await page.keyboard.press('Meta')
  assert.equal(await page.evaluate(() => window.test.read().pitch), 0)
  await page.keyboard.up('w')
  assert.equal(await page.evaluate(() => window.test.read().pitch), 0)
  await page.keyboard.down('Space')
  assert.equal(await page.evaluate(() => window.test.read().throttle), 1)
  await page.mouse.click(200, 180, { button: 'right' })
  assert.equal(await page.evaluate(() => window.test.read().throttle), 0)
  await page.keyboard.up('Space')
  await remap(page)
  await page.evaluate(keyboard)
  await page.locator('input').focus()
  await page.keyboard.type('wasd f')
  assert.equal(await page.locator('input').inputValue(), 'wasd f')
  assert.equal(await page.evaluate(() => window.test.read().throttle), 0)
  await page.locator('body > button').focus()
  await page.keyboard.press('Enter')
  await page.mouse.move(200, 180)
  await page.mouse.down()
  await page.mouse.move(150, 130)
  await page.mouse.up()
  await page.mouse.move(140, 120)
  assert.deepEqual(await page.evaluate(() => window.test.actions.splice(0)), [
    { type: 'look', yaw: 0.2, pitch: 0.2 },
  ])
  await page.evaluate(gamepad)
  const ms = await page.evaluate(storage, name + ' ' + browser.version())
  assert.deepEqual(errors, [])
  await page.screenshot({ path: 'artifacts/w1/focus/controls-' + name + '.png' })
  log(name, browser.version(), 'passed, 10k idle reads (ms)', ms)
}

const server = await createServer()
await server.listen()
try {
  for (const name of ['chromium', 'chrome', 'webkit']) {
    const browser =
      name === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: name })
    try {
      await run(browser, name)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
