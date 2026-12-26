import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import config from '../../playwright.config'

const workflow = readFileSync('.github/workflows/checks.yml', 'utf8')
const [checks, gate] = workflow.split('\n  verify:')
const [quality, ...browsers] = checks!.split(/^ {2}(?:e2e|browser-[\w-]+):$/m)
const [e2e, , input] = browsers

test('type-check once and build the same locked production bundle in every browser job', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(scripts.build).toBe('pnpm run typecheck && pnpm run bundle')
  expect(scripts.bundle).toBe('vite build')
  expect(workflow).toContain('permissions:\n  contents: read\n')
  expect(workflow).toContain('persist-credentials: false')
  expect(workflow).toContain('run: pnpm install --frozen-lockfile')
  expect(workflow).not.toContain('continue-on-error')
  expect(checks).not.toContain('always()')
  expect(quality).toContain('run: pnpm run build')
  expect(e2e).toContain('&bundle\n        run: pnpm run bundle')
  expect(browsers).toHaveLength(5)
  for (const job of browsers) {
    const setup = 'steps:\n      - *checkout\n      - *toolchain\n      - *install'
    expect(job).toContain(setup + '\n      - ' + (job === e2e ? '&bundle' : '*bundle'))
    expect(job).not.toMatch(/pnpm run (build|typecheck)\b/)
    expect(job).toContain('runs-on: ubuntu-24.04')
    expect(job).toContain('*diagnostics')
  }
})

test('the matrix covers every Playwright project and every shard exactly once', () => {
  const projects = config.projects!.map(({ name }) => name).sort()
  const engines = e2e!.match(/browser: \[(.+)\]/)![1]!.split(', ')
  expect(['http', ...engines].sort()).toEqual(projects)
  expect(quality).toContain('run: pnpm run test:e2e --project=http\n')
  expect(e2e).toContain('fail-fast: false')
  expect(e2e).not.toMatch(/(?:exclude|include|if):/)
  const shards: number[] = JSON.parse(e2e!.match(/shard: (\[.+\])/)![1]!)
  expect(shards.length).toBeGreaterThan(1)
  expect(shards).toEqual(Array.from({ length: shards.length }, (_, i) => i + 1))
  const weights = e2e!
    .match(/PWTEST_SHARD_WEIGHTS: '([\d:]+)'/)![1]!
    .split(':')
    .map(Number)
  expect(weights).toHaveLength(shards.length)
  expect(weights.every((weight) => weight > 0)).toBe(true)
  const command =
    'run: pnpm run test:e2e --project=${{ matrix.browser }} --shard=${{ matrix.shard }}'
  expect(e2e).toContain(command + '/' + shards.length + '\n')
  expect(e2e).toContain("TGU_SCREEN_MATRIX: '1'")
})

test('every input engine runs all five control suites', () => {
  expect(input).toContain('browser: [chromium, webkit, firefox]')
  expect(input).toContain('fail-fast: false')
  expect(input).not.toMatch(/(?:exclude|include):/)
  const steps = input!.split('\n      - ')
  const audio = steps.find((step) => step.includes('module-null-sink'))
  expect(audio).toContain("if: matrix.browser == 'firefox'")
  for (const suite of ['m8-input', 'landing-deck', 'port-deck', 'mission-art', 'mission-panel']) {
    const command = 'playwright test -c tests/' + suite + '/playwright.config.ts'
    const step = steps.find((s) => s.includes(command))
    expect(step).toContain(command + ' --project=${{ matrix.browser }} --workers=1')
    expect(step).not.toContain('if:')
  }
})

test('failure artifacts are distinct across engines, shards and reruns', () => {
  expect(e2e).toContain('DIAGNOSTIC_LABEL: ${{ matrix.browser }}-${{ matrix.shard }}')
  expect(input).toContain('DIAGNOSTIC_LABEL: ${{ matrix.browser }}')
  expect(quality).toMatch(
    /name: browser-failure-.*github\.job.*env\.DIAGNOSTIC_LABEL.*github\.run_attempt/,
  )
})

test('exercise the full transfer sweeps, real Earth data and both save catalogues', () => {
  expect(quality).toContain("LUNAR_SWEEP: '1'")
  expect(quality).toContain("CORRECTION_SWEEP: '1'")
  expect(quality).toContain('EARTH_DETAIL: public/earth-detail.bin')
  expect(quality).toContain('run: pnpm run test\n')
  expect(quality).toContain('pg_virtualenv -v 16')
  expect(quality).toContain('TGU_TEST_DATABASE_URL="postgresql://127.0.0.1:$PGPORT/$PGDATABASE"')
  expect(quality).toContain(
    'pnpm exec vitest run tests/cloud.test.ts tests/cloudRetired.test.ts tests/archiveTransfer.test.ts',
  )
})

test('verify waits for every job and runs even when a dependency fails', () => {
  const jobs = [...checks!.split('\njobs:\n')[1]!.matchAll(/^ {2}([\w-]+):$/gm)].map(
    (match) => match[1],
  )
  expect(gate).toContain(`needs: [${jobs.join(', ')}]`)
  expect(gate).toContain('if: always()')
  expect(gate).toContain("RESULTS: ${{ join(needs.*.result, ' ') }}")
})

test.each([
  ['success success success success success success', 0],
  ['success failure success success success success', 1],
  ['success success skipped success success success', 1],
  ['success success success success success cancelled', 1],
  ['success success success success success', 1],
  ['success success success success success success success', 1],
  ['', 1],
])('verify checks all job results (%s)', (results, status) => {
  const script = gate!.split('run: |\n')[1]!
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
    env: { RESULTS: results },
  })
  expect(result.status).toBe(status)
})
