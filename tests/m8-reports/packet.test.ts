import { expect, it } from 'vitest'
import {
  exportPacket,
  exportReport,
  importPacket,
  importReport,
  packetLimit,
  passLimit,
  score,
  type Evidence,
} from '../../src/diagnostics/report'

const build = { sha: 'a'.repeat(40), scenarioVersion: 2 }
const owner = {
  device: 'boat',
  os: 'linux',
  browser: 'chromium',
  version: '160',
  attested: true,
  normalPower: true,
} as const
const startup: Evidence = {
  ...build,
  owner,
  scenario: 'startup',
  result: {
    startupBytes: -1,
    startupMs: 7900,
    cold: false,
    sameHost: false,
    freshContext: false,
    mbps: -1,
    rttMs: -1,
  },
}
const stopped: Evidence = {
  ...build,
  owner,
  scenario: 'native',
  manualConfirmed: false,
  calibration: null,
  result: 'interrupted',
  interruption: 'focus',
}

it('preserves single reports, interrupted attempts and order without authorizing a pass', () => {
  const packet = exportPacket([startup, stopped])
  const input = importPacket(packet, build)
  expect(input).toEqual([startup, stopped])
  expect(input.map(score)).toEqual([{ startup: 'unknown' }, { hz: -1, workload: 'unknown' }])
  expect(importPacket(exportReport(startup), build)).toEqual([startup])
  expect(() => importReport(packet, build)).toThrow()
  expect(() => exportPacket([])).toThrow()
  expect(() => exportPacket(Array<Evidence>(passLimit + 1).fill(stopped))).toThrow()
})

it('rechecks every envelope, identity, version, verdict and byte bound', () => {
  const packet = exportPacket([startup, stopped])
  for (const bad of [
    packet.replace('focus', 'private'),
    packet.replace('workload":"unknown', 'workload":"pass'),
    packet.replace('manualConfirmed":false', 'manualConfirmed":true'),
    packet.replace('scenarioVersion":2', 'scenarioVersion":1'),
    packet.replace('schema":2', 'schema":1'),
    packet.replace('reports":[', 'reports":[],"reports":['),
    packet.replace('reports":[', 'extra":null,"reports":['),
    packet.replace('160', '161'),
    packet.replace('linux', 'windows'),
    packet.replace('chromium', 'chrome'),
    packet.replace(build.sha, 'b'.repeat(40)),
    packet.slice(0, -1),
    ' '.repeat(packetLimit) + packet,
  ])
    expect(() => importPacket(bad, build)).toThrow()
  expect(() => importPacket(packet, { ...build, sha: 'b'.repeat(40) })).toThrow()
  expect(() => importPacket(packet, { ...build, scenarioVersion: 1 })).toThrow()
})
