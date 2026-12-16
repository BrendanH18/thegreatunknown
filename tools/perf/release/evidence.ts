import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import type { Evidence } from '../../../src/diagnostics/report.ts'

const required = {
  'mac-safari/startup': 3,
  'mac-safari/high': 3,
  'mac-safari/terrain': 3,
  'mac-chrome/startup': 3,
  'mac-chrome/high': 3,
  'mac-chrome/terrain': 3,
  'integrated-chrome/low': 3,
  'integrated-chrome/heap': 1,
  'iphone-safari/native': 1,
  'ipad-safari/native': 1,
}
const measurements = {
  startup: ['startup'],
  high: ['cadence', 'simulation', 'submission', 'gpu'],
  low: ['cadence'],
  terrain: ['crossings'],
  heap: ['trend'],
  native: ['manual'],
}
type Score = Record<string, unknown>

function target({ owner: o, scenario }: Evidence) {
  const mac = o.device === 'm-series-mac' && o.os === 'macos'
  if (o.browser === 'chrome' && (scenario === 'low' || scenario === 'heap')) {
    if (mac || (o.device === 'integrated' && ['linux', 'windows', 'macos'].includes(o.os)))
      return 'integrated-chrome'
  }
  if (mac) return 'mac-' + o.browser
  if (o.browser === 'safari') {
    if (o.device === 'iphone' && o.os === 'ios') return 'iphone-safari'
    if (o.device === 'ipad' && o.os === 'ipados') return 'ipad-safari'
  }
}

// Keep object key ordering and changes to owner, calibration or connection
// claims from turning a single observation into several independent runs.
function fingerprint(pass: Evidence) {
  const raw =
    pass.scenario === 'startup' ? [pass.result.startupMs, pass.result.startupBytes] : pass.result
  return JSON.stringify(raw, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  )
}

// Only called on results of the v2 packet importer, never raw JSON.
export function assess(passes: Evidence[], score: (pass: Evidence) => Score) {
  const issues: string[] = []
  const seen = new Set<string>()
  const owners = new Map<string, string>()
  const counts = new Map<string, number>()
  passes.forEach((pass, index) => {
    const result = score(pass)
    const group = target(pass)
    const o = pass.owner
    const slot = (group ?? o.device + '-' + o.browser) + '/' + pass.scenario
    const id = 'Pass ' + (index + 1) + ' ' + slot
    if (!group || !Object.hasOwn(required, slot) || !o.attested || !o.normalPower) {
      issues.push(id + ' unsupported or unattested')
      return
    }
    const owner = [o.device, o.os, o.browser, o.version].join('/')
    if (owners.has(group) && owners.get(group) !== owner) issues.push(id + ' mixed configurations')
    owners.set(group, owner)
    const key = fingerprint(pass)
    if (seen.has(key)) issues.push(id + ' duplicate observation')
    seen.add(key)
    if (pass.scenario === 'native') {
      result.manual =
        pass.manualConfirmed &&
        result.descriptive === true &&
        typeof pass.result !== 'string' &&
        pass.result.routeComplete
          ? 'pass'
          : 'unknown'
    }
    for (const metric of measurements[pass.scenario]) {
      if (result[metric] !== 'pass')
        issues.push(id + ' ' + metric + ' ' + (result[metric] ?? 'unknown'))
    }
    counts.set(slot, (counts.get(slot) ?? 0) + 1)
  })
  for (const [slot, needed] of Object.entries(required)) {
    const count = counts.get(slot) ?? 0
    if (count < needed) issues.push(slot + ' unknown (' + count + '/' + needed + ' submitted)')
  }
  return issues
}

export async function verify(files: string[], sha: string) {
  if (!files.length) return assess([], () => ({}))
  if (files.length > 64) throw Error('Too many packets')
  const reports = await import('../../../src/diagnostics/report.ts')
  if (
    !('importPacket' in reports) ||
    typeof reports.importPacket !== 'function' ||
    !('packetLimit' in reports) ||
    typeof reports.packetLimit !== 'number'
  )
    throw Error('Missing scenario v2 reader')
  const passes: Evidence[] = []
  for (const file of files) {
    const stat = statSync(file)
    if (!stat.isFile() || stat.size > reports.packetLimit) throw Error('Invalid packet length')
    passes.push(...reports.importPacket(readFileSync(file, 'utf8'), { sha, scenarioVersion: 2 }))
  }
  return assess(passes, reports.score)
}

if (import.meta.main) {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const args = process.argv.slice(2)
  const describe = args.length === 1 && args[0] === '--coverage'
  if (describe)
    console.log('::warning::Native M8 acceptance unknown. CI exercises software graphics only.')
  try {
    const issues = await verify(describe ? [] : args, sha)
    console.log(
      sha,
      issues.length ? 'Native evidence incomplete or failing' : 'Native evidence passed',
    )
    for (const issue of issues) console.log(issue)
    if (issues.length && !describe) process.exitCode = 1
  } catch {
    // Never echo an untrusted packet or a private file path to a shared log.
    console.error('Rejected evidence. Use original scenario v2 files for ' + sha)
    process.exitCode = 1
  }
}
