import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function point(button: Locator, id: number) {
  const r = (await button.boundingBox())!
  return { id, x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

const actions = (page: Page) => page.evaluate(() => window.targetView.actions)
const frame = { type: 'frameTarget' }
const triggers = [
  ['frameTarget', ''],
  ['maps', 'Maps'],
  ['choose', 'Select target'],
  ['flights', 'Flights'],
] as const

for (const mode of ['default', 'journeys']) {
  test(
    mode + ' HUD keeps flight controls independent of concurrent pointer actions',
    async ({ page, browserName }, info) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('http://127.0.0.1:5173/tools/target-view/?' + mode)
      await expect(page.locator('.flights')).toHaveCount(Number(mode === 'journeys'))
      const canvas = page.locator('#space')
      const controls = page.locator('.controls')
      const dialog = page.getByRole('dialog')
      const held = page.locator('.held')
      const camera = page.getByRole('button', { name: /^Frame target · Moon$/ })
      const capture = async (name: string) => {
        if (process.env.TARGET_CAPTURE)
          await page.screenshot({
            path:
              'artifacts/w8/target-view-r3/touch/' +
              [info.project.name, mode, name].join('-') +
              '.png',
          })
      }

      if (browserName === 'chromium') {
        const cdp = await page.context().newCDPSession(page)
        const touch = (
          type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
          ...touchPoints: Awaited<ReturnType<typeof point>>[]
        ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
        await page.evaluate(() => {
          document.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'touch' && !e.isPrimary)
              document.body.dataset.second =
                (e.target as Element).closest('button')?.className ?? ''
          })
          document.addEventListener('touchend', (e) => {
            document.body.dataset.remaining = String(e.touches.length)
          })
        })
        for (const [axis, name] of [
          ['throttle', /^Thrust/],
          ['pitch', /^Pitch ↑/],
        ] as const) {
          const start = { type: 'control', axis, value: 1 }
          const stop = { ...start, value: 0 }
          for (const [trigger, picker] of triggers) {
            if (trigger === 'flights' && mode !== 'journeys') continue
            const button = page.locator('.' + trigger)
            for (const kind of ['drag', 'cancel', 'tap']) {
              if ((await controls.getAttribute('aria-expanded')) === 'false') await controls.tap()
              await page.evaluate(() => {
                window.targetView.actions.length = 0
                delete document.body.dataset.second
              })
              const first = await point(page.getByRole('button', { name }), 1)
              const second = await point(button, 2)
              await touch('touchStart', first)
              await touch('touchStart', first, second)
              await expect(page.locator('body')).toHaveAttribute('data-second', trigger)
              await expect(held).toHaveCount(1)
              await expect(button).not.toBeFocused()
              await expect(dialog).toHaveCount(0)
              expect(await actions(page)).toEqual([start])
              if (kind === 'cancel') {
                // CDP cancels the entire sequence, including the pilot's first finger.
                await touch('touchCancel')
              } else {
                // End only the second contact. A drag off the button cancels it
                // while the first finger still owns its original flight axis.
                const release = kind === 'drag' ? { ...second, x: 15, y: 330 } : second
                if (kind === 'drag') await touch('touchMove', first, release)
                await touch('touchEnd', release)
                await expect(page.locator('body')).toHaveAttribute('data-remaining', '1')
                await expect(held).toHaveCount(kind === 'drag' ? 1 : 0)
                if (process.env.TARGET_CAPTURE) {
                  const state = await page.evaluate(() => ({
                    trigger: document.body.dataset.second,
                    touches: document.body.dataset.remaining,
                    held: document.querySelector<HTMLElement>('.held')?.innerText,
                    focus: document.activeElement?.id || document.activeElement?.textContent,
                    actions: window.targetView.actions,
                  }))
                  console.log(mode, axis, kind, 'second released', JSON.stringify(state))
                }
                if (kind === 'drag') {
                  expect(await actions(page)).toEqual([start])
                  await expect(dialog).toHaveCount(0)
                  if (!picker) await capture(axis + '-retained')
                } else if (picker) {
                  await expect(dialog).toHaveAccessibleName(picker)
                  await expect(dialog.locator('button:focus')).toHaveCount(1)
                } else {
                  expect(await actions(page)).toEqual([start, stop, frame])
                  // Simulate an engine that follows pointerup with a compatibility click.
                  await button.dispatchEvent('click', { detail: 1 })
                }
                if (kind === 'drag' || !picker) await expect(canvas).toBeFocused()
                await touch('touchEnd', first)
                await expect(page.locator('body')).toHaveAttribute('data-remaining', '0')
              }
              if (kind === 'tap' && picker) await dialog.getByText('Cancel').tap()
              await expect(canvas).toBeFocused()
              await expect(held).toHaveCount(0)
              await expect(dialog).toHaveCount(0)
              await expect(page.locator('.name')).toHaveText('Moon')
              const actual = await actions(page)
              if (process.env.TARGET_CAPTURE)
                console.log(mode, axis, trigger, kind, JSON.stringify(actual))
              expect(actual).toEqual(
                kind === 'tap' && !picker ? [start, stop, frame] : [start, stop],
              )
              await page.keyboard.down('w')
              expect(await page.evaluate(() => window.targetView.keys())).toBe(1)
              await page.keyboard.up('w')
            }
          }
        }
      } else {
        // WebKit has no CDP. Keep the separate mouse-capture regression here.
        await controls.tap()
        await page.getByRole('button', { name: /^Thrust/ }).hover()
        await page.mouse.down()
        await expect(held).toHaveCount(1)
        await camera.tap()
        await page.mouse.up()
        await expect(canvas).toBeFocused()
        expect(await actions(page)).toEqual([
          { type: 'control', axis: 'throttle', value: 1 },
          { type: 'control', axis: 'throttle', value: 0 },
          frame,
        ])
      }

      // Subsequent primary taps, keyboard activation and live Abort still work.
      await page.evaluate(() => {
        window.targetView.actions.length = 0
        window.targetView.burn()
      })
      await camera.tap()
      await expect(canvas).toBeFocused()
      await camera.press('Space')
      await expect(canvas).toBeFocused()
      await capture('guidance')
      await page.getByRole('button', { name: 'Abort burn' }).tap()
      expect(await actions(page)).toEqual([frame, frame, { type: 'abortBurn' }])
      expect(errors).toEqual([])
    },
  )
}

// CDP's touchEnd with explicit points lifts only the named contacts. Test
// independently which finger went down first and which one came up first.
for (const mode of ['default', 'journeys']) {
  for (const [trigger, picker] of triggers) {
    if (trigger === 'flights' && mode !== 'journeys') continue
    test(`${mode} ${trigger} returns control after every contact order`, async ({
      page,
      browserName,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('http://127.0.0.1:5173/tools/target-view/?' + mode)
      const button = page.locator('.' + trigger)
      const tray = page.locator('.controls')
      const held = page.locator('.held')
      const dialog = page.getByRole('dialog')
      const canvas = page.locator('#space')
      async function finish(commit: boolean, axis: string) {
        if (commit && picker) {
          await expect(dialog).toHaveAccessibleName(picker)
          await expect(dialog.locator('button:focus')).toHaveCount(1)
          await dialog.getByText('Cancel').tap()
        }
        await expect(dialog).toHaveCount(0)
        await expect(held).toHaveCount(0)
        await expect(canvas).toBeFocused()
        await page.keyboard.down('w')
        const result = await page.evaluate(() => {
          const axes = [0, 0, 0, 0]
          const pad = {
            id: 'test',
            mapping: 'standard',
            index: 0,
            connected: true,
            axes,
            buttons: Array(17).fill({ pressed: false, value: 0 }),
          }
          Object.defineProperty(navigator, 'getGamepads', {
            configurable: true,
            value: () => [pad],
          })
          const { read, keys } = window.targetView
          const { pitch } = read()
          axes[0] = -1
          const { yaw } = read()
          Reflect.deleteProperty(navigator, 'getGamepads')
          return { pitch, yaw, keys: keys() }
        })
        await page.keyboard.up('w')
        expect(result).toEqual({ pitch: 1, yaw: 1, keys: 1 })
        const start = { type: 'control', axis, value: 1 }
        const stop = { ...start, value: 0 }
        // Check actual input before injecting a late compatibility click.
        await button.dispatchEvent('click', { detail: 1 })
        await expect(dialog).toHaveCount(0)
        await expect(canvas).toBeFocused()
        expect(await actions(page)).toEqual([
          ...(axis ? [start, stop] : []),
          ...(commit && !picker ? [frame] : []),
        ])
        return result
      }
      // All engines, including WebKit, must keep ordinary touch activation.
      await button.tap()
      await finish(true, '')
      if (browserName === 'chromium') {
        const cdp = await page.context().newCDPSession(page)
        const touch = (
          type: 'touchStart' | 'touchEnd' | 'touchMove' | 'touchCancel',
          ...touchPoints: Awaited<ReturnType<typeof point>>[]
        ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
        await page.evaluate(() => {
          document.addEventListener(
            'pointerdown',
            (e) => {
              if (e.pointerType === 'touch')
                document.body.dataset[e.isPrimary ? 'first' : 'second'] =
                  (e.target as Element).closest('button')?.className ?? (e.target as Element).id
            },
            true,
          )
          document.addEventListener(
            'touchend',
            (e) => (document.body.dataset.remaining = String(e.touches.length)),
          )
        })
        for (const axis of ['throttle', 'pitch', ''])
          for (const primary of [true, false]) {
            for (const release of ['hud', 'peer', 'drag-hud', 'drag-peer', 'cancel']) {
              if ((await tray.getAttribute('aria-expanded')) === 'false') await tray.tap()
              await page.evaluate(() => {
                window.targetView.actions.length = 0
                delete document.body.dataset.first
                delete document.body.dataset.second
                delete document.body.dataset.remaining
              })
              const hud = await point(button, primary ? 1 : 2)
              const otherId = primary ? 2 : 1
              const peer = axis
                ? await point(
                    page.getByRole('button', { name: axis === 'pitch' ? /^Pitch ↑/ : /^Thrust/ }),
                    otherId,
                  )
                : { id: otherId, x: 15, y: 330 }
              const first = primary ? hud : peer
              await touch('touchStart', first)
              await touch('touchStart', first, primary ? peer : hud)
              await expect(page.locator('body')).toHaveAttribute(
                primary ? 'data-first' : 'data-second',
                trigger,
              )
              if (!axis)
                await expect(page.locator('body')).toHaveAttribute(
                  primary ? 'data-second' : 'data-first',
                  'space',
                )
              await expect(held).toHaveCount(Number(!!axis))
              await expect(button).not.toBeFocused()
              await expect(dialog).toHaveCount(0)
              const drag = release.startsWith('drag')
              const commit = !primary && !drag && release !== 'cancel'
              if (release === 'cancel') await touch('touchCancel')
              else {
                const end = drag ? { ...hud, x: 85, y: 300 } : hud
                if (drag) await touch('touchMove', ...(primary ? [end, peer] : [peer, end]))
                const hudFirst = release.endsWith('hud')
                await touch('touchEnd', hudFirst ? end : peer)
                await expect(page.locator('body')).toHaveAttribute('data-remaining', '1')
                await expect(held).toHaveCount(Number(!!axis && hudFirst && !commit))
                if (!hudFirst || !commit) await expect(dialog).toHaveCount(0)
                if (
                  process.env.TARGET_CAPTURE &&
                  primary &&
                  axis === 'throttle' &&
                  release === 'hud'
                ) {
                  await page.screenshot({
                    path: `artifacts/w8/target-view-r3/touch/${info.project.name}-${mode}-${trigger}-primary.png`,
                  })
                }
                await touch('touchEnd', hudFirst ? peer : end)
                await expect(page.locator('body')).toHaveAttribute('data-remaining', '0')
              }
              const input = await finish(commit, axis)
              if (process.env.TARGET_CAPTURE)
                console.log(
                  'order',
                  JSON.stringify({
                    mode,
                    trigger,
                    peer: axis || 'canvas',
                    primary,
                    release,
                    commit,
                    input,
                    actions: await actions(page),
                  }),
                )
            }
          }
      }
      await expect(page.locator('.name')).toHaveText('Moon')
      expect(errors).toEqual([])
    })
  }
}
