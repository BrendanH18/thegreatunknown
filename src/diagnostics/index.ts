import type { DeviceAction, MountDeviceTest } from '../core/contracts'
import { importReport, interruptions, reportLimit, score, type Evidence } from './report'
import { report } from './results'
import { measure } from './run'
import './device.css'

export const mountDeviceTest: MountDeviceTest<HTMLElement> = (root, adapter) => {
  const host = document.createElement('aside')
  host.className = 'flight-test'
  host.setAttribute('aria-label', 'Device test')
  host.innerHTML = `
    <button hidden class="toggle" aria-label="Test checklist">Test</button>
    <section>
      <header><span></span><button class="fold">Hide</button></header>
      <h2 tabindex="-1">Device test</h2>
      <form autocomplete="off">
        <p>Use a temporary flight. Results stay here until you download or share them.</p>
        <div class="pair">
          <label>Device<select required class="device">
            <option value="">Choose device</option><option value="m-series-mac">M-series Mac</option>
            <option value="iphone">iPhone</option><option value="ipad">iPad</option>
            <option value="integrated">Integrated GPU</option><option value="boat">Boat</option>
            <option value="other">Other</option></select></label>
          <label>System<select required class="os">
            <option value="">Choose OS</option><option value="macos">macOS</option>
            <option value="ios">iOS</option><option value="ipados">iPadOS</option>
            <option value="windows">Windows</option><option value="linux">Linux</option>
            <option value="other">Other</option></select></label>
          <label>Browser<select required class="browser">
            <option value="">Choose browser</option><option value="safari">Safari</option>
            <option value="chrome">Chrome</option><option value="edge">Edge</option>
            <option value="firefox">Firefox</option><option value="webkit">WebKit</option>
            <option value="chromium">Chromium</option><option value="other">Other</option></select></label>
          <label>Version<input class="version" required maxlength="27" placeholder="e.g. 26.1"
            pattern="[0-9]{1,6}([.][0-9]{1,6}){0,3}" title="Numeric browser version"></label>
        </div>
        <label>Test<select class="mode">
          <option value="native">Manual flight · native size</option>
          <option value="startup">Startup · this navigation</option>
          <option value="high">High · 2560×1440 · 3 runs</option>
          <option value="low">Low · 1920×1080 · 3 runs</option>
          <option value="terrain">Terrain · High · 3 runs</option>
          <option value="heap">JS heap · High · 10 min</option>
        </select></label>
        <p class="hint"></p>
        <div class="cold" hidden>
          <label><input class="fresh" type="checkbox"> New browser context</label>
          <label><input class="same" type="checkbox"> Measured separately on this host</label>
          <div class="pair">
            <label>Download speed (Mbit/s)<input class="speed" type="number" min="0" max="1e12" step="any"></label>
            <label>Round-trip time (ms)<input class="rtt" type="number" min="0" max="1e12" step="any"></label>
          </div>
        </div>
        <label><input class="attest" type="checkbox" required> I confirm the device and browser</label>
        <label><input type="checkbox" class="power"> Normal power and temperature</label>
        <button class="primary">Start test</button>
      </form>
      <strong role="status"></strong>
      <div class="running" hidden>
        <p>Keep this tab visible. Abort if the device overheats or enters low power mode.</p>
        <button class="launch primary" hidden>Launch flight</button>
        <div class="manual" hidden>
          <p>Hide this panel to fly. Tap Test to return.</p>
          <button class="pause"></button>
          <label><input type="checkbox"> Launch and steer</label>
          <label><input type="checkbox"> Scan a target</label>
          <label><input type="checkbox"> Open map and settings</label>
          <label><input type="checkbox"> Pause and resume</label>
          <button class="confirm primary" disabled>Confirm flight</button>
        </div>
        <button class="abort">Abort test</button>
      </div>
      <div class="results"></div>
      <button class="reset" hidden>Clear results and test again</button>
      <details><summary>Check a saved report</summary>
        <label>JSON from this build<input type="file" accept=".json,application/json"></label>
        <div class="checked" role="status"></div>
      </details>
    </section>`
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    host.querySelector<T>(selector)!
  const input = (name: string) => get<HTMLInputElement>('.' + name)
  const select = (name: string) => get<HTMLSelectElement>('.' + name)
  const button = (name: string) => get<HTMLButtonElement>('.' + name)
  const build = { sha: adapter.sha, scenarioVersion: adapter.scenarioVersion }
  const form = get<HTMLFormElement>('form')
  const status = get('strong'),
    results = get('.results'),
    manual = get('.manual')
  const mode = select('mode')
  const file = get<HTMLInputElement>('[type=file]')
  const checks = Array.from(manual.querySelectorAll('input'))
  let lifetime = new AbortController()
  let run = new AbortController()
  let disposed = false
  get('header span').textContent = `Flight lab   /   ${build.sha.slice(0, 8)}`

  function fold(hidden: boolean) {
    get('section').hidden = hidden
    button('toggle').hidden = !hidden
    if (hidden) {
      if (host.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    } else {
      get('h2').focus({ preventScroll: true })
      get('section').scrollTop = 0
    }
  }
  button('toggle').onclick = () => fold(false)
  button('fold').onclick = () => fold(true)
  function escape(e: KeyboardEvent) {
    if (
      e.key !== 'Escape' ||
      e.defaultPrevented ||
      get('section').hidden ||
      e.target instanceof HTMLSelectElement ||
      document.querySelector('dialog[open]')
    )
      return
    e.preventDefault()
    e.stopPropagation()
    fold(true)
  }
  window.addEventListener('keydown', escape, true)
  function hint() {
    const cold = mode.value === 'startup'
    get('.cold').hidden = !cold
    input('speed').disabled = input('rtt').disabled = !cold
    const touch = ['iphone', 'ipad'].includes(select('device').value)
    get('.hint').textContent = cold
      ? 'Export once per fresh context. Three uncached loads required.'
      : mode.value === 'native'
        ? (touch ? 'Use Safari and touch controls. ' : '') +
          'Check steering, scan, map, settings and pause. Then save the file.'
        : 'Each run starts with 5 s of refresh sampling. ' +
          (mode.value === 'terrain'
            ? 'Approach and ascend at 2560×1440.'
            : 'Allow 15 s warm-up plus ' +
              (mode.value === 'heap' ? '10 min at 2560×1440.' : '60 s per run.'))
  }
  mode.onchange = select('device').onchange = hint
  hint()
  manual.onchange = () => {
    button('confirm').disabled = !checks.every((c) => c.checked)
  }
  button('pause').onclick = () => {
    if (manual.hidden || disposed) return
    const action: DeviceAction = { type: 'pause' }
    adapter.dispatch(action)
    updatePause()
  }
  function updatePause() {
    button('pause').textContent = adapter.read().flight.paused ? 'Resume flight' : 'Pause flight'
  }
  button('abort').onclick = () => run.abort()
  button('reset').onclick = () => {
    lifetime.abort()
    results.replaceChildren()
    lifetime = new AbortController()
    status.textContent = ''
    form.hidden = false
    button('reset').hidden = true
    fold(false)
  }
  file.onchange = async () => {
    const checked = get('.checked')
    checked.replaceChildren()
    const f = file.files?.[0]
    if (!f) return
    try {
      if (f.size > reportLimit) throw new RangeError()
      const json = await f.text()
      if (disposed || file.files?.[0] !== f) return
      const data = importReport(json, build)
      report(checked, data, `Valid format · ${data.scenario} · unverified source`)
    } catch {
      checked.textContent = 'Invalid report, build or scenario version.'
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault()
    if (form.hidden || disposed || !form.reportValidity()) return
    const scenario = mode.value as Evidence['scenario']
    run = new AbortController()
    const { signal } = run
    const owner = {
      device: select('device').value,
      os: select('os').value,
      browser: select('browser').value,
      version: input('version').value,
      attested: input('attest').checked,
      normalPower: input('power').checked,
    } as Evidence['owner']
    const base = { ...build, owner }
    const startup = {
      ...base,
      scenario: 'startup' as const,
      result: {
        startupMs: adapter.startupMs,
        startupBytes: adapter.startupBytes,
        cold: adapter.cold,
        freshContext: input('fresh').checked,
        sameHost: input('same').checked,
        mbps: input('speed').value ? input('speed').valueAsNumber : -1,
        rttMs: input('rtt').value ? input('rtt').valueAsNumber : -1,
      },
    }
    try {
      score(startup)
    } catch {
      status.textContent = 'Check browser version and build information.'
      return
    }
    form.hidden = true
    status.setAttribute('aria-live', 'off')
    results.hidden = get('details').hidden = true
    get('section').scrollTop = 0
    const runs = ['high', 'low', 'terrain'].includes(scenario) ? 3 : 1
    let message = 'Test complete. Review and save each file. No automatic upload.'
    try {
      if (scenario === 'startup')
        report(results, startup, 'Startup · one navigation', lifetime.signal)
      else
        for (let i = 1; i <= runs; i++) {
          const title = `${scenario} · ${i} of ${runs}`
          get('.running').hidden = false
          button('abort').focus()
          const observation = await measure(adapter, scenario, signal, {
            progress(text) {
              status.textContent = title + ' · ' + text
              if (!manual.hidden) updatePause()
            },
            launch(start) {
              status.textContent = 'Ready for manual flight'
              button('launch').hidden = false
              button('launch').onclick = () => {
                button('launch').hidden = true
                start()
              }
            },
            manual(confirm) {
              updatePause()
              for (const c of checks) c.checked = false
              button('confirm').disabled = true
              button('confirm').onclick = confirm
              manual.hidden = false
              fold(true)
            },
          })
          if (disposed) return

          report(results, { ...base, scenario, ...observation }, title, lifetime.signal)
          const { result, interruption } = observation
          const issue = typeof result === 'string' ? result : result.issue
          if (issue) {
            message =
              (interruption ? interruptions[interruption] : issue) +
              ' · remaining measurements unknown'
            break
          }
        }
    } catch {
      message = 'Unable to verify measurements · unknown'
    } finally {
      button('launch').onclick = button('confirm').onclick = null
      get('.running').hidden = manual.hidden = button('launch').hidden = true
      button('reset').hidden = results.hidden = get('details').hidden = false
      if (!disposed) {
        fold(false)
        status.setAttribute('aria-live', 'polite')
        status.textContent = message
      }
    }
  }
  root.append(host)
  return {
    dispose() {
      disposed = true
      window.removeEventListener('keydown', escape, true)
      run.abort()
      lifetime.abort()
      host.remove()
    },
  }
}
