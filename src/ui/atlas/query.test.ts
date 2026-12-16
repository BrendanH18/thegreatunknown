import { expect, it } from 'vitest'
import { cellQuery, exactQuery } from './query'

it('addresses all three signed axes without clamping or rounding', () => {
  expect(cellQuery([' -32768 ', '0', '+32767'])).toEqual({
    kind: 'cell',
    centre: [-32768, 0, 32767],
    page: 0,
  })
  for (const n of [' ', '-32769', '32768', '1e2', '0.1', 'Infinity', '0x20']) {
    expect(cellQuery(['0', n, '0'])).toBeUndefined()
  }
  expect(cellQuery(['1', '2'])).toBeUndefined()
})

it('accepts canonical IDs without inferring a destination exists', () => {
  for (const id of [
    'sun',
    'hyg/1',
    'hyg/999999',
    'gen/1/-32768,-32768,-32768/639',
    'gen/1/32767,0,0/0',
  ]) {
    expect(exactQuery(' ' + id + ' ')).toEqual({ kind: 'exact', id })
  }
  for (const id of [
    'Sol',
    'Sun',
    'hyg/0',
    'hyg/01',
    'hyg/1000000',
    'gen/1/0,-0,0/1',
    'gen/1/0,0,0/01',
    'gen/1/1,2,3/640',
    'gen/1/1,2,32768/0',
    'gen/1/+1,2,3/0',
    'gen/2/1,2,3/0',
    'gen/1/1,2,3/0/body',
    'gen/1/-32768,-32768,-32768/6390',
  ]) {
    expect(exactQuery(id)).toBeUndefined()
  }
})
