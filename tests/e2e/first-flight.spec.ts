import { expect, test, type Page } from '@playwright/test'
import { playerSelection } from '../../src/core/cloudProtocol.ts'
import { accountHeaders } from '../../tools/cloud/server.ts'
import { createHost, type Deployment } from '../../tools/host.ts'
import { issuer, key, listen, testStorage } from '../cloudFixture.ts'
import { advance, installClock } from '../lunar/clock'
import { reachable } from '../m6-onboarding/view'
import { saveApi } from '../../tools/cloud/api.ts'
import { flightStorage } from './flightStorage'
import { returnToControls } from './flightFocus'

test.use({ hasTouch: async ({ browserName }, use) => use(browserName === 'webkit') })

// Exercise the built app and its actual redirect options. Simulate only
// the identity provider and use an isolated cloud archive.
async function setup(
  page: Page,
  mode: 'account' | 'new-guest' | 'guest' | 'blocked-guest' = 'account',
) {
  const requests: string[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const store = testStorage()
  const cloud: NonNullable<Deployment['cloud']> = {
    host: '',
    key,
    headers: (interactive, agent) => accountHeaders(issuer, interactive, agent),
    api(req, res) {
      requests.push(req.method + ' ' + req.url)
      return serve(req, res)
    },
  }
  const hosts: string[] = []
  const server = createHost('dist', { hosts, cloud })
  const origin = await listen(server)
  const serve = saveApi({
    origin,
    issuer,
    storage: store.storage,
    authenticate: async (token) => (token === 'fixture' ? 'user_Pilot' : ''),
  })
  cloud.host = new URL(origin).host
  hosts.push(cloud.host)
  const external: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.origin !== origin) external.push(url.origin)
  })
  await page.addInitScript((mode) => {
    if (mode === 'blocked-guest') {
      // Install the same restrictions on /account and the new flight document.
      for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
        Object.defineProperty(window, key, {
          get() {
            throw new DOMException('Storage blocked', 'SecurityError')
          },
        })
      }
      return
    }
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ scale: 0.5, preset: 'low' }),
    )
    if (mode === 'guest') return
    if (mode === 'account') localStorage.setItem('tgu.firstOrbit.dismissed.v1', '1')
    const registered = sessionStorage.getItem('fixture') === 'created'
    const pilot = { id: 'user_Pilot', primaryEmailAddress: { emailAddress: 'pilot@example.com' } }
    const session = { id: 'sess_test', getToken: async () => 'fixture' }
    type Form = {
      routing: string
      initialValues?: { emailAddress?: string }
      forceRedirectUrl: string
    }
    type Push = (to: string, metadata: { windowNavigate(to: string): void }) => void
    let push: Push | undefined
    function navigate(to: string) {
      if (push) push(to, { windowNavigate: (url) => location.assign(url) })
      else location.assign(to)
    }
    function complete(to: string) {
      sessionStorage.setItem('fixture', 'created')
      // Clerk can navigate before the new session is visible to router callbacks.
      navigate(to)
      clerk.user = pilot
      clerk.session = session
    }
    function form(el: HTMLElement, options: Form, signup: boolean, other: string) {
      el.dataset.routing = options.routing
      const email = document.createElement('input')
      email.name = signup ? 'emailAddress' : 'identifier'
      email.setAttribute('aria-label', 'Email address')
      email.value = options.initialValues?.emailAddress ?? ''
      const change = document.createElement('a')
      change.textContent = signup ? 'Sign in' : 'Sign up'
      change.href = other
      change.onclick = (event) => {
        event.preventDefault()
        navigate(change.href)
      }
      const submit = document.createElement('button')
      submit.textContent = signup ? 'Create test pilot' : 'Sign in test pilot'
      submit.onclick = () => complete(options.forceRedirectUrl)
      el.append(email, submit, change)
    }
    const clerk = {
      user: registered ? pilot : null,
      session: registered ? session : null,
      async load(options: { signUpForceRedirectUrl?: string; routerPush?: Push }) {
        push = options.routerPush
        if (options.signUpForceRedirectUrl)
          sessionStorage.setItem('registration', options.signUpForceRedirectUrl)
      },
      mountSignIn(
        el: HTMLElement,
        options: Form & { signUpUrl: string; signUpForceRedirectUrl: string },
      ) {
        form(el, options, false, options.signUpUrl)
        el.dataset.signup = options.signUpForceRedirectUrl
      },
      mountSignUp(
        el: HTMLElement,
        options: Form & { signInUrl: string; signInForceRedirectUrl: string },
      ) {
        form(el, options, true, options.signInUrl)
        el.dataset.signin = options.signInForceRedirectUrl
        const existing = document.createElement('button')
        existing.textContent = 'Continue with existing Google account'
        existing.onclick = () => complete(options.signInForceRedirectUrl)
        el.append(existing)
      },
      unmountSignIn(el: HTMLElement) {
        el.replaceChildren()
      },
      unmountSignUp(el: HTMLElement) {
        el.replaceChildren()
      },
      async signOut() {
        sessionStorage.removeItem('fixture')
      },
    }
    Object.assign(window, { Clerk: clerk, __internal_ClerkUICtor: class {} })
  }, mode)
  return {
    origin,
    requests,
    external,
    errors,
    button: (name: string) => page.getByRole('button', { name, exact: true }),
    async capture(name: string) {
      const dir = process.env.TGU_CLOUD_EVIDENCE
      if (dir)
        await page.screenshot({ path: dir + '/' + test.info().project.name + '-' + name + '.png' })
    },
    selected: () =>
      page.evaluate((selection) => localStorage.getItem(selection), playerSelection(issuer)),
    async close() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await store.close()
    },
  }
}

test('a remembered pilot with an expired session can sign in from Continue playing', async ({
  page,
}) => {
  const { origin, button, selected, requests, errors, capture, close } = await setup(page)
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(origin)
    await page.evaluate((key) => localStorage.setItem(key, 'user_Pilot'), playerSelection(issuer))
    await page.reload()
    await expect(page.locator('.hero-note')).toHaveText('Cloud saves sync while signed in.')
    await page.getByRole('link', { name: 'Continue playing' }).first().click()
    await expect(button('Sign in')).toBeVisible({ timeout: 15000 })
    await expect(button('Check saves again')).toHaveCount(0)
    await expect(button('New flight')).toBeInViewport({ ratio: 1 })
    await capture('expired-390')
    await button('Sign in').click()
    await expect(page).toHaveURL(origin + '/account')
    await expect(button('Sign in test pilot')).toBeVisible()
    expect(await selected()).toBe('user_Pilot')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('an offline pilot can start a flight and resume a device save without signing in again', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, button, selected, requests, errors, close } = await setup(page)
  const active = () =>
    expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  try {
    await page.route(origin + '/api/saves**', (route) => route.abort())
    await page.goto(origin + '/account')
    await button('Sign in test pilot').click()
    await button('Continue to flight').click()
    await expect(button('Check saves again')).toBeVisible({ timeout: 15000 })
    await expect(button('Sign in')).toHaveCount(0)
    await button('New flight').click()
    await active()
    await button('Select target').click()
    await button('Moon').click()
    await button('Flights').click()
    await button('New & saved flights').click()
    await expect(page.locator('.flight-menu .autosave')).toContainText('Autosaved on this device')
    await expect(button('Load Exploration · Earth')).toBeEnabled()
    await page.reload()
    await active()
    await expect(page.locator('.mission')).toContainText('Offline · Resumed this device’s save')
    await expect(button('Check saves again')).toHaveCount(0)
    await expect(button('Sign in')).toHaveCount(0)
    await expect(button('Select target')).toHaveAccessibleDescription('Moon')
    // Leave the offline flight before reconnecting. Its live Clerk session
    // can still retry a sync until the flight document is gone.
    await page.goto(origin)
    await page.evaluate(() => sessionStorage.removeItem('fixture'))
    await page.unroute(origin + '/api/saves**')
    await page.getByRole('link', { name: 'Continue playing' }).first().click()
    await expect(button('Sign in')).toBeFocused({ timeout: 15000 })
    await expect(page.locator('#status')).toContainText('play offline')
    await button('Continue Exploration · Earth').click()
    await active()
    await expect(button('Select target')).toHaveAccessibleDescription('Moon')
    await button('Account').click()
    await expect(page.getByRole('dialog', { name: 'Account & saves' })).toContainText(
      'Sync paused · Sign in again',
    )
    expect(await selected()).toBe('user_Pilot')
    expect(await flightStorage(page, 'sol')).toBeNull()
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

async function switchToGuest(page: Page, origin: string) {
  await page.evaluate((key) => {
    sessionStorage.setItem('fixture', 'created')
    localStorage.setItem(key, 'user_Pilot')
  }, playerSelection(issuer))
  await page.addInitScript(() =>
    Object.defineProperty(indexedDB, 'databases', { value: undefined }),
  )
  await page.goto(origin + '/account')
  await page.getByRole('button', { name: 'Switch to guest' }).click()
}

test('Switch to guest resumes the guest archive even without database enumeration', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, button, requests, selected, close } = await setup(page)
  try {
    await page.goto(origin + '/play?mode=sandbox')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await button('Select target').click()
    await button('Moon').click()
    await button('Flights').click()
    await button('New & saved flights').click()
    await expect(page.locator('.flight-menu .autosave')).toContainText('Autosaved on this device')
    await expect(button('Load Sandbox')).toBeEnabled()
    await switchToGuest(page, origin)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    expect(await selected()).toBeNull()
    await expect(button('Select target')).toHaveAccessibleDescription('Moon')
    expect(requests).toEqual([])
  } finally {
    await close()
  }
})

test('Switch to guest resumes an automatic survey without database enumeration', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, requests, errors, selected, close } = await setup(page)
  try {
    await page.goto(origin + '/play')
    await page.getByRole('button', { name: /^Scan/ }).click()
    const read = () => flightStorage(page, 'sol')
    await expect.poll(async () => (await read())?.slot.surveys, { timeout: 15000 }).toBe(1)
    await switchToGuest(page, origin)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    expect(await selected()).toBeNull()
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled({ timeout: 60000 })
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('Switch to guest keeps the first briefing for absent and empty archives', async ({ page }) => {
  test.setTimeout(120000)
  const { origin, button, requests, errors, selected, close } = await setup(page, 'new-guest')
  try {
    await page.goto(origin)
    await switchToGuest(page, origin)
    const briefing = page.getByRole('heading', { name: 'Your first orbit' })
    await expect(briefing).toBeFocused()
    expect(await selected()).toBeNull()
    // The game cannot enumerate databases. Inspect the native list independently.
    expect(await page.evaluate(() => IDBFactory.prototype.databases.call(indexedDB))).toEqual([])
    await page.reload()
    await expect(briefing).toBeFocused()
    // An interrupted first flight can leave a database with no saved slots.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('thegreatunknown-archive', 1)
          request.onupgradeneeded = () => request.result.createObjectStore('slots')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            request.result.close()
            resolve()
          }
        }),
    )
    await switchToGuest(page, origin)
    await expect(briefing).toBeFocused()
    await button('Start tutorial').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', { timeout: 45000 })
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('signing up preserves the requested distant start through briefing and first save', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, button, requests, close } = await setup(page)
  try {
    const request = 'mode=unknown&galaxy=42'
    const welcome = '/account?welcome=1&' + request
    await page.goto(origin + '/account?' + request)
    await expect(page.locator('.identity > div')).toHaveAttribute('data-signup', welcome)
    expect(await page.evaluate(() => sessionStorage.getItem('registration'))).toBe(welcome)
    await page.getByRole('link', { name: 'Sign up' }).click()
    await expect(page).toHaveURL(origin + '/account?signup&' + request)
    await button('Create test pilot').click()
    await expect(page).toHaveURL(origin + welcome)
    await expect(page.getByLabel('Starting point')).toHaveValue('unknown')
    await expect(page.getByLabel('Seed', { exact: true })).toHaveValue('42')
    await expect(button('Launch The Great Unknown')).toHaveAccessibleDescription(/automatic/)
    await button('Launch The Great Unknown').click()
    await expect(page).toHaveURL(origin + '/play')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await expect(button('Select target')).toHaveAccessibleDescription('World 1')
    expect(requests.some((request) => request.startsWith('PUT'))).toBe(false)
    // An explicit launch remains a preview until the pilot acts.
    await page.getByRole('button', { name: /^Scan/ }).click()
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled({ timeout: 30000 })
    await button('Flights').click()
    await button('New & saved flights').click()
    await expect(page.locator('.flight-menu h2')).toHaveText('Exploration · The Great Unknown')
    await expect(page.locator('.flight-menu .current')).toContainText('Seed 42')
    await expect.poll(() => requests, { timeout: 30000 }).toContain('PUT /api/saves/unknown')
    expect(requests).not.toContain('PUT /api/saves/sol')
  } finally {
    await close()
  }
})

test('landscape briefing keeps the launch choices and cloud explanation above the fold', async ({
  page,
}) => {
  const { origin, button, capture, close } = await setup(page)
  try {
    await page.setViewportSize({ width: 844, height: 390 })
    await page.goto(origin + '/account?signup')
    await button('Create test pilot').click()
    await expect(page.getByRole('heading', { name: 'Welcome aboard' })).toBeVisible()
    for (const choice of [
      page.locator('#cloud-choice'),
      button('Start tutorial'),
      button('Fly on my own'),
    ])
      await expect(choice).toBeInViewport({ ratio: 1 })
    await capture('welcome-landscape')
  } finally {
    await close()
  }
})

test('Flights shows all ten choices on desktop and keeps Earth Return in Sol', async ({ page }) => {
  test.setTimeout(120000)
  const { origin, button, capture, close } = await setup(page)
  const picker = page.getByRole('dialog', { name: 'Flights', exact: true })
  const choices = picker.locator('.choices')
  const more = picker.getByText('More ↓')
  try {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto(origin + '/play')
    await button('Flights').click()
    await expect(choices.getByRole('button')).toHaveCount(10)
    for (const [name, labels] of [
      ['Pilot', ['New & saved flights', 'Account & saves']],
      ['Progress', ['Missions', 'Flight journal', 'Upgrades']],
      ['Flight deck', ['Landing controls', 'Space stations']],
      ['Explore', ['Photograph', 'Observatory', 'Earth Return']],
    ] as const) {
      const group = choices.getByRole('group', { name, exact: true })
      await expect(group.getByRole('button')).toHaveText([...labels])
    }
    await expect(button('New & saved flights')).toBeFocused()
    await expect(button('Earth Return')).toBeInViewport({ ratio: 1 })
    await expect(more).toBeHidden()
    expect(await choices.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)
    await capture('flights-desktop')
    await page.keyboard.press('ArrowRight')
    await expect(button('Landing controls')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(button('Space stations')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(button('Account & saves')).toBeFocused()
    await page.keyboard.press('m')
    await expect(button('Missions')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#space')).toBeFocused()

    await page.setViewportSize({ width: 390, height: 844 })
    await button('Flights').click()
    const trigger = (await page.locator('.tgu .flights').boundingBox())!
    expect((await picker.boundingBox())!.y).toBeGreaterThan(trigger.y + trigger.height)
    await expect(more).toBeHidden()
    for (const choice of await picker.getByRole('button').all()) {
      await expect(choice).toBeInViewport({ ratio: 1 })
      const box = (await choice.boundingBox())!
      expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44)
    }
    await capture('flights-phone')
    await page.keyboard.press('End')
    await expect(button('Earth Return')).toBeFocused()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(button('Earth Return')).toBeFocused()
    await expect(button('Earth Return')).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Home')
    await expect(more).toBeVisible()
    expect(await choices.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    await capture('flights-landscape')
    await page.keyboard.press('End')
    await expect(button('Earth Return')).toBeFocused()
    await expect(button('Earth Return')).toBeInViewport({ ratio: 1 })
    await expect(more).toBeHidden()
    await expect(picker.getByText('More ↑')).toBeVisible()
    await capture('flights-end')
    await page.keyboard.press('Home')
    await expect(button('New & saved flights')).toBeFocused()
    await expect(choices.getByRole('heading', { name: 'Pilot' })).toBeInViewport({ ratio: 1 })
    await expect(more).toBeVisible()
    await page.goto(origin + '/play?mode=unknown')
    await button('Flights').click()
    await expect(button('Observatory')).toBeVisible()
    await expect(button('Earth Return')).toHaveCount(0)
  } finally {
    await close()
  }
})

test('the header and hero open different Clerk forms and switching keeps the email in the tab', async ({
  page,
}) => {
  const { origin, requests, errors, button, selected, close } = await setup(page)
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  const email = page.getByRole('textbox', { name: 'Email address' })
  const panel = page.locator('.identity > div')
  const documents: string[] = []
  page.on('request', (request) => {
    if (request.isNavigationRequest()) documents.push(request.url())
  })
  try {
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto(origin)
    await expect(link('Sign in')).toBeInViewport({ ratio: 1 })
    const brand = await page.locator('.brand').boundingBox()
    const login = await link('Sign in').boundingBox()
    expect(login!.y).toBeLessThan(brand!.y + brand!.height)
    expect(login!.x).toBeGreaterThan(brand!.x + brand!.width)
    await link('Sign in').press('Enter')
    await expect(page).toHaveURL(origin + '/account')
    await expect(button('Sign in test pilot')).toBeVisible()
    await expect(panel).toHaveAttribute('data-routing', 'hash')
    await expect(panel).toHaveAttribute('data-signup', '/account?welcome=1')
    await expect(link('Sign up')).toHaveAttribute('href', '/account?signup')
    await email.fill('new@example.com')
    await link('Sign up').press('Enter')
    await expect(page).toHaveURL(origin + '/account?signup')
    await expect(button('Create test pilot')).toBeVisible()
    await expect(panel).toHaveAttribute('data-routing', 'hash')
    await expect(panel).toHaveAttribute('data-signin', '/account')
    await expect(email).toHaveValue('new@example.com')
    await email.fill('edited@example.com')
    await expect(link('Sign in')).toHaveAttribute('href', '/account')
    await link('Sign in').click()
    await expect(page).toHaveURL(origin + '/account')
    await expect(email).toHaveValue('edited@example.com')
    await page.goBack()
    await expect(button('Create test pilot')).toBeVisible()
    await page.goForward()
    await expect(button('Sign in test pilot')).toBeVisible()
    await expect(email).toHaveValue('edited@example.com')
    expect(documents).toEqual([origin + '/', origin + '/account'])
    expect(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state])),
    ).not.toContain('@')
    await button('Sign in test pilot').click()
    await expect(button('Continue to flight')).toBeVisible()
    await expect(button('Continue to flight')).toHaveAccessibleDescription(/automatic|autosave/i)
    expect(await selected()).toBeNull()
    await button('Sign out').click()
    await expect(page).toHaveURL(origin + '/')
    await page
      .getByRole('group', { name: 'Launch' })
      .getByRole('link', { name: 'Get started' })
      .click()
    await expect(page).toHaveURL(origin + '/account?signup')
    await expect(button('Create test pilot')).toBeVisible()
    await expect(email).toHaveValue('')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('an existing social account signing in from registration loads a new document', async ({
  page,
}) => {
  const { origin, button, selected, requests, close } = await setup(page)
  try {
    await page.goto(origin + '/account?signup')
    const landing = page.waitForResponse(origin + '/account')
    await button('Continue with existing Google account').click()
    expect((await landing).request().isNavigationRequest()).toBe(true)
    await expect(page).toHaveURL(origin + '/account')
    await expect(button('Continue to flight')).toBeVisible()
    await expect(button('Start tutorial')).toHaveCount(0)
    expect(await selected()).toBeNull()
    expect(requests).toEqual([])
  } finally {
    await close()
  }
})

test('guests can restart an interrupted lesson and replay after skipping without contacting Clerk', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120000)
  const { origin, button, requests, external, errors, selected, close } = await setup(page, 'guest')
  const phone = browserName === 'webkit'
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1240, height: 800 })
  const launch = async () => {
    await page.goto(origin)
    await page.getByRole('link', { name: 'Play as guest' }).first().click()
  }
  try {
    await launch()
    await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
    await expect(page.getByRole('listitem')).toHaveCount(3)
    await expect(page.getByRole('link', { name: /account/i })).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.locator('.boarding')).toContainText('in this browser')
    const dir = process.env.TGU_CLOUD_EVIDENCE
    if (dir)
      await page.screenshot({
        path: dir + '/' + test.info().project.name + '-guest.jpg',
        quality: 89,
      })
    if (phone) await button('Start tutorial').tap()
    else await button('Start tutorial').press('Enter')
    await expect(page).toHaveURL(origin + '/play')
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', { timeout: 45000 })
    await expect(page.locator('#space')).toBeFocused()
    await page.reload()
    await expect(button('Start lesson')).toBeVisible({ timeout: 45000 })
    await button('Start lesson').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan')
    await button('Skip lesson').click()
    await launch()
    await expect(button('Replay lesson')).toBeVisible({ timeout: 45000 })
    await button('Replay lesson').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan')
    expect(await selected()).toBeNull()
    expect(requests).toEqual([])
    expect(external).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('the lesson yields the scanner for both mission readings and resumes at Collect', async ({
  page,
  browserName,
}) => {
  test.setTimeout(150_000)
  const { origin, button, errors, capture, close } = await setup(page, 'guest')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.addInitScript(installClock)
  const action = browserName === 'webkit' ? 'tap' : 'click'
  const lesson = page.locator('.lesson')
  const scan = page.locator('.scan')
  const objective = page.locator('.tgu:visible .objectiveText')
  try {
    await page.goto(origin + '/play')
    await button('Start tutorial')[action]()
    await expect(lesson).toHaveAttribute('data-stage', 'scan', { timeout: 60_000 })
    await scan[action]()
    await advance(page, 260)
    await expect(lesson).toHaveAttribute('data-stage', 'collect')
    for (const name of ['Flights', 'Missions', 'Two bearings', 'Accept mission', 'Back to flight'])
      await button(name)[action]()
    await expect(scan).toHaveAccessibleName(/^Scan/)
    await expect(lesson).toBeHidden()
    await advance(page, 260)
    await expect(objective).toContainText('Scan at 1×')
    await capture('reading')
    await scan[action]()
    await advance(page, 260)
    await expect(objective).toContainText('First bearing recorded')
    await expect(lesson).toBeHidden()
    for (let i = 0; i < 4; i++) await button('Increase time warp')[action]()
    await advance(page, 480)
    await expect(objective).toContainText('Return to 1×')
    await expect(lesson).toBeHidden()
    for (let i = 0; i < 4; i++) await button('Decrease time warp')[action]()
    await expect(scan).toHaveAccessibleName(/^Scan/)
    await scan[action]()
    await advance(page, 260)
    await expect(scan).toHaveAccessibleName(/^Collect/)
    await expect(lesson).toHaveAttribute('data-stage', 'collect')
    await scan[action]()
    await expect(lesson).toHaveAttribute('data-stage', 'orbit')
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('a guest can review the original burn after collection, planning and an interrupted countdown', async ({
  page,
  browserName,
}) => {
  test.setTimeout(240_000)
  const { origin, button, requests, errors, capture, close } = await setup(page, 'guest')
  const phone = browserName === 'webkit'
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  // Keep the actual flight, editor and autosaves. Advance the countdown by
  // a known amount so a silently rescheduled T+60 cannot pass this check.
  await page.addInitScript(installClock)
  const press = (name: string) => (phone ? button(name).tap() : button(name).press('Enter'))
  const lesson = page.locator('.lesson')
  const stage = (step: string) =>
    expect(lesson).toHaveAttribute('data-stage', step, { timeout: 60_000 })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const revision = async () => (await flightStorage(page, 'sol'))?.slot.revision ?? 0
  const reload = async (previous: number) => {
    await expect.poll(revision, { timeout: 20_000 }).toBeGreaterThan(previous)
    await page.reload()
    await stage('offer')
    await expect(lesson).not.toContainText('Scan Earth')
    await expect(button('Abort burn')).toBeHidden()
    return revision()
  }
  try {
    await page.goto(origin + '/play')
    await press('Start tutorial')
    await stage('scan')
    if (phone) await page.locator('.scan').tap()
    else await page.keyboard.press('f')
    await stage('scanning')
    await advance(page, 260)
    await stage('collect')
    const surveyed = await reload(0)
    await expect(lesson).toContainText('Earth surveyed')
    await press('Resume lesson')
    await stage('collect')
    if (phone) await page.locator('.scan').tap()
    else await page.keyboard.press('c')
    await stage('orbit')
    const sampled = await reload(surveyed)
    await expect(lesson).toContainText('Dust collected')
    await reachable(button('Open Orbit'))
    await capture('sampled')
    await press('Open Orbit')
    await stage('edit')
    await press('Use 10 m/s')
    await press('Add burn')
    await stage('compare')
    const planned = await reload(sampled)
    await reachable(button('Review saved burn'))
    await press('Review saved burn')
    await stage('compare')
    await expect(chart.locator('[name=time]')).toHaveValue('60')
    await expect(button('Execute next burn')).not.toBeFocused()
    await press('Review burn')
    await stage('consent')
    await returnToControls(button('Execute next burn'), phone ? 'tap' : 'Enter')
    await stage('countdown')
    await advance(page, 180)
    await press('Pause')
    await stage('frozen')
    await expect(button('Hide tips')).toBeVisible()
    await press('Resume')
    await stage('countdown')
    await press('Abort burn')
    await stage('stopped')
    await reachable(button('Review saved burn'))
    await capture('stopped')
    await press('Review saved burn')
    await stage('compare')
    await press('Return to flight')
    await reload(planned)
    await reachable(button('Review saved burn'))
    await capture('saved-burn')
    await press('Review saved burn')
    await stage('compare')
    await expect(chart.locator('[name=time]')).toHaveValue('57')
    await expect(chart.locator('[name=prograde]')).toHaveValue('10')
    await expect(button('Execute next burn')).not.toBeFocused()
    await capture('review')
    await press('Execute next burn')
    await stage('countdown')
    if (phone) await page.setViewportSize({ width: 844, height: 390 })
    await reachable(button('Abort burn'))
    await reachable(button('Hide tips'))
    await expect(button('Hide tips')).toHaveAccessibleDescription(/Guidance continues/)
    await expect(button('Skip lesson')).toBeHidden()
    await capture('countdown')
    await press('Hide tips')
    await stage('replay')
    await reachable(button('Abort burn'))
    await press('Abort burn')
    await expect(button('Abort burn')).toBeHidden()
    await expect(button('Replay lesson')).toBeVisible()
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('inspecting a custom plan on reload and skipping the lesson keep the pilot’s burn', async ({
  page,
  browserName,
}) => {
  test.setTimeout(150_000)
  const { origin, button, errors, capture, close } = await setup(page, 'guest')
  const phone = browserName === 'webkit'
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1240, height: 800 })
  await page.addInitScript(installClock)
  const press = (name: string) => (phone ? button(name).tap() : button(name).press('Enter'))
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const verify = async () => {
    await expect(chart.locator('[name=prograde]')).toHaveValue('17')
    await expect(chart.locator('[name=normal]')).toHaveValue('3')
    await expect(chart.locator('[name=time]')).toHaveValue('90')
    await expect(button('Review saved burn')).toBeHidden()
    await expect(button('Review burn')).toBeHidden()
    await expect(button('Execute next burn')).not.toBeFocused()
  }
  try {
    await page.goto(origin + '/play?mode=sol')
    await expect(button('Start lesson')).toBeVisible({ timeout: 60_000 })
    await page.keyboard.press('m')
    await chart.locator('[name=prograde]').fill('17')
    await chart.locator('[name=normal]').fill('3')
    await chart.locator('[name=time]').fill('90')
    await press('Add burn')
    await expect(button('Execute next burn')).toBeEnabled()
    await expect
      .poll(async () => (await flightStorage(page, 'sol'))?.slot.revision)
      .toBeGreaterThan(0)
    await page.reload()
    await expect(button('Inspect plan')).toBeVisible({ timeout: 60_000 })
    await reachable(button('Inspect plan'))
    await capture('custom')
    await press('Inspect plan')
    await verify()
    await press('Skip lesson')
    await press('Return to flight')
    await expect(button('Abort burn')).toBeHidden()
    await page.reload()
    await expect(button('Replay lesson')).toBeVisible({ timeout: 60_000 })
    await press('Replay lesson')
    await press('Inspect plan')
    await verify()
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('a direct guest gets the same briefing once, without contacting Clerk or creating saves', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, button, requests, external, errors, selected, close } = await setup(page, 'guest')
  try {
    await page.setViewportSize({ width: 375, height: 667 })
    const link = origin + '/play?ref=guide#orbit'
    await page.goto(link)
    await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
    await expect(page.getByRole('listitem')).toHaveCount(3)
    await expect(page.locator('.boarding')).toContainText('in this browser')
    await expect(button('Start tutorial')).toBeInViewport({ ratio: 1 })
    await expect(button('Fly on my own')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.getByText(/Cloud saves/)).toHaveCount(0)
    expect(await page.evaluate(() => indexedDB.databases())).toEqual([])
    await button('Fly on my own').click()
    await expect(button('Replay lesson')).toBeVisible({ timeout: 45000 })
    await expect(page).toHaveURL(link)
    const saved = async () => (await flightStorage(page, 'sol'))?.slot.revision
    expect(await saved()).toBeUndefined()
    await page.goto(origin + '/play')
    await expect(button('Replay lesson')).toBeVisible({ timeout: 45000 })
    await button('Replay lesson').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan')
    expect(await selected()).toBeNull()
    expect(await saved()).toBeUndefined()
    expect(requests).toEqual([])
    expect(external).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('a direct tutorial survives an Earth download failure without storage', async ({ page }) => {
  test.setTimeout(150_000)
  const { origin, button, requests, errors, close } = await setup(page, 'blocked-guest')
  try {
    await page.setViewportSize({ width: 390, height: 740 })
    const link = origin + '/play?ref=guide#orbit'
    const earth = '**/worlds/earth/**'
    await page.route(earth, (route) => route.abort())
    await page.goto(link)
    await button('Start tutorial').click()
    await expect(page.locator('#status')).toContainText('Earth imagery could not load', {
      timeout: 45_000,
    })
    await page.unroute(earth)
    await page.locator('#retry').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', { timeout: 60_000 })
    await expect(page).toHaveURL(link)
    // An ordinary reload after flight must not reapply the failed launch.
    await page.reload()
    await expect(button('Start lesson')).toBeVisible({ timeout: 60_000 })
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('a pilot selected in another tab cannot inherit the guest’s launch', async ({ page }) => {
  const { origin, button, requests, errors, selected, close } = await setup(page, 'guest')
  const other = await page.context().newPage()
  try {
    await page.goto(origin + '/play?intro=1')
    await expect(button('Start tutorial')).toBeVisible()
    await other.goto(origin)
    await other.evaluate((key) => localStorage.setItem(key, 'user_Other'), playerSelection(issuer))
    await button('Start tutorial').click()
    await expect(page).toHaveURL(origin + '/')
    await expect(page.getByRole('link', { name: 'Continue playing' })).toHaveCount(2)
    expect(await selected()).toBe('user_Other')
    expect(
      await page.evaluate(() => localStorage.getItem('tgu.firstOrbit.dismissed.v1')),
    ).toBeNull()
    const header = page.locator('header [data-account]')
    await expect(header).toHaveAttribute('href', '/account?manage')
    await expect(page.locator('.hero-note')).toHaveText('Cloud saves sync while signed in.')
    await other.evaluate((key) => localStorage.removeItem(key), playerSelection(issuer))
    await expect(header).toHaveText('Sign in')
    await expect(header).toHaveAttribute('href', '/account')
    await expect(page.locator('.actions a:first-child')).toHaveText(['Get started', 'Get started'])
    await expect(page.locator('.hero-note')).toHaveText('Cloud saves for signed-in pilots.')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await other.close()
    await close()
  }
})

test('guest fallback works when both sign-in and storage are unavailable', async ({ page }) => {
  test.setTimeout(120000)
  const { origin, button, requests, errors, close } = await setup(page, 'blocked-guest')
  try {
    await page.route(issuer + '/**', (route) => route.abort())
    await page.goto(origin + '/account?signup')
    await expect(page.getByRole('status')).toContainText('Sign-in is unavailable')
    await button('Play as guest').click()
    await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
    expect(
      await page.evaluate(() =>
        (['localStorage', 'sessionStorage', 'indexedDB'] as const).every((key) => {
          try {
            return !window[key]
          } catch (error) {
            return error instanceof DOMException && error.name === 'SecurityError'
          }
        }),
      ),
    ).toBe(true)
    await button('Start tutorial').click()
    await expect(page).toHaveURL(origin + '/play')
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', { timeout: 45000 })
    await button('Skip lesson').click()
    await expect(button('Replay lesson')).toBeVisible()
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('a new pilot launches the real tutorial, surveys Earth and can replay the lesson', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120000)
  const phone = browserName === 'webkit'
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1240, height: 800 })
  const { origin, requests, errors, button, selected, capture, close } = await setup(page)
  const press = (name: string) => (phone ? button(name).tap() : button(name).press('Enter'))
  const stage = (name: string) =>
    expect(page.locator('.lesson')).toHaveAttribute('data-stage', name, { timeout: 20000 })
  try {
    // The account and guest paths must be clear even before the optional
    // returning-player script loads.
    await page.route('**/home-session.js', (route) => route.abort())
    await page.goto(origin)
    const note = page.locator('.intro .actions + [data-cloud]')
    await expect(note).toHaveText('Cloud saves for signed-in pilots.')
    await expect(note).toBeInViewport({ ratio: 1 })
    expect(
      await note.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getClientRects().length
      }),
    ).toBe(1)
    await capture('hero-' + page.viewportSize()!.width)
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/account',
    )
    for (const group of await page.locator('.actions').all()) {
      await expect(group.getByRole('link')).toHaveText(['Get started', 'Play as guest'])
      await expect(group.getByRole('link').first()).toHaveAttribute('href', '/account?signup')
      await expect(group.getByRole('link').last()).toHaveCSS('text-decoration-line', 'underline')
    }
    await page.getByRole('link', { name: 'Get started' }).last().click()
    await expect(page.getByRole('button')).toHaveText([
      'Create test pilot',
      'Continue with existing Google account',
      'Play as guest',
    ])
    await press('Create test pilot')
    await expect(page).toHaveURL(origin + '/account?welcome=1')
    await expect(page.getByRole('heading', { name: 'Welcome aboard' })).toBeFocused()
    expect(await page.evaluate(() => sessionStorage.getItem('registration'))).toBe(
      '/account?welcome=1',
    )
    await expect(page.locator('.pilot')).toHaveText('Signed in as pilot@example.com')
    await expect(button('Play as guest')).toBeVisible()
    await expect(button('Sign out')).toBeVisible()
    await expect(page.getByRole('listitem')).toHaveCount(3)
    for (const name of ['Start tutorial', 'Fly on my own']) {
      await expect(button(name)).toBeInViewport({ ratio: 1 })
      await expect(button(name)).toHaveAccessibleDescription(/automatic|autosave/i)
    }
    expect(await selected()).toBeNull()
    expect(requests).toEqual([])
    const dir = process.env.TGU_CLOUD_EVIDENCE
    if (dir)
      await page.screenshot({
        path: dir + '/' + test.info().project.name + '-welcome.jpg',
        quality: 89,
      })
    await press('Start tutorial')
    await expect(page).toHaveURL(origin + '/play')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await stage('scan')
    await expect(page.locator('.lesson')).toContainText('1/3')
    await expect(page.locator('.lesson em')).toHaveText(phone ? 'Tap Scan' : 'Scan · F')
    await expect(page.locator('.scan')).not.toHaveCSS('box-shadow', 'none')
    expect(await selected()).toBe('user_Pilot')
    if (dir)
      await page.screenshot({
        path: dir + '/' + test.info().project.name + '-survey.jpg',
        quality: 89,
      })
    if (phone) await page.locator('.scan').tap()
    else await page.keyboard.press('f')
    await stage('collect')
    await expect(page.locator('.lesson em')).toHaveText(phone ? 'Tap Collect' : 'Collect · C')
    if (phone) await page.locator('.scan').tap()
    else await page.keyboard.press('c')
    await stage('orbit')
    await expect(page.locator('.lesson')).toContainText('2/3')
    await expect(button('Open Orbit')).toBeInViewport({ ratio: 1 })
    if (phone) await button('Open Orbit').tap()
    else {
      await expect(page.locator('.lesson em')).toHaveText('Maps → Orbit · M')
      await page.keyboard.press('m')
    }
    await stage('edit')
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const speed = chart.locator('[name=prograde]')
    await speed.fill('11')
    await stage('correct')
    await press('Show control')
    await expect(speed).toBeFocused()
    await press('Use 10 m/s')
    await expect(speed).toHaveValue('10')
    await stage('add')
    await expect(chart.locator('.execute')).toBeDisabled()
    await press('Reset')
    await stage('edit')
    await press('Return to flight')
    await stage('orbit')
    await press('Skip lesson')
    await stage('replay')
    await press('Replay lesson')
    await stage('orbit')
    // The first PUT can precede the sample. Routine uploads can then wait
    // 20 seconds, so check the collected rewards and receipt together.
    await expect
      .poll(async () => (await flightStorage(page, 'sol', true))?.slot, { timeout: 60_000 })
      .toMatchObject({ surveys: 1, samples: 1, pending: undefined })
    expect(requests).toContain('PUT /api/saves/sol')
    expect(
      requests.every((request) => ['GET /api/saves', 'PUT /api/saves/sol'].includes(request)),
    ).toBe(true)
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('skip starts free flight, a different selection blocks launch, and sign-in bypasses setup', async ({
  page,
}) => {
  test.setTimeout(120000)
  const { origin, button, requests, errors, selected, close } = await setup(page)
  try {
    await page.goto(origin + '/account?signup')
    await button('Create test pilot').click()
    await expect(button('Start tutorial')).toBeVisible()
    await page.evaluate((key) => localStorage.setItem(key, 'user_Other'), playerSelection(issuer))
    await button('Start tutorial').click()
    await expect(page.getByRole('status')).toContainText('Your sign-in changed')
    expect(await selected()).toBe('user_Other')
    expect(requests).toEqual([])
    await page.reload()
    await button('Fly on my own').click()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await expect(button('Replay lesson')).toBeVisible()
    await button('Replay lesson').click()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan')
    await page.goto(origin + '/account?mode=sandbox')
    await expect(page.getByRole('heading', { name: 'Pilot account' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'First flight tutorial' })).toHaveAttribute(
      'href',
      '/account?welcome=1',
    )
    await page.getByRole('link', { name: 'First flight tutorial' }).click()
    await button('Play as guest').click()
    await expect(page).toHaveURL(origin + '/play')
    expect(await selected()).toBeNull()
    expect(errors).toEqual([])
  } finally {
    await close()
  }
})

test('briefing text scales cleanly at 200% browser text size without horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/play')
  await expect(page.locator('main.boarding h1')).toBeVisible({ timeout: 30_000 })
  const read = () =>
    page.evaluate(() => ({
      h1: parseFloat(getComputedStyle(document.querySelector('main.boarding h1')!).fontSize),
      body: parseFloat(
        getComputedStyle(document.querySelector('main.boarding .instructions p')!).fontSize,
      ),
      button: parseFloat(
        getComputedStyle(document.querySelector('main.boarding .options .primary')!).fontSize,
      ),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }))
  const before = await read()
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const after = await read()
  expect(after.h1).toBeGreaterThanOrEqual(before.h1 * 1.9)
  expect(after.body).toBeGreaterThanOrEqual(before.body * 1.9)
  expect(after.button).toBeGreaterThanOrEqual(before.button * 1.9)
  expect(after.overflow).toBeLessThanOrEqual(0)
})
