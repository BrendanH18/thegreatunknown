import { captureException, globalHandlersIntegration, init, type ErrorEvent } from '@sentry/browser'
import { codeFrame, errorKind } from '../core/crash'

function gameScript(url: string, origin: string) {
  if (!url.startsWith(origin + '/assets/')) return
  const file = url.slice(origin.length).split(/[?#]/, 1)[0]!
  if (/^\/assets\/[\w.-]{1,80}-(?:[\w-]{8}|[0-9a-f]{64})\.js$/.test(file)) return file
}

// Resource Timing stops retaining entries on long flights. Observe new
// modules as they load and remember only their query-free game paths.
function trackScripts(origin: string) {
  if (typeof PerformanceObserver === 'undefined') return () => false
  const files = new Set<string>()
  function remember(entries: PerformanceEntryList) {
    for (const entry of entries) {
      // WebKit labels dynamic imports as "other" and preloads as "link".
      if (!(entry instanceof PerformanceResourceTiming) || entry.responseStatus >= 400) continue
      if (!['script', 'link', 'other'].includes(entry.initiatorType)) continue
      const file = gameScript(entry.name, origin)
      if (file) files.add(file)
    }
  }
  const observer = new PerformanceObserver((list) => remember(list.getEntries()))
  observer.observe({ type: 'resource', buffered: true })
  return (file: string) => {
    // A module can throw before the observer's next callback.
    remember(observer.takeRecords())
    return files.has(file)
  }
}

// Retain only code references to our built game. Drop the page, query,
// source text, function names and all third-party or extension frames.
export function browserReport(
  event: ErrorEvent,
  origin: string,
  release: string,
  loaded: (file: string) => boolean,
): ErrorEvent | null {
  const error = event.exception?.values?.[0]
  if (!error) return null
  const frames = []
  for (const frame of error.stacktrace?.frames?.slice(-16) ?? []) {
    const file = frame.filename && gameScript(frame.filename, origin)
    if (file && loaded(file)) frames.push(codeFrame(file, frame.lineno, frame.colno))
  }
  const mechanism = error.mechanism?.type
  const rejection = mechanism === 'auto.browser.global_handlers.onunhandledrejection'
  const startup = mechanism === 'flight.startup'
  return {
    type: undefined,
    event_id: crypto.randomUUID().replaceAll('-', ''),
    timestamp: Date.now() / 1000,
    release,
    platform: 'javascript',
    level: 'error',
    exception: {
      values: [
        {
          type: errorKind(error.type),
          value: startup
            ? 'Flight startup failed'
            : rejection
              ? 'Unhandled flight promise'
              : 'Flight error',
          mechanism: {
            type: startup ? 'flight.startup' : rejection ? 'onunhandledrejection' : 'onerror',
            handled: startup,
          },
          stacktrace: { frames },
        },
      ],
    },
  }
}

export function startReporting(dsn: string, release: string) {
  const loaded = trackScripts(location.origin)
  // Install only the window error and unhandled rejection listeners.
  // No sessions, breadcrumbs, navigation or interaction tracking.
  let reset = 0
  let count = 0
  init({
    dsn,
    release,
    sendDefaultPii: false,
    sendClientReports: false,
    defaultIntegrations: false,
    integrations: [globalHandlersIntegration()],
    transportOptions: {
      fetchOptions: { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' },
    },
    beforeSend(event) {
      // One failing frame loop must not flood the network or exhaust a project quota.
      const now = performance.now()
      if (now >= reset) {
        reset = now + 60_000
        count = 0
      }
      if (count++ >= 6) return null
      return browserReport(event, location.origin, release, loaded)
    },
  })
  return (error: unknown) =>
    captureException(error, { mechanism: { type: 'flight.startup', handled: true } })
}
