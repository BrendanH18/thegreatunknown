import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { decodeCatalogue } from '../../universe/catalogue'
import { solarSystem } from '../../universe/sol'
import { marker, type Mark } from './geometry'
import { matchedAlias, searchStars } from './search'

const sun = solarSystem().star
const all = () => true
const visitable = (point: Mark) => point.canVisit
const mark = (id: string, name: string, canVisit = true) =>
  marker({ ...sun, id, name }, sun, new Set(), canVisit)

it('moves a full name ahead of substrings without reordering ties or the sample', () => {
  const near = mark('hyg/117979', 'Gl 15B', false)
  const exact = mark('hyg/442', 'Gl 1')
  const far = mark('hyg/118281', 'Gl 166B')
  const points = Object.freeze([near, exact, far])
  expect(searchStars(points, '  gL   1  ', all)).toMatchObject({
    matches: [exact, near, far],
    action: 'exact',
  })
  expect(searchStars(points, 'gl', all).matches).toEqual(points)
  expect(searchStars(points, '', visitable).matches).toEqual([exact, far])
  const twin = mark('hyg/2', 'GL 1')
  expect(searchStars([...points, twin], 'Gl 1', all)).toMatchObject({
    matches: [exact, twin, near, far],
    action: 'ambiguous',
  })
})

it('respects the travel filter while detecting a hidden exact name, ID or origin', () => {
  const longer = mark('hyg/42821', 'Gl 321')
  const hidden = mark('hyg/428', 'Gl 2', false)
  const near = mark('hyg/999', 'Gl 21')
  const points = [longer, near, hidden]
  for (const [input, other] of [
    [' HYG/428 ', longer],
    ['Gl 2', near],
  ] as const) {
    expect(searchStars(points, input, visitable)).toMatchObject({
      action: 'reveal',
      matches: [other],
    })
    expect(searchStars(points, input, all)).toMatchObject({
      action: 'exact',
      matches: [hidden, other],
    })
  }
  const here = marker(sun, sun, new Set())
  expect(searchStars([here], 'sol', () => false).action).toBe('reveal')
  expect(searchStars([here], 'sun', all, here)).toMatchObject({ action: 'unlisted', matches: [] })
})

it('prefers a complete generated address to a longer slot and preserves partial browsing', () => {
  const first = mark('gen/1/-12,0,7/10', 'TGU -12,0,7 10')
  const other = mark('gen/1/-12,0,7/1', 'TGU -12,0,7 1')
  const points = [first, other]
  for (const term of ['Gen/1/-12,0,7/1', 'tgu -12,0,7 1'])
    expect(searchStars(points, term, all)).toMatchObject({
      action: 'exact',
      matches: [other, first],
    })
  expect(searchStars(points, 'gen/1/', all)).toMatchObject({ action: 'first', matches: points })
  expect(searchStars([first], other.star.id, all)).toMatchObject({
    action: 'prefix',
    matches: [first],
  })
})

it('offers only visible longer IDs as prefixes and keeps genuinely missing IDs unlisted', () => {
  const longer = mark('hyg/42821', 'Gl 321')
  const hidden = mark('hyg/429', 'Gl 23', false)
  const points = [longer, hidden]
  for (const term of ['hyg/4', ' HYG/42 ']) {
    expect(searchStars(points, term, all)).toMatchObject({ action: 'prefix', matches: points })
    expect(searchStars(points, term, visitable)).toMatchObject({
      action: 'prefix',
      matches: [longer],
    })
  }
  expect(searchStars(points, 'hyg/999999', all)).toMatchObject({ action: 'unlisted', matches: [] })
  expect(searchStars(points, 'hyg/42', visitable, longer)).toMatchObject({
    action: 'unlisted',
    matches: [],
  })
  const byName = mark('hyg/17', 'HYG/42 field')
  expect(searchStars([byName], 'hyg/42', all)).toMatchObject({
    action: 'unlisted',
    matches: [byName],
  })
})

it('matches the bundled catalogue aliases on projected stars and keeps both components', async () => {
  const bytes = readFileSync('public/catalogue/hyg-4.4.bin')
  const catalogue = await decodeCatalogue(Uint8Array.from(bytes).buffer, sun)
  const stars = catalogue.all.map(({ id, name }) => mark(id, name, false))
  for (const term of ['Alpha Centauri', 'Alpha Centauri A', 'Alpha Centauri B', 'Sirius B']) {
    const ids = catalogue.byName(term).map((s) => s.id)
    const result = searchStars(stars, term, all)
    expect(result.matches.map((m) => m.star.id)).toEqual(ids)
    expect(result.action).toBe(ids.length > 1 ? 'ambiguous' : 'exact')
    expect(searchStars(stars, term, visitable).action).toBe('reveal')
  }
  const pair = searchStars(stars, '  ALPHA   cenTAURI ', all)
  expect(pair.matches.map((m) => matchedAlias(m.star.id, pair.term)?.label)).toEqual([
    'Alpha Centauri B',
    'Alpha Centauri A',
  ])
  expect(searchStars(stars, 'Sirius', all).matches.map((m) => m.star.name)).toEqual([
    'Sirius',
    'Gl 244B',
  ])
  expect(searchStars(stars, 'CITALA\u0301', all).matches[0]?.star.name).toBe('Citalá')
})
