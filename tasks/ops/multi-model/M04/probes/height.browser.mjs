import { start } from './lib.mjs'
for (const [body, lat, lon] of [['mars', -4.5, 137.4], ['mars', -42, 70], ['moon', 15, 112]]) {
  const { browser, page, adv, text, key } = await start(`/play?seed=1&body=${body}&lat=${lat}&lon=${lon}`, { width: 1000, height: 640 })
  await adv(60); const deck = (await text('.landingDeck:not([hidden])')).slice(0, 70)
  await page.locator('#space').focus(); await key('y'); await page.waitForTimeout(300); await adv(40)
  console.log(body, lat, lon, '|', deck, '| AUTO', await text('.orbitNow'))
  if (lat === -4.5) await page.screenshot({ path: '/home/user/m04/height.png' })
  await browser.close()
}
