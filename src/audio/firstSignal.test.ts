import { expect, it } from 'vitest'
import { firstSignal, noteStart } from './firstSignal'

it('removes only the first bass release guard without advancing the audio clock', () => {
  const notes = [0, 0.36, 1.1, 2.4]
  const schedule = (phrases: number) =>
    notes.map((delay) => noteStart(5, delay, firstSignal(phrases, 'cockpit', false, false, 0.7)))
  const stock = [5.1, 5.46, 6.2, 7.5].map((time) => expect.closeTo(time, 9))
  expect(schedule(0)).toEqual([5, ...stock.slice(1)])
  expect(schedule(1)).toEqual(stock)
  expect(schedule(2)).toEqual(stock)
  expect(noteStart(0, 0, true)).toBe(0)
})

it('preserves the original attack outside an active cockpit and for reduced stimulation', () => {
  for (const view of ['chase', 'photo'] as const)
    expect(firstSignal(0, view, false, false, 0.7)).toBe(false)
  for (const volume of [0, -1, NaN, Infinity])
    expect(firstSignal(0, 'cockpit', false, false, volume)).toBe(false)
  expect(firstSignal(0, 'cockpit', true, false, 0.7)).toBe(false)
  expect(firstSignal(0, 'cockpit', false, true, 0.7)).toBe(false)
})
