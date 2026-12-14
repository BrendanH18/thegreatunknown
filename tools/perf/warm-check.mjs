// Run after C510. Only the clean trace measures hitches. A capture pass
// separately verifies that taking screenshots does not hide a cold shader.
import assert from 'node:assert/strict'
import console from 'node:console'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { argv } from 'node:process'

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()

function read(directory, name, revision) {
  const data = JSON.parse(readFileSync(directory + '/' + name + '.json', 'utf8'))
  assert.equal(data.sha, revision)
  return data
}
function nearest(values, p = 0.95) {
  assert(values.length && values.every(Number.isFinite))
  return +values.sort((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(2)
}
const coldPrograms = []
function report(directory, revision, label) {
  for (const name of ['gpu', 'chromium', 'webkit']) {
    const { cold } = read(directory, name + '-startup', revision)
    const samples = cold.map((run) => {
      assert.equal(run.times.length, 12)
      const gaps = run.times.slice(1).map((t, i) => t - run.times[i])
      return {
        ready: Math.round(run.startupMs),
        first: Math.round(run.times[0]),
        largestGap: nearest(gaps, 1),
        interrupted: run.interrupted,
        cold: run.cold,
      }
    })
    console.log(JSON.stringify({ label, name, revision, samples }))
    for (const suffix of ['clean', 'captures']) {
      const { frames, prewarm } = read(directory, name + '-' + suffix, revision)
      assert(prewarm.pipelines > 0)
      assert(frames[0].fuel === 18000 && frames.at(-1).fuel < frames[0].fuel)
      assert(frames.every((f, i) => f.valid && f.frame === i && f.draws > 0))
      const gap = (row) => row.timestampMs - frames[row.frame - 1].timestampMs
      const intervals = frames.slice(1).map(gap)
      const stages = {}
      for (const stage of new Set(frames.map((row) => row.stage))) {
        const rows = frames.filter((row) => row.stage === stage)
        stages[stage] = {
          pipelines: rows.reduce((n, row) => n + row.pipelines, 0),
          worst: nearest(rows.filter((row) => row.frame > 0).map(gap), 1),
          sync: nearest(
            rows.map((row) => row.synchronousMs),
            1,
          ),
        }
      }
      for (const stage of ['opening', '1-burn', '2-burn', '1-cockpit', '2-cockpit'])
        assert(stages[stage])
      if (label === 'candidate') {
        for (const stage of ['opening', '1-burn', '2-burn']) {
          if (stages[stage].pipelines) coldPrograms.push(name + '-' + suffix + '-' + stage)
        }
      }
      console.log(
        JSON.stringify({
          label,
          name,
          suffix,
          warmedPipelines: prewarm.pipelines,
          stages,
          p95GapMs: nearest(intervals),
          worstGapMs: nearest(intervals, 1),
          p95SimulationMs: nearest(frames.map((f) => f.simulationMs)),
          p95SubmissionMs: nearest(frames.map((f) => f.submissionMs)),
          gpuDuration: 'unknown',
        }),
      )
    }
  }
}

if (argv[2] === '--pair') {
  // Compare with R2 and the same R2 checkout minus exactly the plume draw.
  const r2 = '865d8f347809498325359d27e5011360646176c1'
  report(argv[3] + '/original', r2, 'four submissions')
  report(argv[3] + '/control', r2, 'unwarmed')
} else {
  if (argv[2]) report(argv[2], '6bf54462487700a7a9a44ae71c64143c2424600a', 'prior baseline')
  if (argv[3]) report(argv[3], 'd420757ad44c042c4ba29617834b73b8f3edaa43', 'unwarmed')
}
report('artifacts/w10/flight-profile', sha, 'candidate')
assert.deepEqual(coldPrograms, [], 'opening or burn requested additional pipelines')
