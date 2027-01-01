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
  | 'onpointermove'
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
/** A flight under one computer after another. Each choice is a new watch. */
function computers(who = 'rate') {
  const helm = { who, watch: 0 }
  let cuts = 0
  let moving = false
  return {
    helm: () => helm,
    zero: () => moving,
    move: (on = true) => void (moving = on),
    cut: () => void cuts++,
    cuts: () => cuts,
    relieve(next: string) {
      helm.who = next
      helm.watch++
    },
    /** The pilot takes over by steering, or the computer lets go. */
    steer(next = '') {
      helm.who = next
    },
  }
}
function panel(link?: ReturnType<typeof computers>) {
  const sent: Action[] = []
  const tray = controls(
    { append() {} } as unknown as HTMLElement,
    (a) => sent.push(a),
    new AbortController().signal,
    link,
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

it('cuts any computer, including an armed burn, and any other source of thrust', () => {
  const link = computers('')
  const { button, values } = panel(link)
  const cut = button('Cut')
  cut.onkeydown(press('Enter'))
  expect(values()).toEqual(['abortBurn', 'throttle 0'])
  cut.onpointerdown(touch())
  cut.onpointerup(touch())
  cut.onclick({ detail: 0 })
  expect(link.cuts()).toBe(3)
  // Letting go of Thrust is no Cut. Another hand may still hold it.
  button('Thrust').onkeydown(press(' '))
  button('Thrust').onkeyup(press(' ', 'keyup'))
  expect(link.cuts()).toBe(3)
})

it('ends a mouse hold with its own button, even while another is down', () => {
  const { button, values } = panel()
  const jet = button('Thrust')
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(200)
  jet.onpointermove({ ...touch(), buttons: 3 })
  expect(values()).toEqual(['throttle 1'])
  jet.onpointermove({ ...touch(), buttons: 2 })
  expect(values()).toEqual(['throttle 0'])
  expect(jet.lamp.has('held')).toBe(false)
  jet.onpointermove({ ...touch(), buttons: 2 })
  jet.onpointerup(touch())
  vi.runAllTimers()
  expect(values()).toEqual([])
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

it('keeps a hold on Thrust through a bounce, and lets go when the pilot or the ground does', () => {
  const { tray, button, values } = panel()
  const thrust = button('Thrust')
  const jet = button(labels()[0]!)
  const cut = button('Cut')
  const reason = 'Gear settling · Wait to launch'
  const settle = () => tray.update({}, false, reason, true, true)
  const lift = () => thrust.onpointerup(touch())
  const ends: [string, () => void][] = [
    ['lift', lift],
    ['release outside', () => thrust.onpointermove({ ...touch(), buttons: 0 })],
    ['cancel', () => thrust.onpointercancel(touch())],
    ['lost capture', () => thrust.onlostpointercapture(touch())],
    ['Cut on the tray', () => cut.onpointerdown(touch(2))],
    ['cut from a key', () => tray.cut()],
    ['blur', () => window.dispatchEvent(new Event('blur'))],
    ['pause', () => tray.update({}, true, reason, true, true)],
    ['touchdown', () => tray.update({}, false, 'Landed', true)],
  ]
  for (const [name, end] of ends) {
    tray.update({}, false, '', true)
    thrust.onpointerdown(touch())
    vi.advanceTimersByTime(200)
    values()
    settle()
    settle()
    expect(values(), name).toEqual([])
    expect(thrust, name).toMatchObject({ disabled: false, title: reason })
    expect(thrust.lamp.has('held'), name).toBe(true)
    expect(cut.disabled, name).toBe(false)
    expect(jet.disabled, name).toBe(true)
    end()
    expect(values().at(-1), name).toBe('throttle 0')
    expect(thrust.lamp.has('held'), name).toBe(false)
    // Nothing is down any more. A new press waits until the ship flies again.
    settle()
    expect(thrust.disabled && cut.disabled, name).toBe(true)
    // The browser reports a finger on a disabled button too.
    thrust.onpointerdown(touch())
    vi.advanceTimersByTime(200)
    settle()
    expect(thrust.lamp.has('held') || !thrust.disabled, name).toBe(false)
    tray.update({}, false, '', true)
    expect(values(), name).toEqual([])
  }
  thrust.onpointerdown(touch())
  values()
  settle()
  tray.update({}, false, '', true)
  expect(values()).toEqual([])
  expect(thrust.lamp.has('held')).toBe(true)
})

it('lets go of a held jet when another tab changes the keys, not the volume', () => {
  const { tray, button, values } = panel()
  const thrust = button('Thrust')
  tray.update({ thrust: 'Space' }, false)
  thrust.onpointerdown(touch())
  values()
  tray.update({ thrust: 'Space' }, false)
  expect(thrust.lamp.has('held')).toBe(true)
  expect(values()).toEqual([])
  tray.update({ thrust: 'Space', view: 'KeyQ' }, false)
  expect(thrust.lamp.has('held')).toBe(false)
  expect(values()).toEqual(['throttle 0'])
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
    tray.update({}, false)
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
  const { button, values } = panel(computers())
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
  const { button, values } = panel(computers())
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
  const link = computers()
  const { tray, button, values } = panel(link)
  const jet = button('Thrust')
  const ends: [string, () => void][] = [
    ['cancelled', () => jet.onpointercancel(touch())],
    ['lost', () => jet.onlostpointercapture(touch())],
    ['a cut from the pad', () => tray.cut()],
    ['menu', () => tray.clear()],
    ['pause', () => tray.update({}, true)],
    ['touchdown', () => tray.update({}, false, 'Landed')],
    ['blur', () => window.dispatchEvent(new Event('blur'))],
    ['hidden page', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['the computer letting go', () => link.relieve('')],
    ['another mode', () => link.relieve('approach')],
    ['its own mode chosen again', () => (link.relieve('level'), link.relieve('rate'))],
  ]
  for (const [name, end] of ends) {
    link.relieve('rate')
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

it('still takes over when the pilot looks around, steers or presses another key', () => {
  const link = computers()
  const { button, values } = panel(link)
  const jet = button('Thrust')
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(40)
  window.dispatchEvent(new Event('pointerdown'))
  window.dispatchEvent(new Event('keydown'))
  // Steering out of Rate leaves its throttle set, which still needs a hold.
  link.steer('trim')
  vi.advanceTimersByTime(40)
  expect(values()).toEqual([])
  vi.advanceTimersByTime(40)
  expect(values()).toEqual(['throttle 1'])
  jet.onpointerup(touch())
  values()
  // Steering out of Approach leaves nothing on, so nothing is left to protect.
  link.relieve('approach')
  jet.onpointerdown(touch())
  vi.advanceTimersByTime(20)
  link.steer()
  vi.advanceTimersByTime(10)
  expect(values()).toEqual(['throttle 1'])
})

it('keeps a switch press from taking over, and answers it once nothing else flies', () => {
  const link = computers()
  const { tray, button, values } = panel(link)
  const jet = button('Thrust')
  jet.onclick({ detail: 0 })
  expect(jet.hint).toBe('Rate stays on')
  tray.refresh()
  expect(jet.hint).toBe('Rate stays on')
  link.steer('trim')
  tray.refresh()
  expect(jet.hint).toBe('Thrust')
  jet.onclick({ detail: 0 })
  expect(jet.hint).toBe('Throttle stays set')
  expect(values()).toEqual([])
  link.steer()
  jet.onclick({ detail: 0 })
  expect(jet.hint).toBe('Thrust')
  vi.advanceTimersByTime(100)
  expect(values()).toEqual(['throttle 1', 'throttle 0'])
})

it.each([
  ['level', 'Level stays on'],
  ['rate', 'Rate on, use Zero rates'],
  ['approach', 'Approach stays on'],
  ['ascent', 'To orbit stays on'],
  ['descend', 'Descend stays on'],
  ['guidance', 'Guidance stays on'],
  ['trim', 'Throttle stays set'],
  ['transfer', 'Autopilot stays on'],
])('tells a switch pilot that %s keeps flying', (who, advice) => {
  const link = computers(who)
  link.move()
  const { button, values } = panel(link)
  const jet = button('Thrust')
  jet.onclick({ detail: 0 })
  expect(jet.hint).toBe(advice)
  expect(values()).toEqual([])
})

it('stops naming Zero rates once the deck has put it away', () => {
  const link = computers('rate')
  link.move()
  const { tray, button } = panel(link)
  const jet = button('Thrust')
  jet.onclick({ detail: 0 })
  tray.refresh()
  expect(jet.hint).toBe('Rate on, use Zero rates')
  link.move(false)
  tray.refresh()
  expect(jet.hint).toBe('Rate stays on')
  vi.advanceTimersByTime(2500)
  expect(jet.hint).toBe('Thrust')
})
