import { captureException, globalHandlersIntegration, init, type ErrorEvent } from '@sentry/browser'
import { codeFrame, errorKind } from '../core/crash'

// Retain only code references to our built game. Drop the page, query,
// source text, function names and all third-party or extension frames.
export function browserReport(
  event: ErrorEvent,
  origin: string,
  release: string,
  loaded = (url: string) => performance.getEntriesByName(url, 'resource').length > 0,
): ErrorEvent | null {
  const error = event.exception?.values?.[0]
  if (!error) return null
  const frames = []
  for (const frame of error.stacktrace?.frames?.slice(-16) ?? []) {
    const path = frame.filename?.split(/[?#]/, 1)[0]
    if (!path?.startsWith(origin + '/assets/')) continue
    const file = path.slice(origin.length)
    if (/^\/assets\/[\w.-]{1,80}-(?:[\w-]{8}|[0-9a-f]{64})\.js$/.test(file) && loaded(path))
      frames.push(codeFrame(file, frame.lineno, frame.colno))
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
  // Install only the window error and unhandled rejection listeners.
  // No session, console, network, navigation or interaction instrumentation.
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
      return browserReport(event, location.origin, release)
    },
  })
  return (error: unknown) =>
    captureException(error, { mechanism: { type: 'flight.startup', handled: true } })
}
