import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Action } from '../core/contracts'
import { controls } from './controls'

const made: Record<string, unknown>[] = []
/** How long ago the current frame started, in ms. */
let slow = 0
beforeEach(() => {
  vi.useFakeTimers()
  made.length = 0
  slow = 0
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      setTimeout,
      clearTimeout,
      requestAnimationFrame: (run: () => void) => setTimeout(run, 10),
      cancelAnimationFrame: clearTimeout,
    }),
  )
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      querySelector: () => ({ focus() {} }),
      timeline: {
        get currentTime() {
          return performance.now() - slow
        },
      },
      createElement(tag: string) {
        const lamp = new Set<string>()
        const el = {
          append(label: string) {
            Object.assign(el, { label })
          },
          classList: { add: (s: string) => lamp.add(s), remove: (s: string) => lamp.delete(s) },
          lamp,
          lastElementChild: {},
          firstChild: { replaceWith: (text: unknown) => Object.assign(el, { hint: text }) },
          disabled: false,
          setPointerCapture() {},
          hasPointerCapture: () => false,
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

type Handler =
  | 'onkeydown'
  | 'onkeyup'
  | 'onclick'
  | 'onpointerdown'
  | 'onpointerup'
  | 'onpointercancel'
  | 'onlostpointercapture'
type Pressable = Record<Handler, (e: object) => void> & {
  onblur(): void
  lamp: Set<string>
  disabled: boolean
  title: string
  hint: unknown
  ariaDescription: string | null
}
function panel(assisted?: () => boolean) {
  const sent: Action[] = []
  const tray = controls(
    { append() {} } as unknown as HTMLElement,
    (a) => sent.push(a),
    new AbortController().signal,
    assisted,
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

const touch = (pointerId = 1) => ({ pointerId, button: 0 })

it('stretches a quick tap to one short pulse and never lengthens a hold', () => {
  const { button, values } = panel()
  const jet = button('Thrust')
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(30)
  jet.onpointerup(touch())
  jet.onlostpointercapture(touch())
  vi.advanceTimersByTime(69)
  expect(values().at(-1)).toBe('throttle 1')
  vi.advanceTimersByTime(1)
  expect(values()).toEqual(['throttle 0'])
  expect(jet.lamp.has('held')).toBe(false)
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(100)
  values()
  jet.onpointerup(touch())
  expect(values()).toEqual(['throttle 0'])
  vi.runAllTimers()
  expect(values()).toEqual([])
})

it('ends a run of fast taps one pulse after the last', () => {
  const { button, values } = panel()
  const jet = button('Thrust')
  for (let i = 0; i < 10; i++) {
    jet.onpointerdown(touch(i))
    jet.onpointerup(touch(i))
    vi.advanceTimersByTime(10)
  }
  expect(values()).not.toContain('throttle 0')
  vi.advanceTimersByTime(90)
  expect(values()).toEqual(['throttle 0'])
  vi.runAllTimers()
  expect(values()).toEqual([])
})

it('drops a pulse on Cut, a lost pointer, blur or a disabled tray, and not early on a new tap', () => {
  const { tray, button, values } = panel()
  const jet = button('Thrust')
  const stops: [string, () => void][] = [
    ['cut from a key', () => tray.cut()],
    ['Cut', () => button('Cut').onkeydown(press('Enter'))],
    ['blur', () => window.dispatchEvent(new Event('blur'))],
    ['hidden page', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['menu', () => tray.clear()],
    ['pause', () => tray.update({}, true)],
    ['touchdown', () => tray.update({}, false, 'Landed')],
  ]
  for (const [name, stop] of stops) {
    jet.onpointerdown(touch())
    jet.onpointerup(touch())
    expect(jet.lamp.has('held'), name).toBe(true)
    vi.advanceTimersByTime(60)
    values()
    stop()
    expect(jet.lamp.has('held'), name).toBe(false)
    expect(values().at(-1), name).toBe('throttle 0')
    // The old timer must not shorten the next tap.
    jet.onpointerdown(touch())
    jet.onpointerup(touch())
    vi.advanceTimersByTime(60)
    expect(jet.lamp.has('held'), name).toBe(true)
    vi.advanceTimersByTime(40)
    expect(jet.lamp.has('held'), name).toBe(false)
    values()
  }
  for (const lost of ['onpointercancel', 'onlostpointercapture'] as const) {
    jet.onpointerdown(touch())
    values()
    jet[lost](touch())
    expect(values(), lost).toEqual(['throttle 0'])
    vi.runAllTimers()
    expect(values(), lost).toEqual([])
  }
})

it('lets two quick taps on different jets each finish', () => {
  const { button, values } = panel()
  const jet = button('Thrust')
  const slide = button(labels()[0]!)
  jet.onpointerdown(touch(1))
  slide.onpointerdown(touch(2))
  jet.onpointerup(touch(1))
  slide.onpointerup(touch(2))
  vi.advanceTimersByTime(99)
  expect(values()).toEqual(['throttle 1', expect.not.stringMatching(/ 0$/)])
  vi.advanceTimersByTime(1)
  expect(values()).toHaveLength(2)
})

it('asks for a hold instead of kicking the ship near the ground', () => {
  const { tray, button, values } = panel()
  const jet = button('Thrust')
  tray.update({}, false, '', true)
  jet.onpointerdown(touch())
  jet.onpointerup(touch())
  expect(values()).toEqual(['throttle 1', 'throttle 0'])
  expect(jet.hint).toBe('Hold to thrust')
  vi.runAllTimers()
  expect(jet.hint).toBe('Thrust')
  expect(values()).toEqual([])
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(100)
  jet.onpointerup(touch())
  expect(jet.hint).toBe('Thrust')
})

it('takes over from a computer only once Thrust outlasts a tap', () => {
  const { button, values } = panel(() => true)
  const jet = button('Thrust')
  jet.onpointerdown(touch())
  expect(jet.lamp.has('held')).toBe(true)
  vi.advanceTimersByTime(99)
  jet.onpointerup(touch())
  jet.onlostpointercapture(touch())
  expect(jet.lamp.has('held')).toBe(false)
  expect(jet.hint).toBe('Hold to thrust')
  vi.runAllTimers()
  expect(jet.hint).toBe('Thrust')
  expect(values()).toEqual([])

  jet.onpointerdown(touch())
  vi.advanceTimersByTime(110)
  expect(values()).toEqual(['throttle 1'])
  jet.onpointerup(touch())
  expect(values()).toEqual(['throttle 0'])
  jet.onkeydown(press(' '))
  jet.onkeyup(press(' ', 'keyup'))
  vi.runAllTimers()
  expect(values()).toEqual([])
  jet.onkeydown(press('Enter'))
  vi.advanceTimersByTime(110)
  expect(values()).toEqual(['throttle 1'])
  jet.onkeyup(press('Enter', 'keyup'))
  expect(values()).toEqual(['throttle 0'])

  // Another jet and Cut never wait.
  const other = button(labels()[0]!)
  other.onpointerdown(touch())
  expect(values()).toHaveLength(1)
  other.onpointercancel(touch())
  values()
  button('Cut').onpointerdown(touch())
  expect(values()).toEqual(['abortBurn', 'throttle 0'])
})

it('lets a lift that waits behind a slow frame go before the takeover', () => {
  const { button, values } = panel(() => true)
  const jet = button('Thrust')
  jet.onpointerdown(touch())
  // This frame started 60 ms after the press. A lift may have come since.
  slow = 80
  vi.advanceTimersByTime(140)
  expect(values()).toEqual([])
  jet.onpointerup(touch())
  vi.runAllTimers()
  expect(values()).toEqual([])
})

it('never takes over late once anything else has ended the press', () => {
  let computer = true
  const { tray, button, values } = panel(() => computer)
  const jet = button('Thrust')
  const ends: [string, () => void][] = [
    ['cancelled', () => jet.onpointercancel(touch())],
    ['lost', () => jet.onlostpointercapture(touch())],
    ['second finger, Cut or Stop rotation', () => window.dispatchEvent(new Event('pointerdown'))],
    ['a key', () => window.dispatchEvent(new Event('keydown'))],
    ['a cut from the pad', () => tray.cut()],
    ['menu', () => tray.clear()],
    ['pause', () => tray.update({}, true)],
    ['touchdown', () => tray.update({}, false, 'Landed')],
    ['blur', () => window.dispatchEvent(new Event('blur'))],
    ['hidden page', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['the computer letting go', () => (computer = false)],
  ]
  for (const [name, end] of ends) {
    computer = true
    jet.onpointerdown(touch())
    vi.advanceTimersByTime(60)
    end()
    vi.advanceTimersByTime(1000)
    jet.onpointerup(touch())
    vi.runAllTimers()
    expect(values(), name).toEqual([])
    expect(jet.lamp.has('held'), name).toBe(false)
  }
})

it('keeps a switch press from taking over, and answers it in Manual', () => {
  let computer = true
  const { button, values } = panel(() => computer)
  const jet = button('Thrust')
  jet.onclick({ detail: 0 })
  expect(jet.hint).toBe('Manual first')
  vi.runAllTimers()
  expect(values()).toEqual([])
  computer = false
  jet.onclick({ detail: 0 })
  vi.advanceTimersByTime(100)
  expect(values()).toEqual(['throttle 1', 'throttle 0'])
})
