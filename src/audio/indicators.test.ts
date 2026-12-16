import { expect, it, vi } from 'vitest'
import { createIndicators, indicators } from './indicators'

const active = { cockpit: true, ui: true, paused: false, muted: false, reduced: false }
const signals = Object.keys(indicators) as (keyof typeof indicators)[]

function fixture() {
  function node() {
    return {
      connect: vi.fn((other) => other),
      disconnect: vi.fn(),
    }
  }
  function param() {
    return { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }
  }
  const ship = node()
  const ui = node()
  const ctx = Object.assign(new EventTarget(), {
    currentTime: 1,
    state: 'running',
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createOscillator: vi.fn(() => ({
      ...node(),
      frequency: param(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    })),
  })
  const remove = vi.spyOn(ctx, 'removeEventListener')
  const bank = createIndicators(
    ctx as unknown as BaseAudioContext,
    ship as unknown as AudioNode,
    ui as unknown as AudioNode,
  )
  return { bank, ctx, ui, ship, remove }
}

it('keeps eight distinct labels and motifs with bounded, independent cooldowns', () => {
  const { bank, ctx, ui, ship } = fixture()
  const palette = Object.values(indicators)
  expect(new Set(palette.map((item) => item.label)).size).toBe(8)
  expect(new Set(palette.map((item) => item.hz.join())).size).toBe(8)
  expect(bank.play('thermal')).toBe(false)
  bank.update(active)
  for (const key of signals) {
    const { hz, pulse, repeat, bus } = indicators[key]
    expect(repeat).toBeGreaterThan(hz.length * (pulse + 0.03))
    expect(bank.play(key)).toBe(true)
    const gate = ctx.createGain.mock.results.at(-1)!.value
    expect(gate.connect).toHaveBeenCalledWith(bus === 'ship' ? ship : ui)
  }
  for (let i = 0; i < 100; i++) for (const key of signals) expect(bank.play(key)).toBe(false)
  expect(bank.stats()).toEqual({ voices: 8, played: 8, suppressed: 801 })
  ctx.currentTime = 1.22
  expect(bank.play('confirm')).toBe(true)
  expect(bank.play('fuel')).toBe(false)
  ctx.currentTime = 9
  expect(bank.play('fuel')).toBe(true)
})

it('fades only the affected bus and never reopens a released voice', () => {
  const { bank, ctx } = fixture()
  bank.update(active)
  bank.play('terrain')
  bank.play('discovery')
  const [, ship, , ui] = ctx.createGain.mock.results
  ctx.currentTime = 1.05
  bank.update({ ...active, cockpit: false })
  expect(ship!.value.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.062)
  expect(ui!.value.gain.linearRampToValueAtTime).not.toHaveBeenCalled()
  expect(bank.play('fuel')).toBe(false)
  bank.update({ ...active, paused: true })
  expect(bank.play('confirm')).toBe(false)
  bank.update({ ...active, muted: true })
  expect(bank.play('abort')).toBe(false)
  bank.update(active)
  for (const gate of [ship, ui])
    expect(gate!.value.gain.linearRampToValueAtTime).toHaveBeenCalledOnce()
  bank.update({ ...active, ui: false })
  expect(bank.play('confirm')).toBe(false)
  expect(bank.play('ignition')).toBe(true)
  bank.update({ ...active, reduced: true })
  expect(bank.play('confirm')).toBe(false)
  expect(bank.play('thermal')).toBe(true)
  const tone = ctx.createOscillator.mock.results.at(-1)!.value
  expect(tone.frequency.setValueAtTime).toHaveBeenCalledOnce()
  expect(ctx.createGain.mock.results.at(-1)!.value.gain.value).toBeLessThan(0.5)
})

it('drops frozen voices, applies mute while interrupted and handles close during disposal', () => {
  const { bank, ctx, remove } = fixture()
  bank.update(active)
  bank.play('ignition')
  ctx.state = 'interrupted'
  ctx.dispatchEvent(new Event('statechange'))
  expect(bank.stats().voices).toBe(0)
  expect(bank.play('thermal')).toBe(false)
  bank.update({ ...active, muted: true })
  ctx.state = 'running'
  expect(bank.play('thermal')).toBe(false)
  bank.update(active)
  expect(bank.play('thermal')).toBe(true)
  ctx.createOscillator.mock.results.at(-1)!.value.onended()
  expect(bank.stats().voices).toBe(0)
  bank.play('abort')
  bank.dispose()
  bank.dispose()
  expect(bank.play('confirm')).toBe(false)
  ctx.state = 'closed'
  ctx.dispatchEvent(new Event('statechange'))
  expect(remove).toHaveBeenCalledOnce()
  for (const node of [...ctx.createOscillator.mock.results, ...ctx.createGain.mock.results]) {
    expect(node.value.disconnect).toHaveBeenCalledOnce()
  }
})
