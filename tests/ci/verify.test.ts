import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const workflow = readFileSync('.github/workflows/checks.yml', 'utf8')
const [checks, gate] = workflow.split('\n  verify:')

test('verify waits for every job and runs even when a dependency fails', () => {
  const jobs = [...checks!.split('\njobs:\n')[1]!.matchAll(/^ {2}([\w-]+):$/gm)].map(
    (match) => match[1],
  )
  expect(gate).toContain(`needs: [${jobs.join(', ')}]`)
  expect(gate).toContain('if: always()')
  expect(gate).toContain("RESULTS: ${{ join(needs.*.result, ' ') }}")
})

test.each([
  ['success success success success success', 0],
  ['success failure success success success', 1],
  ['success success skipped success success', 1],
  ['success success success success cancelled', 1],
  ['success success success success', 1],
  ['', 1],
])('verify checks all job results (%s)', (results, status) => {
  const script = gate!.split('run: |\n')[1]!
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
    env: { RESULTS: results },
  })
  expect(result.status).toBe(status)
})
