import { randomUUID } from 'node:crypto'
import { codeFrame, errorKind, publicDsn } from '../../src/core/crash.ts'

type Source = 'process' | 'saves' | 'cleanup'
const files =
  /\/tools\/(cloud\/(?:api|auth|crash|deletion|railway|server|storage)|host|host-build|server-policy)\.ts:(\d+):(\d+)\)?$/

// Build the envelope from scratch. Never serialize an error, its message,
// a request, an environment variable other than a valid SHA, or a local path.
export function serverReport(error: unknown, source: Source, revision?: string) {
  const frames = []
  if (error instanceof Error && typeof error.stack === 'string') {
    for (const line of error.stack.slice(0, 8192).split('\n').slice(1, 17)) {
      const match = files.exec(line)
      if (match)
        frames.push(codeFrame('tools/' + match[1] + '.ts', Number(match[2]), Number(match[3])))
    }
  }
  return {
    event_id: randomUUID().replaceAll('-', ''),
    timestamp: Date.now() / 1000,
    ...(revision && /^[0-9a-f]{40}$/.test(revision) && { release: revision }),
    level: source === 'process' ? 'fatal' : 'error',
    platform: 'node',
    exception: {
      values: [
        {
          type: errorKind(error instanceof Error ? error.name : undefined),
          value: 'Server error in ' + source,
          mechanism: { type: source, handled: source !== 'process' },
          stacktrace: { frames: frames.reverse() },
        },
      ],
    },
  }
}

export function serverReporter(env: NodeJS.ProcessEnv) {
  const target = publicDsn(env.SENTRY_DSN)
  if (!target) return
  const revision = env.RAILWAY_GIT_COMMIT_SHA
  let next = 0
  return async (error: unknown, source: Source) => {
    // A storage outage must not turn client retries into a flood of reports.
    if (source !== 'process' && Date.now() < next) return
    next = Date.now() + 10_000
    try {
      const event = serverReport(error, source, revision)
      const header = { event_id: event.event_id, sent_at: new Date().toISOString() }
      const body = JSON.stringify(header) + '\n{"type":"event"}\n' + JSON.stringify(event) + '\n'
      const response = await fetch(target.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-sentry-envelope' },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      })
      await response.body?.cancel()
    } catch {
      // Reporting is best effort, even during an outage or shutdown.
    }
  }
}
