import { expect, it } from 'vitest'
import { defaultSettings } from '../core'
import type { Binding } from '../core/contracts'
import { swap } from './bindings'

it('offers every physical key without losing another assignment or changing the source', () => {
  const defaults = Object.freeze(defaultSettings().bindings)
  const actions = Object.keys(defaults) as Binding[]
  expect(actions).toHaveLength(34)
  for (const first of actions) {
    for (const second of actions) {
      const next = swap(defaults, first, second)
      expect(next).toEqual({
        ...defaults,
        [first]: defaults[second],
        [second]: defaults[first],
      })
      expect(swap(next, second, first)).toEqual(defaults)
    }
  }
})

it('preserves earlier edits across a three-way swap starting at implicit defaults', () => {
  const before = Object.freeze(swap({}, 'settings', 'pause'))
  const after = swap(before, 'pause', 'thrust')
  expect(after).toEqual({
    ...defaultSettings().bindings,
    settings: 'Escape',
    pause: 'Space',
    thrust: 'Comma',
  })
})
