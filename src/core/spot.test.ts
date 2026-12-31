import { describe, expect, it } from 'vitest'
import { targets } from '../observatory/contracts'
import { parseSpot, spotLink, untaggedSpot } from './spot'

describe('shared location links', () => {
  it.each([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'utm_id',
    'utm_source_platform',
    'utm_creative_format',
    'utm_marketing_tactic',
    'fbclid',
    'gclid',
    'msclkid',
    'igshid',
    'igsh',
    'igsi',
    'ref',
    'twclid',
    'ttclid',
    'li_fat_id',
    'rdt_cid',
    'gbraid',
    'wbraid',
    '_gl',
    'mc_cid',
    'mc_eid',
    '_hsenc',
    '_hsmi',
    '_bhlid',
    'mibextid',
  ])('opens a clean orbit only for a unique, exact %s tag', (tag) => {
    const orbit = '?seed=42&body=saturn'
    const tagged = orbit + '&' + tag + '=private%26mode%3Dsol'
    expect(parseSpot('/play', tagged)).toBeUndefined()
    expect(untaggedSpot('/play', tagged)).toEqual({
      url: '/play' + orbit,
      spot: { seed: 42, body: 'saturn' },
    })
    expect(untaggedSpot('/play', tagged + '&' + tag + '=again')).toBeUndefined()
    expect(untaggedSpot('/play', tagged + '&' + tag + '_extra=x')).toBeUndefined()
  })

  it.each([
    ['?seed=42&body=saturn&gclid=example', '?seed=42&body=saturn'],
    ['?seed=1&body=moon&fbclid=example&lat=15&lon=112', '?seed=1&body=moon&lat=15&lon=112'],
    ['?fbclid=a&observatory=sun&utm_source=chat&gclid=b%26c', '?observatory=sun'],
  ])('opens only the clean destination for %s', (tagged, clean) => {
    expect(parseSpot('/play', tagged)).toBeUndefined()
    expect(untaggedSpot('/play', tagged)).toEqual({
      url: '/play' + clean,
      spot: parseSpot('/play', clean),
    })
  })

  it('offers an explicit retry for unknown extras, alone or mixed with known tags', () => {
    for (const clean of ['?observatory=hole', '?seed=1&body=moon&lat=15&lon=112']) {
      for (const extra of [
        '&other=private',
        '&pilot=guest',
        '&gclid=x&token=private',
        '&utm_source=chat&mc_unknown=a%26mode%3Dsol',
      ]) {
        expect(untaggedSpot('/play', clean + extra)).toBeUndefined()
        expect(untaggedSpot('/play', clean + extra, 'retry')?.url).toBe('/play' + clean)
      }
    }
  })

  it('never uses click IDs to recover an ambiguous or unrelated link', () => {
    for (const search of [
      '?fbclid=x',
      '?observatory=sun&_gl=a&%5Fgl=b',
      '?seed=1&body=moon&mc_cid=a&mode=unknown',
      '?seed=1&body=moon&igshid=a&mode=galaxy',
      '?seed=1&body=moon&fbclid=x&%66bclid=y',
      '?observatory=sun&gclid=x&gclid=y',
      '?seed=1&body=moon&extra=x&%65xtra=y',
      '?observatory=sun&fbclid=x&%72ef=a&ref=b',
      '?seed=1&body=moon&gclid_extra=x&%73eed=1',
      '?seed=1&body=moon&fbclid=x&observatory=sun',
      '?seed=1&body=moon&lat=0&gclid=x',
    ]) {
      expect(untaggedSpot('/play', search), search).toBeUndefined()
      expect(untaggedSpot('/play', search, 'retry'), search).toBeUndefined()
    }
  })

  it('keeps long campaign identifiers out of a clean landing approach', () => {
    const clean =
      '?seed=4294967295&body=giant-planet-moon-0123456789&lat=-89.123456789012&lon=-179.123456789012'
    const tagged = clean + '&mc_cid=campaign&mc_eid=mail&fbclid=' + 'a'.repeat(160)
    expect(tagged.length).toBeGreaterThan(256)
    expect(parseSpot('/play', tagged)).toBeUndefined()
    expect(untaggedSpot('/play', tagged)?.url).toBe('/play' + clean)
    expect(untaggedSpot('/play', tagged + '&other=x')).toBeUndefined()
    expect(untaggedSpot('/play', tagged + '&mc_eid=extra')).toBeUndefined()
    expect(untaggedSpot('/play', tagged + 'b'.repeat(300))).toBeUndefined()
  })

  it('opens a campaign post whose tags are longer than the location may be', () => {
    const clean = '?seed=1&body=moon&lat=15&lon=112'
    const campaign =
      '&utm_source=facebook&utm_medium=paid_social&utm_campaign=moon_landing_launch&utm_content=video'
    const tagged = clean + campaign + '&fbclid=' + 'x'.repeat(180)
    expect(tagged.length - clean.length).toBeGreaterThan(256)
    expect(untaggedSpot('/play', tagged)?.url).toBe('/play' + clean)
  })

  it('limits the whole query to 512 characters and the location to 256', () => {
    const clean = '?seed=1&body=moon'
    const full = clean + '&ref='.padEnd(512 - clean.length, 'x')
    expect(untaggedSpot('/play', full)?.url).toBe('/play' + clean)
    expect(untaggedSpot('/play', full + 'x')).toBeUndefined()
    expect(untaggedSpot('/play', full.replace('ref', 'new') + 'x', 'retry')).toBeUndefined()
    const site = '?seed=1&body=' + 'a'.repeat(42) + '&lat=11.111111111111&lon=111.111111111111'
    const long = site.replace(/[a-z0-9.]/g, (char) => '%' + char.charCodeAt(0).toString(16))
    expect(long.length).toBeGreaterThan(256)
    expect(untaggedSpot('/play', long + '&ref=post')).toBeUndefined()
  })

  it('keeps game options separate from both automatic opening and retry', () => {
    const clean = '?seed=1&body=moon&lat=15&lon=112'
    const tagged = clean + '&utm_source=launch&utm_medium=social'
    expect(parseSpot('/play', tagged)).toBeUndefined()
    expect(untaggedSpot('/play', tagged)?.url).toBe('/play' + clean)
    expect(untaggedSpot('/play', '?utm_campaign=test&observatory=sun')?.url).toBe(
      '/play?observatory=sun',
    )
    expect(untaggedSpot('/', tagged)).toBeUndefined()
    for (const extra of [
      '&utm_source=other',
      '&seed=1',
      '&body=venus',
      '&intro=1',
      '&mode=sol',
      '&selftest',
      '&sound=choice',
      '&graphics',
      '&galaxy=42',
      '&signup',
      '&manage',
      '&welcome=1',
      '&&',
      'a'.repeat(512),
    ]) {
      expect(untaggedSpot('/play', tagged + extra)).toBeUndefined()
      expect(untaggedSpot('/play', tagged + '&other=x' + extra, 'retry')).toBeUndefined()
    }
    for (const link of [clean, '?seed=1&utm_source=x', '?seed=1&body=moon&lat=1&utm_source=x'])
      expect(untaggedSpot('/play', link)).toBeUndefined()
  })

  it('builds a clean link from the origin and location alone', () => {
    const location = {
      seed: 4294967295,
      body: 'gen/1/-11,-10,-11/2/disk/p3/m1',
      site: { latitude: -0.00000002, longitude: 180 },
    }
    const url = new URL(
      spotLink('https://example.com/play?pilot=abc&sound=choice#secret', location),
    )
    expect(url.origin + url.pathname).toBe('https://example.com/play')
    expect(url.hash).toBe('')
    expect([...url.searchParams.keys()]).toEqual(['seed', 'body', 'lat', 'lon'])
    expect(url.searchParams.get('lat')).toBe('-0.00000002')
    expect(parseSpot(url.pathname, url.search)).toEqual(location)
    expect(spotLink(url.origin, { seed: 0, body: 'moon' })).toBe(
      'https://example.com/play?seed=0&body=moon',
    )
    expect(parseSpot('/play', '?lon=-180&body=earth&lat=90&seed=0')).toEqual({
      seed: 0,
      body: 'earth',
      site: { latitude: 90, longitude: -180 },
    })
  })

  it('recognises every published Observatory key', () => {
    expect(targets.map(({ key }) => key)).toEqual([
      'hole',
      'nebula',
      'pulsar',
      'ocean',
      'ring',
      'rogue',
      'jupiter',
      'sun',
    ])
    for (const { key } of targets)
      expect(parseSpot('/play', '?observatory=' + key)).toEqual({ observatory: key })
  })

  it('ignores other routes, mixed links, repeat keys and malformed values', () => {
    for (const path of ['/', '/account', '/play/', '/privacy.html']) {
      expect(parseSpot(path, '?seed=3&body=mars')).toBeUndefined()
      expect(parseSpot(path, '?observatory=sun')).toBeUndefined()
    }
    for (const seed of ['-1', '01', '1.5', '1e2', '+1', '0xff', '4294967296', '1%20', '', 'NaN'])
      expect(parseSpot('/play', '?seed=' + seed + '&body=moon')).toBeUndefined()
    const base = '?seed=42&body=moon'
    for (const query of [
      '',
      '?observatory=unknown',
      '?observatory=Sun',
      '?observatory=hole&observatory=hole',
      '?seed=1',
      '?body=sun',
      '?seed=1&body=',
      '?seed=1&body=%00',
      '?seed=1&body=' + 'a'.repeat(43),
      '?seed=1&body=%FF',
      '?seed=1&&body=moon',
      '?seed=1&body=moon&',
      '?seed=0&body=earth%0a',
      ...[
        'lat=1',
        'lon=3',
        'lat=0&lat=0',
        'lat=91&lon=5',
        'lat=45&lon=-180.1',
        'lat=90.000000000001&lon=1',
        'lat=0x1&lon=0',
        'lat=NaN&lon=Infinity',
        'lat=9e1&lon=4',
        'lat=0&lon=1&x=1',
        'body=mars',
        '%73eed=42',
        'selftest',
        'graphics',
        'observatory=sun',
        'unknown=0',
        'intro=1',
        'mode=unknown',
        'sound=choice',
      ].map((key) => base + '&' + key),
    ])
      expect(parseSpot('/play', query), query).toBeUndefined()
  })
})
