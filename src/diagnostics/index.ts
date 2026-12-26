import type { DeviceAction, MountDeviceTest } from '../core/contracts'
import {
  exportPacket,
  importPacket,
  interruptions,
  packetLimit,
  passLimit,
  score,
  type Evidence,
} from './report'
import { archiveSummary, report, saveLinks } from './results'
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
        <p>Temporary flight. No saves or uploads. Download your results before leaving this tab.</p>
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
        <p class="guide"></p>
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
          <p>Hide to fly. Tap Test to return. Save, load and travel are disabled in this flight.</p>
          <button class="pause"></button>
          <label><input type="checkbox"> Launch and steer</label>
          <label><input type="checkbox"> Scan a target</label>
          <label><input type="checkbox"> Open map and settings</label>
          <label><input type="checkbox"> Pause and resume</label>
          <button class="confirm primary" disabled>Confirm flight</button>
        </div>
        <button class="abort">Abort test</button>
        <button class="heat">Stop for heat or low power</button>
      </div>
      <div class="packet"></div>
      <button class="next" hidden>Add another test</button>
      <button class="reset" hidden>Clear results</button>
      <div class="results"></div>
      <details><summary>Check or combine saved reports</summary>
        <label>Choose JSON files from one device, browser and build<input type="file" multiple accept=".json,application/json"></label>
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
  const passes: Evidence[] = []
  const packet = get('.packet')
  let saved = new AbortController()
  let imported = new AbortController()
  let lifetime = new AbortController()
  let run = new AbortController()
  let disposed = false
  get('header span').textContent =
    `Flight lab v${build.scenarioVersion}   /   ${build.sha.slice(0, 8)}`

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
    const chrome = select('browser').value === 'chrome'
    get('.guide').textContent = touch
      ? 'Safari · run Manual flight and confirm the checklist.'
      : select('device').value === 'm-series-mac'
        ? 'Run Startup, High and Terrain in Safari and Chrome.' +
          (chrome ? ' Add Low and JS heap in Chrome.' : '')
        : select('device').value === 'integrated'
          ? 'Chrome · run Low and JS heap.'
          : select('device').value
            ? 'Descriptive results only. Hardware targets stay open.'
            : ''
    get('.hint').textContent = cold
      ? 'Save one result per fresh private session. Close all private windows between the three loads. Leave unknown network readings blank.'
      : mode.value === 'native'
        ? 'After 5 s, launch and steer. Scan, open the map and settings, pause and resume. Choose Test to finish.'
        : 'Each run starts with 5 s of refresh sampling. ' +
          (mode.value === 'terrain'
            ? 'Moon camera · 2560×1440. Instruments stay frozen in Earth orbit during descent and climb.'
            : 'Allow 15 s warm-up plus ' +
              (mode.value === 'heap' ? '10 min at 2560×1440.' : '60 s per run.'))
  }
  mode.onchange = select('browser').onchange = hint
  select('device').onchange = () => {
    const device = select('device').value
    if (['iphone', 'ipad', 'm-series-mac'].includes(device)) {
      select('os').value = device === 'iphone' ? 'ios' : device === 'ipad' ? 'ipados' : 'macos'
      if (!select('browser').value) select('browser').value = 'safari'
    }
    hint()
  }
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
  button('heat').onclick = () => run.abort('power')
  function collect(data: Evidence, title: string) {
    report(results, data, title, lifetime.signal)
    passes.push(data)
  }
  function offerPacket(container: HTMLElement, items: Evidence[], signal: AbortSignal) {
    if (items.length < 2) return
    const json = exportPacket(items)
    const summary = document.createElement('p')
    summary.textContent = `One file · ${items.length} attempts including any interruptions. Review the details below.`
    container.append(summary)
    saveLinks(
      container,
      json,
      `packet-${build.sha.slice(0, 8)}-${items[0]!.owner.browser}.json`,
      signal,
    )
  }
  function configure(adding: boolean) {
    for (const field of ['device', 'os', 'browser']) select(field).disabled = adding
    input('version').readOnly = adding
    button('next').hidden = true
    button('reset').hidden = !adding
    status.textContent = adding ? `${passes.length} attempts kept on this tab.` : ''
    form.hidden = false
    const startup = get<HTMLOptionElement>('[value=startup]')
    startup.disabled = passes.some((p) => p.scenario === 'startup')
    if (startup.disabled && mode.value === 'startup') mode.value = 'high'
    hint()
    fold(false)
    if (adding) mode.focus()
  }
  button('next').onclick = () => configure(true)
  button('reset').onclick = () => {
    lifetime.abort()
    saved.abort()
    passes.length = 0
    results.replaceChildren()
    packet.replaceChildren()
    lifetime = new AbortController()
    configure(false)
  }
  file.onchange = async () => {
    imported.abort()
    imported = new AbortController()
    const { signal } = imported
    const checked = get('.checked')
    checked.replaceChildren()
    const files = Array.from(file.files ?? [])
    if (!files.length) return
    let error = 'Invalid report. Select the original unedited JSON from this build.'
    try {
      if (files.length > passLimit || files.reduce((sum, f) => sum + f.size, 0) > packetLimit)
        throw new RangeError()
      const items: Evidence[] = []
      for (const f of files) {
        const json = await f.text()
        if (signal.aborted) return
        const header = JSON.parse(json)
        const data = header?.data ?? header?.reports?.[0]?.data
        if (header?.schema === 1 || data?.scenarioVersion === 1) {
          error =
            'Invalid report for v2. Archived v1 measurements used a different flight. Keep the original file and rerun this build.' +
            archiveSummary(data)
          throw new RangeError()
        }
        if (data?.sha && data.sha !== build.sha) {
          error =
            'Invalid report for this build. Choose files from ' +
            build.sha.slice(0, 8) +
            ' or rerun the tests here.'
          throw new RangeError()
        }
        items.push(...importPacket(json, build))
      }
      error =
        'Invalid report combination. Choose up to 24 attempts with matching device, system, browser and version.'
      if (files.length > 1) offerPacket(checked, items, signal)
      for (const item of items)
        report(checked, item, `Valid format · ${item.scenario} · unverified source`)
    } catch {
      if (!signal.aborted) checked.textContent = error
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
    // Validation skips the disabled network fields, so ignore their values too.
    const network = (field: HTMLInputElement) =>
      field.value && !field.disabled ? field.valueAsNumber : -1
    const startup = {
      ...base,
      scenario: 'startup' as const,
      result: {
        startupMs: adapter.startupMs,
        startupBytes: adapter.startupBytes,
        cold: adapter.cold,
        freshContext: input('fresh').checked,
        sameHost: input('same').checked,
        mbps: network(input('speed')),
        rttMs: network(input('rtt')),
      },
    }
    try {
      score(startup)
    } catch {
      status.textContent = 'Check browser version and build information.'
      return
    }
    const runs = ['high', 'low', 'terrain'].includes(scenario) ? 3 : 1
    if (passes.length + runs > passLimit) {
      status.textContent = 'Packet full. Save it and clear results before starting this test.'
      return
    }
    form.hidden = button('reset').hidden = packet.hidden = true
    status.setAttribute('aria-live', 'off')
    results.hidden = get('details').hidden = true
    get('section').scrollTop = 0
    let message = 'Test complete. Review and save locally. No automatic upload.'
    try {
      if (scenario === 'startup') collect(startup, 'Startup · one navigation')
      else
        for (let i = 1; i <= runs; i++) {
          const title = `${scenario} · ${i} of ${runs}`
          get('.running').hidden = false
          button('abort').focus()
          adapter.end()
          const observation = await measure(adapter, scenario, signal, {
            progress(text) {
              status.textContent = title + ' · ' + text
              if (!manual.hidden) updatePause()
            },
            launch(start) {
              status.textContent = 'Ready for manual flight'
              button('launch').hidden = false
              button('launch').focus()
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

          collect({ ...base, scenario, ...observation }, title)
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
      button('reset').hidden = results.hidden = get('details').hidden = packet.hidden = false
      if (!disposed) {
        saved.abort()
        saved = new AbortController()
        packet.replaceChildren()
        offerPacket(packet, passes, saved.signal)
        button('next').hidden = !passes.length || passes.length >= passLimit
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
      saved.abort()
      imported.abort()
      host.remove()
    },
  }
}
