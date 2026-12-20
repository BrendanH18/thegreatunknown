import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'

const workflow = readFileSync('.github/workflows/checks.yml', 'utf8')
const title = '      - &firewall'
const setup = workflow.slice(
  workflow.indexOf(title),
  workflow.indexOf('      - run: pnpm run lint'),
)
const commands = setup.split('\n').flatMap((line) => {
  if (line.startsWith('          ')) return [line.slice(10)]
  if (line.startsWith('        run: ') && !line.endsWith('|')) return [line.slice(13)]
  if (line.startsWith('      - run: ')) return [line.slice(13)]
  return []
})
const version = 'Socket Firewall Free, version 1.16.1\n'
const lookup =
  '[sfw] Failed to prepare firewall binary: Unable to fetch latest release and no valid cached release found.\n'
const download = '⠋ downloading latest sfw binary...\n✔ downloading latest sfw binary...\n'
const bootstrap = 'npm install -g sfw'
const probe = 'sfw --version'
const tools =
  'sfw npm install --prefix /fixture/qa --ignore-scripts --no-audit --no-fund node-linux-x64@24.22.1 pnpm@10.34.5'
const install = 'sfw pnpm install --frozen-lockfile'
const success = [probe, tools, install, 'pnpm run format:check']
const script = 'tools/ci/firewall/check.mjs'
const source = readFileSync(script, 'utf8')
const realClock = process.env.C1510_REAL_TIME === '1'

// Execute the actual bootstrap, probe, pinned tools and first project steps
// with errexit and pipefail. No real package manager is on PATH.
function trial(
  scenario = 'warm',
  stdout = version,
  stderr = '',
  variables: Record<string, string> = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-firewall-'))
  const file = (name: string) => join(dir, name)
  function stub(name: string, script: string) {
    writeFileSync(file(name), '#!/bin/bash\nset -eu\nCASE=$(<"$PATH/case")\n' + script, {
      mode: 0o700,
    })
  }
  try {
    symlinkSync(process.execPath, file('node'))
    mkdirSync(file('tools/ci/firewall'), { recursive: true })
    // Scale the clock only in the scratch copy. No override in the gate.
    const fast = !realClock && ['timeout', 'resistant', 'pipe'].includes(scenario)
    const budget = 'const deadlineMs = 60_000'
    expect(source).toContain(budget)
    writeFileSync(file(script), fast ? source.replace(budget, 'const deadlineMs = 500') : source)
    writeFileSync(file('out'), stdout)
    writeFileSync(file('err'), stderr)
    writeFileSync(file('calls'), '')
    writeFileSync(file('case'), scenario)
    const commandFiles = [
      'GITHUB_ENV',
      'GITHUB_OUTPUT',
      'GITHUB_STATE',
      'GITHUB_STEP_SUMMARY',
      'GITHUB_PATH',
    ]
    for (const key of commandFiles) writeFileSync(file(key), '')
    stub(
      'npm',
      `
      echo "npm $*" >> "$PATH/calls"
      [[ "$*" == "install -g sfw" ]] || exit 99
      if [[ "$CASE" == bootstrap-failure ]]; then exit 17; fi
      if [[ "$CASE" == cold ]]; then /bin/mv "$PATH/wrapper" "$PATH/sfw"; fi
    `,
    )
    stub('pnpm', 'echo "pnpm $*" >> "$PATH/calls"')
    stub(
      'wrapper',
      `
      echo "sfw $*" >> "$PATH/calls"
      case "$1" in
        --version)
          /bin/cat "$PATH/out"
          /bin/cat "$PATH/err" >&2
          case "$CASE" in
            failed) exit 1 ;;
            status-*) exit "\${CASE#status-}" ;;
            signal) kill -TERM "$$" ;;
            killed) kill -KILL "$$" ;;
            timeout|resistant)
              echo "$$" > "$PATH/pid"
              if [[ "$CASE" == resistant ]]; then trap '' TERM; fi
              exec /bin/sleep 75 ;;
            pipe|orphan)
              trap '' TERM
              if [[ "$CASE" == orphan ]]; then
                /bin/sleep 80 </dev/null >/dev/null 2>&1 &
              else
                /bin/sleep 80 &
              fi
              echo "$!" > "$PATH/pid" ;;
            env) printf 'runner rejected %s' "$TEST_TOKEN" >&2 ;;
            unicode)
              printf 'network failure opaque\\303' >&2
              /bin/sleep 0.02
              printf '\\251data\\nend' >&2 ;;
            split)
              printf 'network failure autho' >&2
              /bin/sleep 0.02
              printf 'rization: synthetic42' >&2 ;;
            flood) printf 'vendor stalled ' >&2; /usr/bin/yes noisy >&2 ;;
          esac ;;
        npm|pnpm)
          if [[ "$CASE" == "block-$1" ]]; then
            echo '[sfw] Blocked by policy' >&2
            exit 23
          fi ;;
        *) exit 99 ;;
      esac
    `,
    )
    if (!['cold', 'missing', 'bootstrap-failure'].includes(scenario))
      symlinkSync(file('wrapper'), file('sfw'))
    const start = performance.now()
    const result = spawnSync(
      '/bin/bash',
      ['--norc', '--noprofile', '-e', '-o', 'pipefail', '-c', commands.join('\n')],
      {
        cwd: dir,
        encoding: 'utf8',
        timeout: realClock ? 90_000 : 5000,
        env: {
          PATH: dir,
          HOME: dir,
          ...variables,
          ...Object.fromEntries(commandFiles.map((key) => [key, file(key)])),
          RUNNER_TEMP: '/fixture',
          TEST_TOKEN: 'only-in-environment',
        },
      },
    )
    expect(result.error).toBeUndefined()
    const calls = readFileSync(file('calls'), 'utf8').trim().split('\n')
    for (const key of commandFiles) {
      const pathAdded = key === 'GITHUB_PATH' && calls.includes(install)
      expect(readFileSync(file(key), 'utf8')).toBe(
        pathAdded ? '/fixture/qa/node_modules/.bin\n' : '',
      )
    }
    const pid = ['timeout', 'resistant', 'pipe', 'orphan'].includes(scenario)
      ? Number(readFileSync(file('pid'), 'utf8'))
      : undefined
    return {
      calls,
      status: result.status,
      output: result.stdout + result.stderr,
      pid,
      ms: performance.now() - start,
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

it('keeps the standard public runner, read-only checkout and ordinary success dependencies', () => {
  expect(workflow).toContain('permissions:\n  contents: read\n')
  expect(workflow).toContain('runs-on: ubuntu-24.04')
  expect(workflow).toContain('persist-credentials: false')
  expect(workflow).not.toMatch(/continue-on-error|SFW_SKIP_UPDATE_CHECK/)
  const jobs = workflow.slice(0, workflow.indexOf('\n  verify:'))
  expect(jobs).not.toContain('always()')
  const browserJobs = jobs.split(/^ {2}(?:e2e|browser-[\w-]+):$/m).slice(1)
  expect(browserJobs).toHaveLength(4)
  for (const job of browserJobs) {
    expect(job).toContain(
      'steps:\n      - *checkout\n      - *firewall\n      - *toolchain\n      - *install\n      - *build',
    )
  }
  expect(setup).not.toMatch(/\bif:|\bshell:/)
  expect(setup).toContain('timeout-minutes: 3')
  expect(commands).toContain('node tools/ci/firewall/check.mjs')
})

it('bootstraps only when missing and admits the noninteractive download markers', () => {
  expect(trial('cold', version, download)).toMatchObject({
    status: 0,
    calls: [bootstrap, ...success],
  })
  expect(trial()).toMatchObject({ status: 0, calls: success })
  const color = download.replace('⠋', '\x1b[36m⠋\x1b[39m').replace('✔', '\x1b[32m✔\x1b[39m')
  expect(trial('warm', version.replace('1.16.1', '1.17.0'), color)).toMatchObject({
    status: 0,
    calls: success,
  })
})

it.each([
  ['missing', 127],
  ['bootstrap-failure', 17],
] as const)('stops after %s', (scenario, status) => {
  expect(trial(scenario)).toMatchObject({ status, calls: [bootstrap] })
})

it.each([
  ['metadata lookup', 'failed', '', lookup],
  ['asset failure', 'failed', '', '[sfw] Failed to prepare firewall binary: Download aborted'],
  ['digest mismatch', 'failed', '', 'Downloaded file integrity check failed'],
  ['nonzero with version', 'failed', version, ''],
  ['signal', 'signal', version, ''],
  ['missing output', 'warm', '', ''],
  ['stale binary', 'warm', version.replace('1.16.1', '1.16.0'), ''],
  ['older minor', 'warm', version.replace('1.16.1', '1.9.99'), ''],
  ['malformed', 'warm', version.replace('1.16.1', '1.16.1-rc'), ''],
  ['duplicate', 'warm', version + version, ''],
  ['extra diagnostics', 'warm', version, download + '[sfw] Blocked by policy'],
  ['lookup error despite zero exit', 'warm', version, lookup],
  ['oversize', 'warm', 'x'.repeat(9000), ''],
  ['workflow injection', 'warm', version, '::warning::PRIVATE'],
])('rejects %s before any package command', (_, scenario, out, err) => {
  const result = trial(scenario, out, err)
  expect(result.status).toBeGreaterThan(0)
  expect(result.calls).toEqual([probe])
  expect(result.output).not.toContain('PRIVATE')
  if (scenario === 'failed' && err === lookup) expect(result.output).toContain(lookup.trim())
})

it.each(['npm', 'pnpm'])(
  'propagates the %s policy block once and runs nothing further',
  (manager) => {
    const result = trial('block-' + manager)
    expect(result.status).toBe(23)
    expect(result.calls).toEqual(manager === 'npm' ? [probe, tools] : [probe, tools, install])
    expect(result.output).toContain('[sfw] Blocked by policy')
  },
)

it.each(['timeout', 'resistant', 'pipe', 'orphan'])(
  'bounds the probe and stops live processes in the owned group for %s',
  async (scenario) => {
    const { calls, status, output, ms, pid } = trial(scenario)
    console.log(scenario, status, Math.round(ms), 'ms', output.trim())
    expect(calls).toEqual([probe])
    expect(pid).toBeGreaterThan(1)
    await vi.waitFor(() => {
      try {
        const stat = readFileSync('/proc/' + pid + '/stat', 'utf8')
        expect(stat.split(') ')[1]).toMatch(/^[ZX] /)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    })
    if (scenario === 'orphan') {
      expect(status).toBe(1)
      expect(output).toContain('running descendant')
      expect(ms).toBeLessThan(4000)
    } else {
      const budget = realClock ? 60000 : 500
      expect(status).toBe(124)
      expect(output).toContain('timed out after ' + budget / 1000 + ' seconds')
      expect(ms).toBeGreaterThanOrEqual(budget)
      expect(ms).toBeLessThan(budget + 3000)
    }
  },
  realClock ? 95000 : 7000,
)

it.each(['signal', 'killed', 'status-2', 'status-124', 'status-126', 'status-127'])(
  'distinguishes an early %s from an expired deadline',
  (scenario) => {
    const result = trial(scenario)
    expect(result.calls).toEqual([probe])
    expect(result.status).toBe(scenario.startsWith('status-') ? Number(scenario.slice(7)) : 1)
    expect(result.output).not.toContain('timed out')
    if (scenario === 'signal') expect(result.output).toContain('SIGTERM')
    if (scenario === 'killed') expect(result.output).toContain('SIGKILL')
  },
)

it.each(['failed', 'warm'])('keeps bounded safe text from both streams on %s', (scenario) => {
  const result = trial(
    scenario,
    'temporary vendor error 503\r\nsecond line',
    '\x1b[31munknown release layout\x1b[0m\r\nunexpected proxy response\u0000\u202e',
  )
  expect(result.calls).toEqual([probe])
  expect(result.status).toBe(1)
  expect(result.output).toContain('sfw stdout: temporary vendor error 503 second line')
  expect(result.output).toContain('sfw stderr: unknown release layout unexpected proxy response')
  expect(result.output.trim().split('\n')).toHaveLength(3)
  expect(result.output).toMatch(/^[ -~\n]+$/)
})

it.each([
  '::warning::synthetic42',
  '##[error]synthetic42',
  '\r\n\x1b[31m::add-mask::synthetic42',
  '::stop-commands::synthetic42',
  '%0A::set-output name=test::synthetic42',
  'https://person:synthetic42@host.invalid/file?x=synthetic42 HTTP 403',
  '//person:synthetic42@host.invalid/',
  'https%3A%2F%2Fsynthetic42',
  '?signature=synthetic42',
  'Authorization: Bearer synthetic42',
  'Basic synthetic42',
  'Bearer synthetic42',
  'API key: synthetic42',
  'X-Api-Key: synthetic42',
  'Set-Cookie: name=synthetic42',
  'password = synthetic42',
  'PASSWORD:\r\n synthetic42',
  'token=\x1b[32msynthetic42',
  '{"access_token":"synthetic42"}',
  'ghp_synthetic42',
  'github_pat_synthetic42',
  'npm_synthetic42',
  '-----BEGIN PRIVATE KEY-----\nsynthetic42',
  'auth=synthetic42',
  'GITHUB_TOKEN: synthetic42',
  'https://user:synthetic42@host.invalid/ ::error::synthetic42',
])('does not replay unsafe input %#', (payload) => {
  const line = 'connection refused ' + payload
  const result = trial('failed', line, line)
  expect(result.calls).toEqual([probe])
  expect(result.status).toBe(1)
  expect(result.output).toContain('sfw stdout: connection refused')
  expect(result.output).toContain('sfw stderr: connection refused')
  expect(result.output).not.toMatch(/synthetic42|::|##\[|host\.invalid|person|%0A|\r/)
  expect(result.output).toMatch(/^[ -~\n]+$/)
})

it('rejects unexpected stderr with a good version and masks the echoed environment value', () => {
  const result = trial('env')
  expect(result.calls).toEqual([probe])
  expect(result.status).toBe(1)
  expect(result.output).toContain('runner rejected [redacted]')
  expect(result.output).not.toContain('only-in-environment')
})

const actions = {
  CI: 'true',
  GITHUB_ACTIONS: 'true',
  GITHUB_SERVER_URL: 'https://github.com',
  GITHUB_API_URL: 'https://api.github.com',
  GITHUB_JOB: 'verify',
  GITHUB_WORKFLOW: 'Checks',
  RUNNER_OS: 'Linux',
  RUNNER_ARCH: 'X64',
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REF_NAME: 'main',
  GITHUB_REF_TYPE: 'branch',
  GITHUB_RUN_NUMBER: '403',
  GITHUB_RUN_ATTEMPT: '1',
}

it.each([
  [
    'GET https://api.github.com/repos/SocketDev/sfw-free/releases/latest',
    'HTTP 403 rate limit exceeded',
  ],
  [
    'Download failed: https://github.com/SocketDev/sfw-free/releases/download/v1.16.1/sfw-free-linux-x86_64',
    'HTTP 502 Bad Gateway',
  ],
  ['', 'request failed, reason: unable to verify the first certificate'],
  ['GET https://person:synthetic42@host.invalid/?token=synthetic42', 'HTTP 403 Forbidden'],
  ['', 'Unsupported platform Linux arm64, expected x64'],
  ['', 'unable to verify the first certificate; HTTP 403 Forbidden on Linux push'],
  ['GET https://other.invalid/a/b?sig=synthetic42', 'HTTP 403 on Linux X64'],
])('keeps the same safe reason on both streams with Actions metadata %#', (prefix, reason) => {
  const message = (prefix ? prefix + ' ' : '') + reason
  const expected = prefix ? prefix.split(' https:')[0] + ' [redacted] ' + reason : reason
  for (const env of [{}, { ...actions, SERVICE_TOKEN: 'synthetic42' }]) {
    const result = trial('failed', message, message, env)
    expect(result).toMatchObject({ calls: [probe], status: 1 })
    expect(result.output.split('\n').slice(1)).toEqual([
      'sfw stdout: ' + expected,
      'sfw stderr: ' + expected,
      '',
    ])
  }
})

it.each([
  ['GITHUB_TOKEN', '403'],
  ['RUNNER_SECRET', '403'],
  ['MY_TOKEN', 'xy7'],
  ['GITHUB_OTHER', 'verify'],
  ['GITHUB_JOB', 'ghp_synthetic42'],
  ['GITHUB_JOB', 'synthetic42'],
  ['RUNNER_OS', 'opaque-data'],
])('keeps sensitive or unexpected values masked despite public metadata %#', (key, value) => {
  const result = trial('failed', '', 'denied ' + value, { ...actions, [key]: value })
  expect(result).toMatchObject({ calls: [probe], status: 1 })
  expect(result.output).toContain('denied [redacted]')
  expect(result.output).not.toContain(value)
})

it('does not create a legacy command at a redaction boundary or expose opaque data', () => {
  const result = trial(
    'failed',
    'denied ##zzzzvalue',
    'denied AbCdEfGhIjKlMnOp/QrStUvWxYz012345/6789abcd',
    { ...actions, EXTRA: 'zzzzvalue' },
  )
  expect(result).toMatchObject({ calls: [probe], status: 1 })
  expect(result.output.split('\n').slice(1)).toEqual([
    'sfw stdout: denied [redacted]',
    'sfw stderr: denied [redacted]',
    '',
  ])
})

it('masks overlapping and wrapped values in either environment order', () => {
  const entries = [
    ['FIRST', 'zq9synthetic'],
    ['SECOND', 'synthetic77abc'],
  ]
  for (const env of [Object.fromEntries(entries), Object.fromEntries(entries.reverse())]) {
    const result = trial(
      'failed',
      'denied zq9synth\netic77abc',
      'denied https://host.invalid/zq9synthetic 77abc',
      env,
    )
    expect(result).toMatchObject({ calls: [probe], status: 1 })
    expect(result.output).toContain('denied [redacted]')
    expect(result.output).not.toMatch(/zq9|synth|77abc|host\.invalid/)
  }
})

it('masks an NFC equivalent secret split within UTF-8 and across lines', () => {
  const result = trial('unicode', version, '', { ...actions, SAMPLE: 'opaquee\u0301dataend' })
  expect(result).toMatchObject({ calls: [probe], status: 1 })
  expect(result.output).toContain('network failure [redacted]')
  expect(result.output).not.toMatch(/opaque|data|end/)
})

it('redacts across writes and before clipping the log excerpt', () => {
  const boundary = 'network failure ' + 'x '.repeat(240) + 'https://synthetic42@host.invalid'
  for (const result of [trial('split'), trial('warm', version, boundary)]) {
    expect(result.calls).toEqual([probe])
    expect(result.status).toBe(1)
    expect(result.output).toContain('network failure')
    expect(result.output).toContain('[redacted]')
    expect(result.output).not.toMatch(/synthetic|host\.invalid/)
  }
})

it('keeps a useful reason on a long line or flood with a fixed byte bound', () => {
  for (const result of [trial('failed', 'vendor stalled ' + 'abc '.repeat(2000)), trial('flood')]) {
    expect(result.calls).toEqual([probe])
    expect(result.status).toBe(1)
    expect(result.output).toContain('vendor stalled')
    expect(result.output).toContain('[truncated]')
    expect(result.output.length).toBeLessThan(1200)
  }
})

it.each(['1.15.9', '0.99.0', '01.16.1', '1.16.9007199254740992'])('rejects version %s', (v) => {
  expect(trial('warm', version.replace('1.16.1', v))).toMatchObject({ status: 1, calls: [probe] })
})

it.each([
  version.trim(),
  version.trim() + '\r\n',
  version + '\n',
  ' ' + version,
  '\x1b[32m' + version,
])('rejects noncanonical banner %#', (text) => {
  expect(trial('warm', text)).toMatchObject({ status: 1, calls: [probe] })
})

it('preserves the release failure and trailing HTTP reason without a signed URL', () => {
  const err =
    lookup + 'GET https://person:synthetic42@host.invalid/?token=synthetic42 HTTP 403 Forbidden'
  const result = trial('failed', '', err)
  expect(result.calls).toEqual([probe])
  expect(result.status).toBe(1)
  expect(result.output).toContain(lookup.trim())
  expect(result.output).toContain('GET [redacted] HTTP 403 Forbidden')
  expect(result.output).not.toMatch(/synthetic42|host\.invalid|person/)
  console.log(result.output.trim())
})

it('admits a new stable major but still rejects stray or partial progress', () => {
  expect(trial('warm', version.replace('1.16.1', '2.0.0'))).toMatchObject({
    status: 0,
    calls: success,
  })
  for (const diagnostic of ['\n', 'warning\n', download.split('✔')[0]]) {
    expect(trial('warm', version, diagnostic)).toMatchObject({ status: 1, calls: [probe] })
  }
})
