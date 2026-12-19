// Exercise the real menu, wait for the last scene to retire, then inspect
// the flight and the downloaded photograph at the selected backing size.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'

async function settled(page, name, dir) {
  const debug = page.locator('.telemetry')
  for (let attempt = 0; attempt < 80; attempt++) {
    await page.keyboard.press('Backquote')
    await debug.waitFor({ state: 'visible' })
    const report = await debug.textContent()
    await page.keyboard.press('Backquote')
    await debug.waitFor({ state: 'hidden' })
    if (
      report.includes('temporaryPreview false') &&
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

export async function sandbox(page, dir, backend, phone) {
  const { width, height } = page.viewportSize()
  const press = (control) => (phone ? control.tap() : control.click())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const use = (name) => press(button(name))
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.png' })
  await use('Fly silent')
  for (const name of ['Jupiter', 'Moon', 'Mars', 'Saturn']) {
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
      assert.match(report, /mapResidentBytes 4194307\b/)
      assert.match(report, /mapWrittenBytes 4194307\b/)
    }
    await page.locator('[data-scene-quality=temporary]').waitFor({ state: 'hidden' })
    assert.equal(
      await page.locator('.flight .state small:first-child').innerText(),
      name.toUpperCase(),
    )
    await shot(name + '-hud')
    await use('Flights')
    await use('Photograph')
    await button('Hide ship').waitFor()
    await shot(name + '-camera')
    await use('Hide ship')
    await use('Capture')
    await button('Retake').waitFor()
    const pending = page.waitForEvent('download')
    await use('Download PNG')
    const path = dir + '/' + name + '-landscape.png'
    await (await pending).saveAs(path)
    const png = await readFile(path)
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), width)
    assert.equal(png.readUInt32BE(20), height)
    await use('Close')
  }
}
