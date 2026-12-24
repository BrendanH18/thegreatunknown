// Playwright forces the page to stay visible even with a different tab
// in front. Drive a fresh Chrome profile over a private pipe instead.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import console from 'node:console'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } })
const directory = mkdtempSync(tmpdir() + '/tgu-warm-')
const chrome = spawn(
  'google-chrome',
  [
    '--headless',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-webgpu',
    '--enable-unsafe-swiftshader',
    '--window-size=740,540',
    '--user-data-dir=' + directory,
    '--remote-debugging-pipe',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'] },
)
const closed = once(chrome, 'exit')
const requests = new Map()
let serial = 0
let buffer = ''
chrome.stdio[4].setEncoding('utf8').on('data', (part) => {
  const replies = (buffer + part).split('\0')
  buffer = replies.pop()
  for (const reply of replies) {
    const { id, result, error } = JSON.parse(reply)
    if (!requests.has(id)) continue
    requests.get(id)(error ? Promise.reject(new Error(error.message)) : result)
    requests.delete(id)
  }
})

async function send(method, params = {}, sessionId) {
  assert.equal(chrome.exitCode, null)
  const id = ++serial
  const response = new Promise((accept) => requests.set(id, accept))
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  const timer = new globalThis.AbortController()
  const timeout = wait(30000, null, { signal: timer.signal }).then(() => {
    throw new Error('Chrome command timeout ' + method)
  })
  return Promise.race([response, timeout]).finally(() => timer.abort())
}

try {
  const { targetInfos } = await send('Target.getTargets')
  const { targetId } = targetInfos.find((t) => t.type === 'page')
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const tab = (method, params) => send(method, params, sessionId)
  async function read(expression) {
    const reply = await tab('Runtime.evaluate', { expression, returnByValue: true })
    assert.equal(reply.exceptionDetails, undefined)
    return reply.result.value
  }
  async function until(expression) {
    for (let i = 0; i < 200; i++) {
      if (await read(expression)) return
      await wait(100)
    }
    throw new Error('Flight condition not observed ' + expression)
  }
  await tab('Page.navigate', { url: 'http://127.0.0.1:4173/play?mode=sol' })
  await until("document.body?.dataset.flight === 'active'")
  await read(
    'window.changes = []; document.onvisibilitychange = () => changes.push(document.visibilityState); true',
  )
  for (const code of ['Backquote', 'KeyM']) {
    for (const type of ['keyDown', 'keyUp']) await tab('Input.dispatchKeyEvent', { type, code })
  }
  const telemetry = "document.querySelector('pre.telemetry')?.textContent"
  const draws = 'Number(' + telemetry + '?.match(/draws (\\d+)/)?.[1])'
  await until('/held true.*skipped [1-9]/.test(' + telemetry + ')')
  const before = await read(draws)
  assert(before > 0)
  const other = await send('Target.createTarget', { url: 'about:blank', newWindow: false })
  await send('Target.activateTarget', other)
  await until('document.hidden')
  await tab('Page.setWebLifecycleState', { state: 'frozen' })
  await wait(300)
  await tab('Page.setWebLifecycleState', { state: 'active' })
  await send('Target.activateTarget', { targetId })
  await until('!document.hidden && ' + draws + ' > ' + before)
  const changes = await read('window.changes')
  assert.deepEqual(changes, ['hidden', 'visible'])
  assert(await read("document.querySelector('input[name=prograde]') !== null"))
  assert.equal(await read("document.querySelector('.thrust').textContent"), '0%')
  console.log({ before, after: await read(draws), changes })
} finally {
  chrome.kill()
  await closed
  rmSync(directory, { recursive: true, force: true })
  await server.close()
}
