// Only constant geometry and labels here. All flight text goes through textContent.
function icon(path: string, width = 24) {
  return `<svg aria-hidden="true" width="${width}" height="${width}" viewBox="0 0 24 24">
    <path d="${path}"/></svg>`
}

const ticks = Array.from(
  { length: 41 },
  (_, i) => `<path transform="rotate(${i * 6 - 120})" d="M0 -49v${i % 5 ? 3 : 7}"/>`,
).join('')

export const horizon = `<svg aria-hidden="true" width="44" height="40" viewBox="0 0 44 40">
        <path d="M2 30Q17 9 42 21M6 35Q22 17 39 26"/>
        <path fill="var(--gold)" stroke="none" d="M27 0q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9"/>
      </svg>`

export const settingsIcon = icon(
  'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h5m4 0h9M7 4h4v4H7zM14 10h4v4h-4zM8 16h4v4H8z',
)

export const glass = (journeys: boolean, accounts = false) => `
  <div class="guidance" role="group" aria-label="Burn guidance" hidden>
    <b class="phase" role="status"><span class="program"></span><span class="dot"> · </span><span class="step"></span></b>
    <div><small>Ignition</small><span class="ignition"></span></div>
    <div><small>Duration</small><span class="duration"></span></div>
    <div><small>Off axis</small><span class="pointing"></span></div>
    <div><small>Δv left</small><span class="remaining"></span></div>
    <button class="abort">Abort burn</button>
  </div>
  <header>
    <div class="brand">
      ${horizon}
      <strong>The Great Unknown</strong>
      ${
        accounts
          ? `<button class="account" aria-label="Account" title="Pilot account and cloud saves" aria-haspopup="dialog">
          ${icon('M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2', 21)}
          <span>Account</span>
        </button>`
          : ''
      }
    </div>
    <div class="warp" role="group" aria-label="Time warp">
      <button class="slower">${icon('m12 6-6 6 6 6m6-12-6 6 6 6', 20)}</button>
      <div><small>Time warp</small><b class="factor"></b></div>
      <button class="faster">${icon('m6 6 6 6-6 6m6-12 6 6-6 6', 20)}</button>
    </div>
    <nav aria-label="Flight tools">
      <button class="cycleView">${icon('M2 12Q12-3 22 12 12 27 2 12ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0')}<span></span></button>
      <button class="recenter">${icon('M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m13-5v4a1 1 0 0 1-1 1h-4M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0')}</button>
      <button class="openAutopilot" aria-haspopup="dialog">${icon('M7 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0h4c8 0 0-12 8-12m-3-3 3 3-3 3')}<span>Autopilot</span></button>
      <button class="maps" aria-haspopup="dialog" aria-label="Open map" title="Orbit, System and Galaxy charts · Autopilot">${icon('M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M5 13C-6 24 7 19 17 12S21 4 16 6')}<span>Maps</span></button>
      ${journeys ? `<button class="flights" aria-haspopup="dialog" title="New and saved flights, journal and upgrades">Flights${icon('m5 9 7 7 7-7', 16)}</button>` : ''}
      <button class="settings" aria-haspopup="dialog">${settingsIcon}</button>
      <button class="pause">${icon('M9 5v14M15 5v14')}${icon('M7 4v16l12-8Z')}</button>
    </nav>
  </header>
  <div class="mission" role="status">
    ${icon('m12 2 10 10-10 10L2 12Z M10 12h4m-2-2v4', 18)}
    <div><small></small><div class="objective"><span class="objectiveText"></span><span class="cancelReminder"></span></div></div>
  </div>
  <svg class="bore" aria-hidden="true" viewBox="-44 -20 88 40">
    <path d="M-41 0h20l5 5M41 0H21l-5 5M-7-11Q0-15 7-11M-7 11Q0 15 7 11"/>
    <circle r="1.6" fill="currentColor" stroke="none"/>
  </svg>
  <footer>
    <div class="flight">
      <div class="dial">
        <svg aria-hidden="true" viewBox="-50 -50 100 100">
          ${ticks}
          <path class="track" d="M-32.91 19a38 38 0 1 1 65.82 0"/>
          <path class="power" pathLength="100" d="M-32.91 19a38 38 0 1 1 65.82 0"/>
        </svg>
        <small>Throttle</small><b class="thrust"></b>
      </div>
      <div class="state"><small></small><small></small></div>
      <div><small class="altLabel">Altitude</small><b class="alt"></b><span class="altUnit"></span></div>
      <div><small>Speed</small><b class="speed"></b><span class="speedUnit"></span></div>
      <div class="fuel">Fuel  <span class="mass"></span></div><div class="reserve"></div>
    </div>
    <button class="controls" aria-expanded="false">
      ${icon('M2 5h20v14H2zM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 15h8', 21)} Controls
    </button>
    <div class="target">
      <button class="choose" aria-haspopup="dialog" aria-label="Select target" aria-describedby="target-name">
        <svg width="49" height="49" viewBox="-26 -26 52 52" aria-hidden="true">
          <path d="M-24-16v-8h8m32 0h8v8m0 32v8h-8m-32 0h-8v-8"/>
          <g transform="rotate(-23)"><circle r="17"/><ellipse rx="8" ry="17"/>
          <path d="M-17 0h34M-14-10q14 4 28 0M-14 10q14-4 28 0"/></g>
        </svg>
        <span><small>Target</small><b class="name" id="target-name"></b></span>
        ${icon('m5 9 7 7 7-7', 18)}
      </button>
      <button class="frameTarget" disabled aria-label="Frame target"
        title="Centre the exterior camera once without turning the ship">
        ${icon('M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0', 22)}
        Frame
      </button>
      <div class="range" id="target-range">
        <span class="centreLabel"></span> <span class="centre"></span>
        <span><span class="heightLabel"></span> <span class="datum"></span></span>
        <span class="height"></span>
      </div>
      <button class="scan" aria-describedby="target-name target-range survey-limit target-temperature save-wait save-help">
        <b class="surveyAction">
          ${icon('M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M2 12h20', 20)}
          <span></span><kbd></kbd>
          <em class="temperature" id="target-temperature" aria-hidden="true"></em>
        </b>
        <em class="surveyLimit" id="survey-limit" aria-hidden="true"></em>
        <i class="surveyProgress" aria-hidden="true" hidden></i>
      </button>
      <span class="saveWait" id="save-wait" role="status"></span>
      <span id="save-help" hidden></span>
    </div>
  </footer>
  <section hidden aria-label="Flight controls">
    <div class="detail">
      <span class="traySummary"></span>
      <dl aria-label="Cockpit instruments">
        <dt><abbr title="Periapsis altitude">Pe</abbr></dt><dd class="trayPe"></dd>
        <dt>Heat</dt><dd class="trayHeat"></dd>
        <dt>Δv</dt><dd class="trayReserve"></dd>
      </dl>
    </div>
    <div class="axisLabels" aria-hidden="true">
      <small>Rotate</small><small>Move</small><small>Engine</small>
    </div>
    <div class="axes"></div>
  </section>
`
