import { afterEach, expect, it, vi } from 'vitest'
import { createPads } from './input-pads'

function pad(index: number) {
  return {
    index,
    id: 'pad ' + index,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
}

function setup() {
  const a = pad(0)
  const b = pad(1)
  const read = vi.fn(() => [a, b])
  vi.stubGlobal('navigator', { getGamepads: read })
  return { a, b, read, pads: createPads() }
}

afterEach(() => vi.unstubAllGlobals())

it('ignores unused buttons on a ready pad but still requires full release after reset', () => {
  const { a, b, pads } = setup()
  pads.poll()
  a.buttons[6]!.pressed = true
  expect(pads.poll()).toBeUndefined()
  expect(pads.stats.padBlocked).toBe('none')
  b.axes[0] = 1
  expect(pads.poll()).toBe(b)
  b.axes[0] = 0
  pads.poll()
  a.axes[1] = -1
  expect(pads.poll()).toBe(a)
  expect(pads.state.pressed).toBe(1 << 18)

  pads.reset()
  a.axes[1] = 0
  pads.poll()
  expect(pads.stats.padBlocked).toContain('0 release/centre button 6')
  a.axes[1] = -1
  expect(pads.poll()).toBeUndefined()
  a.buttons[6]!.pressed = false
  expect(pads.poll()).toBeUndefined()
  a.axes[1] = 0
  pads.poll()
  a.axes[1] = -1
  expect(pads.poll()).toBe(a)
})

it('keeps the moving owner and requires release on both sides of a handover', () => {
  const { a, b, pads } = setup()
  a.connected = false
  expect(pads.poll()).toBeUndefined()
  b.buttons[7]!.value = 1
  expect(pads.poll()).toBe(b)
  a.connected = true
  expect(pads.poll()).toBe(b)
  a.buttons[0]!.pressed = true
  expect(pads.poll()).toBe(b)
  expect(pads.state.pressed).toBe(0)
  b.buttons[7]!.value = 0
  expect(pads.poll()).toBeUndefined()
  expect(pads.poll()).toBeUndefined()
  expect(pads.stats.padBlocked).toContain('0 release/centre button 0')
  a.buttons[0]!.pressed = false
  pads.poll()
  a.buttons[0]!.pressed = true
  expect(pads.poll()).toBe(a)
  expect(pads.state.pressed).toBe(1)
  pads.poll()
  expect(pads.state.pressed).toBe(0)
})

it('breaks simultaneous ties once and never inherits a held trigger on disconnect', () => {
  const { a, b, pads } = setup()
  pads.poll()
  a.axes[0] = -1
  b.buttons[7]!.value = 1
  expect(pads.poll()).toBe(a)
  a.connected = false
  expect(pads.poll()).toBeUndefined()
  expect(pads.poll()).toBeUndefined()
  expect(pads.state.throttle).toBe(0)
  b.buttons[7]!.value = 0
  pads.poll()
  b.buttons[7]!.value = 1
  expect(pads.poll()).toBe(b)
})

it('rejects layout changes, replacement at the same slot and denied access', () => {
  const { a, b, pads, read } = setup()
  b.mapping = ''
  pads.poll()
  expect(pads.stats.padBlocked).toContain('1 unsupported')
  a.buttons[7]!.value = 1
  expect(pads.poll()).toBe(a)
  a.id = 'replacement'
  expect(pads.poll()).toBeUndefined()
  a.buttons[7]!.value = 0
  pads.poll()
  read.mockImplementationOnce(() => {
    throw new Error('denied')
  })
  expect(pads.poll()).toBeUndefined()
  expect(pads.stats.padStatus).toBe('access denied')
  a.buttons[7]!.value = 1
  expect(pads.poll()).toBeUndefined()
  a.buttons[7]!.value = 0
  pads.poll()
  a.buttons[7]!.value = 1
  expect(pads.poll()).toBe(a)
  a.mapping = ''
  expect(pads.poll()).toBeUndefined()
  expect(pads.stats.padBlocked).toContain('0 unsupported')
  a.mapping = 'standard'
  expect(pads.poll()).toBeUndefined()
  expect(pads.stats.armed).toBe(false)
})

it('reports persistent drift and never uses a timeout to rearm a held trigger', () => {
  const { a, b, pads } = setup()
  a.axes[3] = 0.151
  b.buttons[7]!.value = 0.051
  for (let tick = 0; tick < 3600; tick++) {
    if (pads.poll()) throw new Error('activated while drifting')
  }
  expect(pads.stats.armed).toBe(false)
  expect(pads.stats.padBlocked).toContain('0 release/centre axis 3')
  expect(pads.stats.padBlocked).toContain('1 release/centre button 7')
  b.buttons[7]!.value = 0.05
  pads.poll()
  b.buttons[7]!.value = 1
  expect(pads.poll()).toBe(b)
  expect(pads.state.throttle).toBe(1)
})
