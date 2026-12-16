import { check, same } from '../earth-support/rig'
import { eligible, type Live, type Publication } from '../flying-return'
import type { Waypoints } from '../earth-link/waypoints'
import { zeroControls } from '../../../src/flight/telemetry'
import { axes, limit } from './prefix'

// Exported only from the isolated forecast program. The original insertion
// and C4206 claim run in a disposable world, with no live control objects.
import * as source from '../flying-return'
type PrivateFactory = typeof source & {
  insertion: () => Live
  connect: (live: Live) => ReturnType<typeof source.createOrbit>
}
const { insertion, connect } = source as PrivateFactory
export type Request = { id: number; opening: Publication; inputs: Float64Array; mask: Uint8Array }
type State = ReturnType<Waypoints['sample']>
export type Answer = {
  id: number
  first: Publication
  tick: number
  time: number
  clearance: number
  fuel: number
  phase: 'gate' | 'refused'
  choices: string[]
  notice: string
}

function replay(live: Live, x: Publication, inputs: Float64Array) {
  const t = live.t
  check(
    eligible(x) &&
      x.ticks <= limit &&
      inputs instanceof Float64Array &&
      inputs.length === x.ticks * axes.length,
    'Invalid prefix',
  )
  for (let n = 0; n < x.ticks; n++) {
    for (let k = 0; k < axes.length; k++) {
      const v = inputs[n * axes.length + k]!
      check(Number.isFinite(v) && Math.abs(v) <= 1 && (k !== 0 || v >= 0), 'Invalid axis')
      t.nav.controls[axes[k]!] = v
    }
    t.tick(1 / 60, 0, 0)
    check(t.stats().ticks === n + 1, 'Interrupted replay')
  }
  Object.assign(t.nav.controls, zeroControls())
  t.pause(true)
}
function steer(g: Waypoints, first: Publication, id: number) {
  let x: State = g.sample()
  check(
    x.tick === first.ticks && x.fuel === first.ship.fuel && x.time === first.time,
    'Wrong guide',
  )
  check(g.send('begin', x), 'Begin refused')
  const choices: string[] = []
  for (let i = 0; i < 60000; i++) {
    const n = g.step(1, 8),
      y = g.sample()
    check(
      (n === 0 || n === 1) &&
        y.tick === x.tick + n &&
        y.fuel <= x.fuel &&
        y.fuel >= 0 &&
        Number.isFinite(y.time) &&
        y.time >= x.time,
      'Clock or fuel',
    )
    x = y
    const q =
      g.waiting() ?? (x.phase === 'offer' ? 'descend' : x.phase === 'checkpoint' ? 'lower' : null)
    if (q) {
      check(choices.length < 4 && g.send(q, x), 'Command refused')
      choices.push(q)
      continue
    }
    if (x.phase === 'refused' || x.phase === 'gate') {
      const { phase, tick, time, clearance, fuel, notice } = x
      return { id, first, tick, time, clearance, fuel, phase, choices, notice } satisfies Answer
    }
  }
  throw Error('No forecast boundary')
}

export async function run({ id, opening, inputs, mask }: Request): Promise<Answer> {
  check(
    Number.isSafeInteger(id) && id > 0 && mask instanceof Uint8Array && mask.length === 4194304,
    'Bad request',
  )
  const other = insertion(),
    root = connect(other)
  try {
    replay(other, opening, inputs)
    const first = root.hold()
    check(same(first, opening), 'Mismatched orbit')
    const ticket = await root.prepare(first, mask, new AbortController().signal)
    const { guide } = root.claim(ticket, first)
    return steer(guide, first, id)
  } finally {
    root.dispose()
  }
}
