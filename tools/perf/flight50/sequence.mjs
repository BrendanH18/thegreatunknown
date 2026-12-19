// Matched visual evidence from the shipping flight. Time passes in fixed
// tenths of a second or less. No changes to rendering or simulation code.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

export async function sequence(page, dir, backend, extended) {
  const { width, height } = page.viewportSize()
  const snap = (name) => page.screenshot({ path: dir + '/' + name + '.png' })
  const text = async (name) => {
    await page.keyboard.press('Backquote')
    const overlay = page.locator('.telemetry')
    await overlay.waitFor({ state: 'visible' })
    const report = await overlay.textContent()
    await page.keyboard.press('Backquote')
    await overlay.waitFor({ state: 'hidden' })
    await writeFile(dir + '/' + name + '.txt', report)
    assert.match(report, /droppedSeconds 0\s/)
    assert.match(report, /uploadMisses 0\s/)
    assert.match(report, /storageOverBudget false/)
    return report
  }
  async function picture(name) {
    await snap(name + '-hud')
    // Put the scene above the HUD without resizing its drawing buffer.
    const style = await page.addStyleTag({
      content: '#space{position:fixed!important;z-index:2147483647!important}',
    })
    await snap(name)
    await style.evaluate((node) => node.remove())
  }
  // Count actual submissions. A requestAnimationFrame callback can service
  // keyboard input while the previous image is still pending on the GPU.
  await page.evaluate((gpu) => {
    const w = globalThis
    w.draws = 0
    if (gpu) {
      const proto = w.GPUQueue.prototype
      const submit = proto.submit
      proto.submit = function (...args) {
        submit.apply(this, args)
        w.draws++
      }
    } else {
      const gl = w.document.getElementById('space').getContext('webgl2')
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        draw.apply(this, args)
        if (args[2] === 3 && !gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) w.draws++
      }
    }
  }, backend === 'gpu')
  async function advance(ms = 0) {
    const next = await page.evaluate((ms) => {
      const w = globalThis
      w.epoch += ms
      return w.draws + 3
    }, ms)
    await page.waitForFunction((n) => globalThis.draws >= n, next)
  }
  await advance()
  await picture('earth')
  await page.keyboard.down('Space')
  await advance(100)
  await advance(100)
  await advance(100)
  assert.equal(await page.locator('.thrust').textContent(), '100%')
  await picture('burn')
  await text('burn')
  await page.keyboard.up('Space')
  await advance(100)
  await advance(100)
  assert.equal(await page.locator('.thrust').textContent(), '0%')
  await picture('cut')
  await page.keyboard.press('v')
  await advance()
  await picture('cockpit')
  assert.match(await text('cockpit'), /cockpit true/)
  await page.keyboard.press('v')
  await advance()
  const pan = async (dx, dy) => {
    const x = Math.round(width / 2),
      y = Math.round(height / 2)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 4 })
    await page.mouse.up()
    await advance()
  }
  await pan(0, -241)
  await picture('stars')
  const dark = await text('stars')
  if (extended) {
    assert.match(dark, /skyDistantStars 8114/)
    assert(Number(/skyAdaptation ([\d.]+)/.exec(dark)?.[1]) > 0.9)
  }
  await pan(0, 241)
  await picture('return')
  await text('return')
}
