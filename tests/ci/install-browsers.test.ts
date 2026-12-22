import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const azure = 'http://azure.archive.ubuntu.com/ubuntu/\tpriority:1'
const archive = 'https://archive.ubuntu.com/ubuntu/\tpriority:2'
const security = 'https://security.ubuntu.com/ubuntu/\tpriority:3'
const hosted = [azure, archive, security].join('\n')

test.each([
  ['github-hosted', hosted, hosted.replace('priority:1', 'priority:99')],
  ['github-hosted', azure, azure],
  ['github-hosted', archive, archive],
  ['self-hosted', hosted, hosted],
])('Ubuntu mirror priority on %s with %s', (runner, before, after) => {
  // Exercise the real sed command against a disposable list without privilege.
  const installer = readFileSync('tests/ci/install-browsers.sh', 'utf8').replace(
    '/etc/apt/apt-mirrors.txt',
    '$fixture',
  )
  const script = `
    set -eu
    fixture=$(mktemp)
    trap 'rm -f "$fixture"' EXIT
    printf '%s' "$BEFORE" > "$fixture"
    (
      pnpm() { :; }
      sudo() { [[ \${!#} == "$fixture" ]] && "$@"; }
      ${installer}
    )
    cat "$fixture"
  `
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, RUNNER_ENVIRONMENT: runner, BEFORE: before },
  })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toBe(after)
})

const call = 'call: pnpm exec playwright install --with-deps chromium webkit chrome firefox msedge'
const mirror = `Installing dependencies...
Switching to root user to install dependencies...
Get:1 file:/etc/apt/boat-mirrors.txt Mirrorlist [94 B]
Hit:2 http://ubuntu.mirrors.ovh.net/ubuntu noble InRelease
Err:14 https://packages.sury.org/php noble/main amd64 Packages
  File has unexpected size (300152 != 300148). Mirror sync in progress? [IP: 2a04:4e42:8d::820 443]
  Hashes of expected file:
   - Filesize:300148 [weak]
   - SHA256:d6ccf65b4c55ed0bd9cab21cbb7e9d7ca42bcbc70371caabba957a3ff7ac307c
   - SHA1:95ccbd0848458ac88813b2deb25754ff1017822c [weak]
   - MD5Sum:ec3ddb32799d200db53cedfe47f415ed [weak]
  Release file created at: Sun, 13 Dec 2026 21:06:17 +0000
Fetched 9,992 B in 0s (33.5 kB/s)
Reading package lists...
E: Failed to fetch https://packages.sury.org/php/dists/noble/main/binary-amd64/Packages.xz  File has unexpected size (300152 != 300148). Mirror sync in progress? [IP: 2a04:4e42:8d::820 443]
Failed to install browsers
Error: Installation process exited with code: 100
E: Some index files failed to download. They have been ignored, or old ones used instead.`

// Exercise the actual pipeline and exit statuses without network access or delays.
function simulate(first: string, status: number, second = 0, browsers: string[] = []) {
  const script = `
    exec 3>&1
    retry=no
    pnpm() {
      echo "call: pnpm $*" >&3
      if [[ "$retry" == yes ]]; then
        echo "$FIRST"
        return "$SECOND"
      fi
      echo "$FIRST" >&2
      return "$STATUS"
    }
    sleep() { echo "delay: $1"; retry=yes; }
    source tests/ci/install-browsers.sh
  `
  const result = spawnSync('bash', ['-c', script, 'install-browsers', ...browsers], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, FIRST: first, STATUS: String(status), SECOND: String(second) },
  })
  expect(result.stderr).toBe('')
  return { status: result.status, output: result.stdout }
}

test('browser prerequisites succeed once without delay', () => {
  const { status, output } = simulate('done', 0)
  expect(status).toBe(0)
  expect(output.split('\n')).toContain(call)
  expect(output).not.toContain('delay:')
})

test('keeps the requested browsers on the one permitted mirror retry', () => {
  const { status, output } = simulate(mirror, 1, 0, ['chromium', 'webkit'])
  expect(status).toBe(0)
  const selected = 'call: pnpm exec playwright install --with-deps chromium webkit'
  expect(output.split('\n').filter((line) => line.startsWith('call:'))).toEqual([
    selected,
    selected,
  ])
})

test.each([0, 1, 17])('one mirror retry propagates its exit code %i', (second) => {
  const { status, output } = simulate(mirror, 1, second)
  expect(status).toBe(second)
  expect(output.match(/delay: 15/g)).toHaveLength(1)
  expect(output.split('\n').filter((line) => line === call)).toHaveLength(2)
})

test.each([
  ['package manager', 'ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL', 1],
  ['mixed output', mirror + '\nError: unable to install dependencies', 1],
  ['interleaved output', mirror.replace('InRelease', 'InReleaseERR_PNPM_FETCH_403'), 1],
  ['additional apt failure', mirror + '\nE: The repository is not signed.', 1],
  ['other host', mirror.replaceAll('packages.sury.org', 'example.org'), 1],
  ['browser download', 'Failed to install browsers', 1],
  ['missing pnpm', 'pnpm: command not found', 127],
  ['unexpected exit', mirror, 42],
])('stops immediately on %s', (_, log, code) => {
  const { status, output } = simulate(log, code)
  expect(status).toBe(code)
  expect(output).not.toContain('delay:')
  expect(output.match(/call:/g)).toHaveLength(1)
})
