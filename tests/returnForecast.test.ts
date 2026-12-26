import { expect, it } from 'vitest'
import type { Publication } from '../tools/flight/flying-return/owner'
import { decision } from '../tools/flight/return-forecast/check'

it('reports why a forecast failed instead of calling its answer unverified', () => {
  const source = {} as Publication
  expect(() => decision({ failure: 'Error: Command refused' }, source, 1)).toThrow(
    'Command refused',
  )
  expect(() => decision(undefined as never, source, 1)).toThrow('Unverified approach')
})
