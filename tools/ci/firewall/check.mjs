// Runs before the pinned toolchain or any project packages are available.
// Keep the vendor wrapper in charge of acquisition and verification.
import { spawn } from 'node:child_process'
import { log } from 'node:console'
import { Buffer } from 'node:buffer'
import { writeSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'
import { stripVTControlCharacters } from 'node:util'

const deadlineMs = 60_000
const limit = 8192
const stdout = { bytes: Buffer.alloc(limit), used: 0 }
const stderr = { bytes: Buffer.alloc(limit), used: 0 }

function read({ bytes, used }) {
  return bytes.toString('utf8', 0, used)
}

// Only the failure excerpt is normalized. The supervisor and the version
// checks below always use the original bytes.
const credential =
  /\bauth(?:orization)?\b|_auth|bearer|\bbasic\b|cookie|pass(?:word|wd|phrase)|pwd|token|secret|credential|\bprivate\b|(?:^|api|access|signing|[._-])key\b/i
const tokenPrefix =
  /(?:gh[pousr]_|github_pat_|npm_|AKIA|ASIA(?!n\b)|\bsk-|sk-(?=[\w-]{16})|xox[baprs]-|eyJ)[\w-]+/i
const address = /[\\/@?%]|\b[\w-]+\.[a-z]{2,}\b/i
const locator = /^(?:[\w.-]+=)?(?:[a-z]+:[\\/]|[\\/]|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?\/)/i

// Validate by field type. Never trust free-form branch names, actors, paths
// or an entire namespace. Skip this binding only, never whitelist its value.
function publicField(name, value) {
  switch (name) {
    case 'SHLVL':
      return /^(?:0|[1-9]\d{0,2})$/.test(value)
    case 'DOTNET_NOLOGO':
    case 'DOTNET_MULTILEVEL_LOOKUP':
      return /^(0|1)$/.test(value)
    case 'ACCEPT_EULA':
      return value === 'Y'
    case 'POWERSHELL_UPDATECHECK':
      return value === 'Off'
    case 'CI':
    case 'GITHUB_ACTIONS':
      return value === 'true'
    case 'GITHUB_REF_PROTECTED':
      return /^(true|false)$/.test(value)
    case 'GITHUB_RETENTION_DAYS':
      return /^[1-9]\d{0,2}$/.test(value)
    case 'GITHUB_RUN_ID':
    case 'GITHUB_RUN_NUMBER':
    case 'GITHUB_RUN_ATTEMPT':
      return /^[1-9]\d{0,19}$/.test(value)
    case 'GITHUB_WORKFLOW':
      return value === 'Checks'
    case 'GITHUB_JOB':
      return value === 'verify'
    case 'GITHUB_BASE_REF':
    case 'GITHUB_REF_NAME':
      return value === 'main'
    case 'GITHUB_EVENT_NAME':
      return /^(push|pull_request)$/.test(value)
    case 'GITHUB_REF_TYPE':
      return /^(branch|tag)$/.test(value)
    case 'RUNNER_OS':
      return /^(Linux|Windows|macOS)$/.test(value)
    case 'RUNNER_ARCH':
      return /^(X86|X64|ARM|ARM64)$/.test(value)
    case 'RUNNER_ENVIRONMENT':
      return /^(github|self)-hosted$/.test(value)
    case 'USER':
    case 'LOGNAME':
      return /^(user|runner)$/.test(value)
    default:
      return false
  }
}

function printable(text) {
  return stripVTControlCharacters(text)
    .normalize('NFC')
    .replace(/\r+/g, '\n')
    .replace(/[^\n -~]/g, '')
}

// Find all overlaps before replacing anything. Track positions with spaces
// removed so that wrapping a value across lines cannot expose its pieces.
function environmentMatches(words, full) {
  const fields = words.map((word) => word.replaceAll(' ', ''))
  const compact = fields.join('')
  const masked = new Uint8Array(compact.length)
  const short = new Set()
  let longest = 0
  for (const [name, rawValue] of Object.entries(process.env)) {
    if (publicField(name, rawValue)) continue
    const value = printable(rawValue).replace(/\s/g, '')
    if (!value) continue
    longest = Math.max(longest, value.length)
    if (rawValue.length < 4 && !credential.test(name) && !/(?:key|pin)$/i.test(name)) {
      short.add(value)
      continue
    }
    let start = compact.indexOf(value)
    while (start >= 0) {
      masked.fill(1, start, start + value.length)
      start = compact.indexOf(value, start + 1)
    }
  }
  // At the byte cap the last value may be incomplete. Collapsing a very
  // long path can otherwise bring its exposed prefix into the excerpt.
  if (full) masked.fill(1, Math.max(0, compact.length - longest))
  let offset = 0
  return fields.map((field, i) => {
    const start = offset
    offset += field.length
    return (
      masked.subarray(start, offset).includes(1) ||
      short.has(field) ||
      field.split(/\W+/).some((part) => short.has(part)) ||
      words[i].split(/\W+/).some((part) => short.has(part))
    )
  })
}

// A command or credential label can introduce arbitrarily many more words.
// A query parameter inside an address belongs to that address. Examine the
// original prefix so an environment match cannot conceal a stop marker.
function opensPayload(word, wrapped) {
  if (/::|##\[/.test(word)) return true
  // A plain opaque run can continue after punctuation or a line wrap.
  // A locator with a recognizable start has a bounded field instead.
  const field = word.replace(/^['"[(]+/, '')
  const opaque = /[\w+-]{32,}/.test(field) || (wrapped && /[\w+/-]{32,}/.test(field))
  if (opaque && !locator.test(field)) return true
  // A dotted credential label is ambiguous with a hostname. Require
  // a path delimiter before treating such a host as a bounded address.
  if (/^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?\//i.test(word)) return false
  const head = field.split(/[\\/@?%]/, 1)[0]
  if (credential.test(head.replace(/\bsecretary\b/gi, '')) || tokenPrefix.test(head)) return true
  if (head.includes(' ') && credential.test(head.replaceAll(' ', ''))) return true
  // Keep an assignment conservative unless its value starts with a locator.
  return /[=&]/.test(head) && !/^[\w.-]+=(?:[a-z]+:)?[\\/]/i.test(word)
}

// Check short label fragments before masking any of the source fields.
// Limit the lookahead to the longest supported label, even for a flood.
function splitLabel(words, i) {
  const prefix = words[i].match(/[a-z]+$/i)?.[0]
  if (!prefix || prefix.length >= 13) return false
  const joined =
    prefix +
    words
      .slice(i + 1, i + 13)
      .join('')
      .slice(0, 12)
  const label =
    /^(?:authorization|auth|bearer|basic|cookie|password|passwd|passphrase|pwd|token|secret|credential|private|apikey|accesskey|signingkey|key)/i.exec(
      joined,
    )
  return label && label[0].length > prefix.length
}

function privateField(word) {
  if (/^HTTP\/\d+(?:\.\d+)?$/i.test(word)) return false
  if (address.test(word) || /[\w+-]{32,}/.test(word)) return true
  // Additional heuristic for unlabelled, mixed-case alphanumeric material.
  return (word.match(/[a-zA-Z0-9]{12,}/g) ?? []).some(
    (part) => /[A-Z]/.test(part) && /[a-z]/.test(part) && /\d/.test(part),
  )
}

function excerpt(raw) {
  // Keep quoted paths containing spaces together. Work on the union of
  // matches from the whole stream, then emit complete fields, then clip.
  const words = []
  const wrapped = new Set()
  for (const [, source, space] of printable(raw).matchAll(/("[^"]*"|'[^']*'|\S+)(\s*)/g)) {
    const word = source.replace(/\n/g, ' ')
    // Keep a quoted path intact. In prose an embedded web address has
    // its own boundaries, so retain the words around it.
    if (/^["'][\w ,:.-]+ (?:https?:\/\/|[\w.-]+\.[a-z]{2,}\/)/i.test(word))
      words.push(...word.split(/ +/))
    else words.push(word)
    if (space.includes('\n') || source.includes('\n')) wrapped.add(words.length - 1)
  }
  const full = Buffer.byteLength(raw) >= limit
  const hidden = environmentMatches(words, full)
  const output = []
  for (const [i, word] of words.entries()) {
    if (opensPayload(word, wrapped.has(i)) || splitLabel(words, i)) {
      output.push('[redacted]')
      break
    }
    output.push(hidden[i] || privateField(word) ? '[redacted]' : word)
  }
  let text = ''
  for (const word of output) {
    const next = text ? text + ' ' + word : word
    if (next.length > 512) return text + ' [truncated]'
    text = next
  }
  return full ? text + ' [truncated]' : text || '[non-printing]'
}

function stop(reason, status = 1) {
  const lines = [`Socket Firewall startup failed (${status}). ${reason}`]
  if (stdout.used) lines.push('sfw stdout: ' + excerpt(read(stdout)))
  if (stderr.used) lines.push('sfw stderr: ' + excerpt(read(stderr)))
  writeSync(2, lines.join('\n') + '\n')
  process.exit(status)
}

// Linux Boat runners. Start a new session and signal only this probe's
// process group. The leader can exit while descendants retain either pipe.
const start = performance.now()
const child = spawn('sfw', ['--version'], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
function group(signal) {
  if (!child.pid) return false
  try {
    process.kill(-child.pid, signal)
    return true
  } catch (cause) {
    if (cause.code !== 'ESRCH') stop('Could not supervise the firewall process group.')
    return false
  }
}
function abort(reason, status = 1) {
  group('SIGKILL')
  child.stdout.destroy()
  child.stderr.destroy()
  stop(reason, status)
}
function expired() {
  abort(`Version probe timed out after ${deadlineMs / 1000} seconds.`, 124)
}
const timer = setTimeout(expired, Math.ceil(deadlineMs - (performance.now() - start)))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.once(signal, () => abort('Probe interrupted by ' + signal + '.'))
function collect(stream, buffer) {
  stream.once('error', () => abort('Could not read version output.'))
  stream.on('data', (chunk) => {
    const copied = chunk.copy(buffer.bytes, buffer.used)
    buffer.used += copied
    if (copied < chunk.length) abort('Output exceeded 8192 bytes per stream.')
  })
}
collect(child.stdout, stdout)
collect(child.stderr, stderr)
child.once('error', (cause) => {
  const code = cause.code === 'ENOENT' ? 127 : cause.code === 'EACCES' ? 126 : 1
  abort('Cannot execute sfw after bootstrap.', code)
})
child.once('exit', (_, signal) => {
  if (signal) group('SIGKILL')
})
const status = await new Promise((resolve) => {
  child.once('close', (code, signal) => {
    if (performance.now() - start >= deadlineMs) expired()
    clearTimeout(timer)
    if (signal) stop('Version probe terminated by ' + signal + '.')
    if (group(0)) abort('Probe left a running descendant.')
    resolve(code)
  })
})

const banner = read(stdout)
const diagnostic = read(stderr)
const lookup =
  '[sfw] Failed to prepare firewall binary: Unable to fetch latest release and no valid cached release found.'
if (diagnostic === lookup + '\n' && !banner) stop(lookup, status || 1)
if (
  diagnostic.includes('Downloaded file integrity check failed') ||
  diagnostic.includes('Invalid digest in release asset')
)
  stop('Release integrity check failed. Investigate before any new job.', status || 1)
if (diagnostic.includes('[sfw] Failed to prepare firewall binary:'))
  stop('Firewall binary preparation failed. No retry.', status || 1)
if (status !== 0) stop('sfw --version returned an error. No retry.', status)

// Non-interactive sfw npm wrapper 2.0.6 can emit a download spinner on
// stderr. Only allow a complete start/success pair, even on exit zero.
const progress = ' downloading latest sfw binary...\n'
const plain = '⠋' + progress + '✔' + progress
const color = '\x1b[36m⠋\x1b[39m' + progress + '\x1b[32m✔\x1b[39m' + progress
if (diagnostic && diagnostic !== plain && diagnostic !== color)
  stop('Unexpected diagnostics from sfw.')

const match = /^Socket Firewall Free, version (0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\n$/.exec(
  banner,
)
if (!match) stop('Missing or malformed firewall version.')
const version = match.slice(1).map(Number)
if (!version.every(Number.isSafeInteger)) stop('Invalid version component.')
const [major, minor, patch] = version
// Local compatibility baseline from tasks/w10/tooling/HANDOFF.md.
if (major < 1 || (major === 1 && (minor < 16 || (minor === 16 && patch < 1))))
  stop('Older than the project baseline of 1.16.1.')

log('Socket Firewall Free, version ' + version.join('.'))
