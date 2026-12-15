import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// Synthetic values only. Pass the same bytes on both streams of a single
// failing stub. Keep the original workflow and supervisor suite independent.
type Variables = Record<string, string>
const common = {
  CI: 'true',
  GITHUB_ACTION: '__run',
  GITHUB_ACTIONS: 'true',
  GITHUB_ACTOR: 'octo-synth',
  GITHUB_ACTOR_ID: '7654321',
  GITHUB_API_URL: 'https://api.github.com',
  GITHUB_EVENT_PATH: '/home/runner/work/_temp/_github_workflow/event.json',
  GITHUB_GRAPHQL_URL: 'https://api.github.com/graphql',
  GITHUB_JOB: 'verify',
  GITHUB_REPOSITORY: 'octo-synth/thegreatunknown',
  GITHUB_REPOSITORY_ID: '987654321',
  GITHUB_REPOSITORY_OWNER: 'octo-synth',
  GITHUB_REPOSITORY_OWNER_ID: '7654321',
  GITHUB_RETENTION_DAYS: '90',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_RUN_ID: '12403567890',
  GITHUB_RUN_NUMBER: '403',
  GITHUB_SERVER_URL: 'https://github.com',
  GITHUB_SHA: '0123456789abcdef0123456789abcdef01234567',
  GITHUB_TRIGGERING_ACTOR: 'octo-synth',
  GITHUB_WORKFLOW: 'Checks',
  GITHUB_WORKSPACE: '/home/runner/work/thegreatunknown/thegreatunknown',
  RUNNER_ARCH: 'X64',
  RUNNER_ENVIRONMENT: 'self-hosted',
  RUNNER_NAME: 'boat-runner-1',
  RUNNER_OS: 'Linux',
  RUNNER_TEMP: '/home/runner/work/_temp',
  RUNNER_TOOL_CACHE: '/opt/hostedtoolcache',
  RUNNER_WORKSPACE: '/home/runner/work/thegreatunknown',
  RUNNER_TRACKING_ID: 'github_0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b',
  LANG: 'C.UTF-8',
  SHELL: '/bin/bash',
  ImageOS: 'ubuntu24',
  USER: 'runner',
  HOME: '/home/runner',
  GITHUB_REF_TYPE: 'branch',
  GITHUB_REF_PROTECTED: 'false',
}
const push = {
  ...common,
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_REF_NAME: 'main',
  GITHUB_WORKFLOW_REF: 'octo-synth/thegreatunknown/.github/workflows/checks.yml@refs/heads/main',
}
const pull = {
  ...common,
  GITHUB_EVENT_NAME: 'pull_request',
  GITHUB_REF: 'refs/pull/77/merge',
  GITHUB_REF_NAME: '77/merge',
  GITHUB_BASE_REF: 'main',
  GITHUB_HEAD_REF: 'feat/w10/ci-reasons',
  GITHUB_WORKFLOW_REF: 'octo-synth/thegreatunknown/.github/workflows/checks.yml@refs/pull/77/merge',
}
const boat = { ...push, USER: 'user', HOME: '/home/user', GITHUB_REF_PROTECTED: 'true' }

function check(env: Variables, message: string) {
  const dir = mkdtempSync(join(tmpdir(), 'excerpt-'))
  try {
    writeFileSync(join(dir, 'input'), message)
    writeFileSync(
      join(dir, 'sfw'),
      '#!/bin/bash\necho "$*" >> "$PATH/calls"\n/bin/cat "$PATH/input"\n/bin/cat "$PATH/input" >&2\nexit 1\n',
      { mode: 0o700 },
    )
    const run = spawnSync(process.execPath, ['tools/ci/firewall/check.mjs'], {
      env: { ...env, PATH: dir },
      encoding: 'utf8',
      timeout: 5000,
    })
    expect(run.error).toBeUndefined()
    expect(run.status).toBe(1)
    expect(readFileSync(join(dir, 'calls'), 'utf8')).toBe('--version\n')
    expect(run.stdout).toBe('')
    expect(run.stderr).toMatch(/^[ -~\n]+$/)
    expect(run.stderr).not.toMatch(/::|##\[/)
    const lines = run.stderr.split('\n')
    expect(lines).toHaveLength(4)
    expect(lines[1]).toMatch(/^sfw stdout: /)
    const text = lines[1]!.slice('sfw stdout: '.length)
    expect(lines[2]).toBe('sfw stderr: ' + text)
    expect(text.length).toBeLessThanOrEqual(512 + ' [truncated]'.length)
    return text
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const api = 'api.github.com/repos/SocketDev/sfw-free/releases/latest'
const asset = 'github.com/SocketDev/sfw-free/releases/download/v1.16.1/sfw-free-linux-x86_64'
const cache = '/home/runner/work/thegreatunknown/thegreatunknown/node_modules'
const environments = { minimal: {}, push, pull, boat }
for (const [name, env] of Object.entries(environments)) {
  it.each([
    'user agent rejected: HTTP 403 Forbidden',
    'runner request failed: HTTP 403 rate limit exceeded',
    'maintenance window: HTTP 503 Service Unavailable',
    'TLS error for domain: unable to verify the first certificate',
    'falsely rejected: HTTP 403 Forbidden',
    'self-hosted runners unsupported: HTTP 403 Forbidden',
    'HTTP 429 retry after 90 seconds',
    'Linux X64 runner: userland request failed, true cause unknown',
    'HTTP/1.1 504 Gateway Timeout',
  ])(name + ' retains %s', (message) => {
    expect(check(env, message)).toBe(message)
  })

  it.each([
    ['GET', api, 'HTTP 403 rate limit exceeded'],
    ['GET', 'https://' + api, 'HTTP 403 rate limit exceeded'],
    ['Download', asset, 'HTTP 502 Bad Gateway'],
    ['Download', 'https://' + asset, 'HTTP 502 Bad Gateway'],
    ['mkdir', cache, 'EACCES: permission denied'],
    ['EACCES', cache, 'permission denied'],
    ['open', '/tmp/a', 'read-only filesystem'],
    ['connect', 'cdn.example.org:443', 'connection reset'],
  ])(name + ' masks the address only in %s %s %s', (verb, address, reason) => {
    expect(check(env, [verb, address, reason].join(' '))).toBe(verb + ' [redacted] ' + reason)
  })
}

it.each([
  ['USER', 'user'],
  ['USER', 'runner'],
  ['GITHUB_BASE_REF', 'main'],
  ['GITHUB_REF_PROTECTED', 'false'],
  ['GITHUB_RETENTION_DAYS', '90'],
  ['RUNNER_ENVIRONMENT', 'self-hosted'],
  ['GITHUB_RUN_NUMBER', '403'],
  ['GITHUB_JOB', 'verify'],
])('a second variable overrides public %s', (name, value) => {
  const message = 'denied ' + value + ' HTTP 502 Bad Gateway'
  for (const env of [
    { [name]: value, MY_TOKEN: value },
    { MY_TOKEN: value, [name]: value },
  ]) {
    expect(check(env, message)).toBe('denied [redacted] HTTP 502 Bad Gateway')
  }
})

it.each([
  ['USER', 'unexpected-name'],
  ['GITHUB_BASE_REF', 'work-in-progress'],
  ['GITHUB_REF_PROTECTED', 'falsely'],
  ['GITHUB_RETENTION_DAYS', 'longer'],
  ['RUNNER_ENVIRONMENT', 'exotic'],
  ['GITHUB_JOB', 'verify-extra'],
  ['RUNNER_OS', 'mystery'],
  ['UNRELATED', 'runner'],
  ['GITHUB_OTHER', 'user'],
])('protects unexpected %s values inside words without losing the reason', (name, value) => {
  expect(check({ ...pull, [name]: value }, 'blocked pre' + value + 'fix HTTP 429')).toBe(
    'blocked [redacted] HTTP 429',
  )
})

it('uses bounded metadata types and keeps an unknown short branch collision local', () => {
  const env = {
    ...pull,
    GITHUB_RETENTION_DAYS: '17',
    GITHUB_REF_NAME: 'fix',
    RUNNER_ENVIRONMENT: 'github-hosted',
  }
  const message = 'github-hosted prefix error: retry after 17 seconds'
  expect(check(env, message)).toBe(message)
  expect(check(env, 'fix HTTP 500')).toBe('[redacted] HTTP 500')
  expect(check(env, 'fix, HTTP 500')).toBe('[redacted] HTTP 500')
})

it('unions wrapped overlapping spans including paths before emitting either stream', () => {
  const env = { ...boat, FIRST: 'alphaOmega', SECOND: 'Omega123', THIRD: '123omega4' }
  for (const message of [
    'denied https://example.org/alphaOm\nega123 ome\x1b[31mga4 HTTP 503',
    'denied alphaOm ega12\r\n3omega4 HTTP 503',
  ]) {
    expect(check(env, message)).toMatch(/^denied (?:\[redacted\] )+HTTP 503$/)
  }
})

it.each([
  'Authorization: Bearer example/value tail',
  'X-Api-Key: a long payload tail',
  'token=abc/def more tail',
  'password=https://example.org/ unbounded tail',
  'pass\tword: data tail',
  'registry.password: data tail',
  'session.key: data tail',
  'Cookie: sid=foo; more tail',
  '::add-mask::any tail',
  '##\x1b[32m[warning]unexpected tail',
  'api.example.org/a::error::b tail',
  'ghp_abcdef tail',
])('withholds unbounded payload %s', (payload) => {
  expect(check(boat, 'failure ' + payload)).toBe('failure [redacted]')
})

it.each([
  'synthFileSecr3t',
  'OtherLongString7',
  'AbCdEfGhIjKlMnOp/QrStUvWxYz012345/6789abcd',
  'https://person:abc@host.invalid/?token=random',
  'mirror.invalid/x?access_token=abc',
  'secret.example.org/a?token=abc',
  'url=https://example.org/a?auth=abc',
  'cache=/home/user/sfw-cache/version',
  '"/var/tmp/client cache/bundle file"',
  'C:\\work\\temp\\latest.exe',
])('retains an independent reason after opaque field %#', (field) => {
  expect(check(push, 'read ' + field + ' EIO')).toMatch(/^read (?:\[redacted\] )+EIO$/)
})

it('masks complete spans before applying the output limit', () => {
  for (const count of [248, 251, 255, 256]) {
    const prefix = 'a '.repeat(count)
    const env = { ...boat, OPAQUE: 'sensitiveValue' }
    for (const payload of ['sensitive\nValue', asset, '::error::payload']) {
      const excerpt = check(env, prefix + payload + ' trailer')
      expect(excerpt).not.toMatch(/sensi|Value|github|payload|::/)
      expect(excerpt.startsWith(prefix)).toBe(true)
    }
  }
})

it('protects a partial echo at the byte cap after a long field collapses', () => {
  const start = 'EIO /'
  const end = ' sample\nval'
  const message = start + 'x'.repeat(8192 - start.length - end.length) + end
  const excerpt = check({ ...boat, DEPLOY_TOKEN: 'samplevalue' }, message)
  expect(excerpt).toMatch(/^EIO (?:\[redacted\] )+\[truncated\]$/)
})

// A direct Node launch misses the shell's exported PWD, SHLVL and command.
// Run real step files in a synthetic working directory with no real sfw.
const hosted = {
  DOTNET_NOLOGO: '1',
  DOTNET_MULTILEVEL_LOOKUP: '0',
  ACCEPT_EULA: 'Y',
  POWERSHELL_UPDATECHECK: 'Off',
  XDG_RUNTIME_DIR: '/run/user/1001',
}

function stepFile(env: Variables, message: string, nested: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'step-'))
  const file = (name: string) => join(dir, name)
  try {
    writeFileSync(file('input'), message)
    writeFileSync(
      file('sfw'),
      `#!/bin/bash
echo "$*" >> calls
/bin/cat input
/bin/cat input >&2
exit 17
`,
      { mode: 0o700 },
    )
    writeFileSync(file('job.sh'), '/bin/bash -e -o pipefail step.sh\necho reached\n')
    writeFileSync(
      file('step.sh'),
      `echo "$SHLVL" > level
node tools/ci/firewall/check.mjs
echo reached
`,
    )
    symlinkSync(process.execPath, file('node'))
    symlinkSync(join(process.cwd(), 'tools'), file('tools'))
    const run = spawnSync('/bin/bash', ['-e', nested ? 'job.sh' : 'step.sh'], {
      cwd: dir,
      env: { ...env, PATH: dir + ':/usr/bin:/bin' },
      encoding: 'utf8',
      timeout: 5000,
    })
    expect(run.error).toBeUndefined()
    expect(readFileSync(file('level'), 'utf8')).toBe(nested ? '2\n' : '1\n')
    expect(readFileSync(file('calls'), 'utf8')).toBe('--version\n')
    expect(run.status).toBe(17)
    expect(run.stdout).toBe('')
    const lines = run.stderr.split('\n')
    expect(lines).toHaveLength(4)
    expect(lines[1]).toMatch(/^sfw stdout: /)
    const reason = lines[1]!.slice('sfw stdout: '.length)
    expect(lines[2]).toBe('sfw stderr: ' + reason)
    return reason
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

for (const [name, env] of Object.entries({ push, pull, boat })) {
  it.each([false, true])(name + ' preserves reasons in a real Bash file, nested %s', (nested) => {
    const message =
      'HTTP/1.1 504 Gateway Timeout: release 1.16.1 unavailable, Node 20.1.0 needs 22.0.0, retry after 1 seconds'
    expect(stepFile(env, message, nested)).toBe(message)
    const reason = 'HTTP/1.1 403 Forbidden: Off-peak maintenance, retry after 0 seconds, Y-axis'
    expect(stepFile({ ...env, ...hosted }, reason, nested)).toBe(reason)
    expect(stepFile(env, 'open ' + cache + ' EACCES: permission denied', nested)).toBe(
      'open [redacted] EACCES: permission denied',
    )
    expect(
      stepFile(env, 'GET ' + asset + ' TLS unable to verify the first certificate', nested),
    ).toBe('GET [redacted] TLS unable to verify the first certificate')
  })
}

it.each([
  ['SHLVL', '1', 'HTTP/1.1'],
  ['DOTNET_NOLOGO', '1', '1.16.1'],
  ['DOTNET_MULTILEVEL_LOOKUP', '0', '20.1.0'],
  ['ACCEPT_EULA', 'Y', 'Y-axis'],
  ['POWERSHELL_UPDATECHECK', 'Off', 'Off-peak'],
])('only exempts the exact public binding for %s', (name, value, field) => {
  expect(check({ [name]: value }, field)).toBe(field)
  for (const alias of ['EXTRA', 'MY_TOKEN', 'MY_PIN', 'RUNNER_EXTRA', name + '_OTHER']) {
    expect(check({ [alias]: value, [name]: value }, field)).toBe('[redacted]')
    expect(check({ [alias]: value, [name]: value }, '"got ' + value + ' here"')).toBe('[redacted]')
  }
  for (const invalid of ['xyz', 'runner-word']) {
    expect(check({ [name]: invalid }, invalid + ', HTTP 404')).toBe('[redacted] HTTP 404')
  }
})

it('protects even single-character credentials inside words under the real shell', () => {
  expect(
    stepFile(
      { ...pull, ...hosted, USER_TOKEN: '1', ACCESS_KEY: 'Y', MY_PIN: '0' },
      'v1 eYe x0x HTTP 433',
      false,
    ),
  ).toBe('[redacted] [redacted] [redacted] HTTP 433')
})

const blob = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0MTIzNDU2Nzg5'
it.each([
  blob + '\nYWJjZA',
  blob + '\r\n  YWJjZA',
  blob + '\tYWJjZA',
  blob + '\x1b[0m\n\x1b[32mYWJjZA',
  '"' + blob + '"\nYWJjZA',
  "'" + blob + '\nYWJjZA' + "'",
  '(' + blob + '),\nYWJjZA',
  blob.slice(0, 24) + '/' + blob.slice(24) + '\r\nYWJjZA',
  'AbCdEfGhIjKlMnOp/QrStUvWxYz012345/6789abcd\nYWJjZA',
  '0123456789abcdef0123456789abcdefXY\nzz9tail',
  'a'.repeat(32) + '\nshort',
  'x'.repeat(505) + ' sensitive',
  'Pass\nword: hunter2x',
  'pass\tword: hunter2x',
  "'Pass word hunter2y'",
  'Autho\r\nrization: hunter2y',
  'API\nKey: hunter2z',
  "'key' hunter2z",
  'P\nW\nD: hunter2z',
  '"token: hunter2q"',
])('suppresses ambiguous continuations on both streams %#', (value) => {
  const text = 'failure ' + value + ' HTTP 403'
  expect(check(boat, text)).toBe('failure [redacted]')
  expect(stepFile(pull, text, false)).toBe('failure [redacted]')
})

it.each([
  'disk-backed cache unavailable',
  'task-runner failed',
  'Asian mirror unreachable',
  'secretary-general',
])('keeps ordinary prose %s', (reason) => {
  const text = reason + ': HTTP 502 Bad Gateway'
  expect(check(push, text)).toBe(text)
})

it('protects real prefixes and command markers even inside quotes', () => {
  for (const marker of [
    'sk-abc1234',
    'ASIA1234567890ABCDEF',
    'AKIA1234567890ABCDEF',
    '::error::',
    '##[warning]',
  ]) {
    expect(check(pull, 'failure "' + marker + ' payload" tail')).toBe('failure [redacted]')
  }
})

it('distinguishes a quoted sentence from a path containing spaces', () => {
  const tls = '"unable to verify the first certificate in the authority chain" HTTP 502'
  expect(check(push, tls)).toBe(tls)
  expect(check(push, "'can not reach api.github.com/x then' HTTP 502")).toBe(
    "'can not reach [redacted] then' HTTP 502",
  )
  expect(check(push, '"disk-backed cache unavailable" HTTP 502')).toBe(
    '"disk-backed cache unavailable" HTTP 502',
  )
  expect(check(push, 'open "/tmp/a b/c" EACCES')).toBe('open [redacted] EACCES')
})

it.each(['https://' + api, asset, cache, '/tmp/' + blob, 'https://example.org/' + blob])(
  'keeps addresses bounded next to an opaque continuation %#',
  (address) => {
    const reason = 'HTTP/1.1 403 Forbidden'
    expect(check(push, 'GET ' + address + ' ' + reason)).toBe('GET [redacted] ' + reason)
    expect(check(push, 'GET ' + address + ' ' + blob + '\nYWJjZA')).toBe(
      'GET [redacted] [redacted]',
    )
  },
)

it('clips only complete fields after redaction and never emits part of a marker', () => {
  const prefix = 'a '.repeat(254)
  for (const value of ['gateway', 'https://' + api, blob + '\nYWJjZA', '"a quoted sentence"']) {
    expect(check(push, prefix + value + ' HTTP 403')).toBe(prefix + '[truncated]')
  }
  const start = 'failure ' + blob + '\nYWJjZA '
  expect(check(pull, start + 'a'.repeat(8192 - start.length))).toBe(
    'failure [redacted] [truncated]',
  )
})
