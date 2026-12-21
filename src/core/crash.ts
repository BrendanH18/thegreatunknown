// Both hosts deliberately build new event fields. Errors, their messages,
// scope data and request objects may contain credentials or an entire save.
export function publicDsn(raw: string | undefined) {
  // Accept only public project keys from Sentry's HTTPS ingest service.
  // A secret, path prefix, query, fragment or non-default port fails closed.
  const dsn = raw?.trim()
  if (!dsn || dsn.length > 256) return
  const match =
    /^https:\/\/([a-f0-9]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io|sentry\.io)\/(\d{1,20})$/.exec(
      dsn,
    )
  if (!match) return
  const [, key, host, project] = match
  const origin = 'https://' + host
  return {
    dsn,
    origin,
    endpoint: origin + '/api/' + project + '/envelope/?sentry_version=7&sentry_key=' + key,
  }
}

const kinds = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'URIError',
  'DOMException',
  'AggregateError',
  'CompileError',
  'RuntimeError',
  'LinkError',
])

export function errorKind(name?: string) {
  return name && kinds.has(name) ? name : 'Error'
}

export function codeFrame(filename: string, line?: number, column?: number) {
  const valid = (n?: number): n is number =>
    n !== undefined && Number.isSafeInteger(n) && n > 0 && n < 100_000_000
  return {
    filename,
    in_app: true,
    ...(valid(line) && { lineno: line }),
    ...(valid(column) && { colno: column }),
  }
}
