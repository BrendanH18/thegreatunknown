import { expect, it, vi } from 'vitest'
import { portPose } from '../core/ports'
import { makePort } from '../physics/ports'
import { solarSystem } from '../universe'
import { arrive } from './arrival'
import { createPortControl } from './portControl'
import { zeroControls } from './telemetry'

function opening() {
  const sol = solarSystem()
  const { ship, time } = arrive(
    sol.bodies.find((body) => body.id === 'earth')!,
    false,
  )
  const nav = {
    warp: 1,
    paused: false,
    rails: false,
    target: 'earth',
    controls: zeroControls(),
    nodes: [],
    trajectory: null,
  }
  const ports = createPortControl(sol, ship, nav, time)
  ports.guard(time)
  const sample = vi.spyOn(ports.display.port!, 'sample')
  return { sol, ship, time, ports, sample }
}

it('reuses the committed port pose but rereads the ship at the same time', () => {
  const { ship, time, ports, sample } = opening()
  const end = time + 1 / 120
  expect(ports.after(end)).toBe(false)
  const range = ports.display.reading!.range
  ship.position.x += 10
  ports.guard(end)
  expect(ports.display.reading!.range).not.toBe(range)
  expect(sample).toHaveBeenCalledTimes(1)
  ports.dispose()
})

it('keeps separate station samples through interpolation, rewind and a change of world', () => {
  const { sol, ship, time, ports, sample } = opening()
  const visual = ports.sampler()
  const live = ports.sampler()
  const initial = live('earth', ship.position, time)!
  const view = visual('earth', ship.position, time)!
  expect(view.pose).toEqual(initial.pose)
  expect(view.pose).not.toBe(initial.pose)
  const shifted = { ...ship.position, x: ship.position.x + 100 }
  expect(visual('earth', shifted, time)!.range).not.toBe(initial.range)
  expect(sample).toHaveBeenCalledTimes(2)
  expect(visual('earth', ship.position, time + 0.01)!.pose).not.toEqual(initial.pose)
  expect(visual('earth', ship.position, time)!.pose).toEqual(initial.pose)
  const moon = portPose()
  makePort(sol, 'moon')!.sample(time, moon)
  expect(visual('moon', moon.position, time)!.pose).toEqual(moon)
  expect(visual('earth', ship.position, time)!.pose).toEqual(initial.pose)
  ports.dispose()
})
