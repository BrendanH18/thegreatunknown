import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Action } from '../core/contracts'
import { controls } from './controls'

const made: Record<string, unknown>[] = []
beforeEach(() => {
  vi.useFakeTimers()
  made.length = 0
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      createElement(tag: string) {
        const lamp = new Set<string>()
        const el = {
          append(label: string) {
            Object.assign(el, { label })
          },
          classList: { add: (s: string) => lamp.add(s), remove: (s: string) => lamp.delete(s) },
          lamp,
          lastElementChild: {},
          disabled: false,
        }
        if (tag === 'button') made.push(el)
        return el
      },
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Pressable = Record<'onkeydown' | 'onkeyup' | 'onclick', (e: object) => void> & {
  onblur(): void
  lamp: Set<string>
  disabled: boolean
  title: string
  ariaDescription: string | null
}
function panel() {
  const sent: Action[] = []
  const tray = controls(
    { append() {} } as unknown as HTMLElement,
    (a) => sent.push(a),
    new AbortController().signal,
  )
  const button = (label: string) => made.find((el) => el.label === label) as unknown as Pressable
  const values = () =>
    sent.splice(0).map((a) => (a.type === 'control' ? a.axis + ' ' + a.value : a.type))
  return { tray, button, values }
}
const press = (key: string, type = 'keydown') => ({ key, type, repeat: false, preventDefault() {} })
const labels = () => made.map((el) => el.label as string)

it('keeps a jet on until both keys that hold it are released', () => {
  const { button, values } = panel()
  const label = labels()[0]!
  const jet = button(label)
  jet.onkeydown(press('Enter'))
  jet.onkeydown(press(' '))
  values()
  jet.onkeyup(press(' ', 'keyup'))
  expect(jet.lamp.has('held')).toBe(true)
  expect(values().at(-1)).not.toMatch(/ 0$/)
  jet.onkeyup(press('Enter', 'keyup'))
  expect(jet.lamp.has('held')).toBe(false)
  expect(values().at(-1)).toMatch(/ 0$/)
})

it('turns a click without a press into one bounded pulse', () => {
  const { button, values } = panel()
  const jet = button(labels()[0]!)
  jet.onclick({ detail: 1, stopPropagation() {} })
  expect(values()).toEqual([])
  jet.onclick({ detail: 0 })
  expect(jet.lamp.has('held')).toBe(true)
  expect(values()).toHaveLength(1)
  vi.advanceTimersByTime(100)
  expect(jet.lamp.has('held')).toBe(false)
  expect(values().at(-1)).toMatch(/ 0$/)
})

it('cuts any computer, including an armed burn', () => {
  const { button, values } = panel()
  button('Cut').onkeydown(press('Enter'))
  expect(values()).toEqual(['abortBurn', 'throttle 0'])
})

it('releases a jet held through touchdown and explains why it is off until liftoff', () => {
  const { tray, button, values } = panel()
  const jet = button(labels()[0]!)
  tray.update({}, false)
  jet.onkeydown(press(' '))
  values()
  const reason = 'Landed · choose Launch to steer'
  tray.update({}, false, reason)
  expect(jet.disabled).toBe(true)
  expect(jet.lamp.has('held')).toBe(false)
  expect(values()).toEqual([expect.stringMatching(/ 0$/)])
  expect(jet).toMatchObject({ title: reason, ariaDescription: reason })
  tray.update({}, false)
  expect(jet).toMatchObject({ disabled: false, title: '', ariaDescription: null })
  jet.onkeyup(press(' ', 'keyup'))
  expect(values()).toEqual([])
})

it('puts out a held Thrust when the pilot cuts from somewhere else', () => {
  const { tray, button, values } = panel()
  const thrust = button('Thrust')
  const jet = button(labels()[0]!)
  thrust.onkeydown(press(' '))
  jet.onkeydown(press('Enter'))
  values()
  tray.cut()
  expect(thrust.lamp.has('held')).toBe(false)
  expect(jet.lamp.has('held')).toBe(true)
  expect(values()).toEqual(['throttle 0'])
  tray.cut()
  expect(values()).toEqual([])
})
