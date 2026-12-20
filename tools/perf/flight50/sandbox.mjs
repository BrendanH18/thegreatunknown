// Exercise the real menu, wait for the last scene to retire, then inspect
// the flight and the downloaded photograph at the selected backing size.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'

function layers(report) {
  const result = report.match(/decoder +completed (\d+) +cancelled (\d+) +failed 0\b/)
  assert(result)
  return Number(result[1]) + Number(result[2])
}

async function settled(page, name, dir, expected = '') {
  const debug = page.locator('.telemetry')
  for (let attempt = 0; attempt < 80; attempt++) {
    await page.keyboard.press('Backquote')
    await debug.waitFor({ state: 'visible' })
    const report = await debug.textContent()
    await page.keyboard.press('Backquote')
    await debug.waitFor({ state: 'hidden' })
    if (
      report.includes('temporaryPreview false') &&
      report.includes(expected) &&
      report.includes('craftFinish baked') &&
      /skyDistantStars 8114 +skyDistantFade 1\b/.test(report) &&
      (name !== 'Moon' || report.includes('earthStatus ready'))
    ) {
      await writeFile(dir + '/' + name + '.txt', report)
      return report
    }
    await page.waitForTimeout(350)
  }
  throw Error('Unfinished Sandbox view at ' + name)
}

export async function sandbox(page, dir, backend, phone, zoom = false) {
  const { width, height } = page.viewportSize()
  const press = (control) => (phone ? control.tap() : control.click())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const use = (name) => press(button(name))
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.png' })
  await use('Fly silent')
  for (const name of zoom ? ['Moon'] : ['Jupiter', 'Moon', 'Mars', 'Saturn']) {
    await use('Flights')
    await use('New & saved flights')
    await use('New flight')
    const radio = page.getByRole('radio', { name, exact: true })
    await press(radio)
    assert(await radio.isChecked())
    const launch = page.locator('.launch[data-mode=sandbox]')
    await launch.scrollIntoViewIfNeeded()
    await shot(name + '-menu')
    await press(launch)
    assert.equal(
      await page.getByRole('alertdialog').locator('h3').innerText(),
      'Start Sandbox · ' + name + '?',
    )
    await use('Start flight')
    await page.locator('.flight-menu').waitFor({ state: 'hidden' })
    await page.locator('#space:focus').waitFor()
    const report = await settled(page, name, dir)
    assert(report.includes('backend ' + (backend === 'gpu' ? 'webgpu' : 'webgl2')))
    assert.match(report, /storageOverBudget false\b/)
    assert.match(report, /uploadMisses 0\b/)
    assert.match(report, /droppedSeconds 0\s/)
    assert.match(report, /mapFailures 0\b/)
    if (name === 'Moon') {
      assert.match(report, /earthDetail distant\b/)
      assert.match(report, /earth +status ready +detail 0 +maps 3 .*opticalTables false\b/)
      assert.match(report, /mapResidentBytes 4194307\b/)
      assert.match(report, /mapWrittenBytes 4194307\b/)
    }
    await page.locator('[data-scene-quality=temporary]').waitFor({ state: 'hidden' })
    assert.equal(
      await page.locator('.flight .state small:first-child').innerText(),
      name.toUpperCase(),
    )
    await shot(name + '-hud')
    if (zoom) {
      await use('Select target')
      await use('Earth')
      await use('Frame target · Earth')
      await shot('Earth-framed')
    }
    await use('Flights')
    await use('Photograph')
    await button('Hide ship').waitFor()
    await shot(name + '-camera')
    await use('Hide ship')
    if (zoom) {
      // Cancel on the first request for the larger set, well before
      // the capped uploads can complete. A 932px phone is tall enough
      // to cross the promotion threshold at maximum zoom.
      const url = '**/worlds/earth/day-4096.webp'
      const field = page.getByRole('slider', { name: 'Field of view' })
      await Promise.all([page.waitForRequest(url, { timeout: 15000 }), field.press('Home')])
      await field.press('End')
      await shot('Earth-cancelled')
      await page.locator('.tgu-photo [role=status]').evaluate((status) => {
        const observer = new globalThis.MutationObserver(() => {
          if (status.textContent.includes('Waiting for the view')) status.dataset.waited = 'yes'
        })
        observer.observe(status, { childList: true, subtree: true })
      })
    }
    await use('Capture')
    await button('Retake').waitFor()
    if (zoom) assert.equal(await page.locator('.tgu-photo [data-waited]').count(), 0)
    const pending = page.waitForEvent('download')
    await use('Download PNG')
    const path = dir + '/' + name + '-landscape.png'
    await (await pending).saveAs(path)
    const png = await readFile(path)
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), width)
    assert.equal(png.readUInt32BE(20), height)
    await use('Close')
    if (zoom) {
      const current = await settled(page, 'Earth-returned', dir, 'earthDetail distant')
      assert.match(current, /earth +status ready +detail 0 +maps 3 .*opticalTables false\b/)
      assert.match(current, /mapResidentBytes 4194307 +mapReservedBytes 0 +mapFailures 0\b/)
      // A decoder can finish before the first capped upload. The
      // cancelled lease must release all three layers in either case.
      assert.equal(layers(current), layers(report) + 3)
      await use('Flights')
      await use('Photograph')
      await use('Hide ship')
      const url = '**/worlds/earth/day-4096.webp'
      let release
      const gate = new Promise((resolve) => (release = resolve))
      await page.route(
        url,
        async (route) => {
          await gate
          await route.continue()
        },
        { times: 1 },
      )
      const field = page.getByRole('slider', { name: 'Field of view' })
      let status
      try {
        await Promise.all([page.waitForRequest(url, { timeout: 15000 }), field.press('Home')])
        await use('Capture')
        status = await page.locator('.tgu-photo [role=status]').innerText()
      } finally {
        release()
      }
      await button('Retake').waitFor({ timeout: 20000 })
      await shot('Earth-promoted')
      await use('Close')
      assert.match(status, /Waiting for the view/)
      const promoted = await settled(page, 'Earth-zoom', dir, 'earthDetail compact')
      assert.match(promoted, /earthPromoting false +pausedMapTransfers [1-9]/)
      assert.match(promoted, /uploadMisses 0\b/)
      assert.match(promoted, /earth +status ready +detail 1 +maps 6 .*opticalTables true\b/)
      assert.match(promoted, /mapResidentBytes 67108867 +mapReservedBytes 0 +mapFailures 0\b/)
    }
  }
}
