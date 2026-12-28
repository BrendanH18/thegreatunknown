import { expect, it } from 'vitest'
import { accountLinks } from './clerk'

it('returns a pilot to the chosen slot without publishing a private seed', () => {
  for (const mode of ['sol', 'sandbox']) {
    const entry = 'mode=' + mode + '&galaxy=42'
    expect(accountLinks(entry, 'history')).toEqual(accountLinks('mode=' + mode))
    expect(accountLinks(entry)).toEqual(accountLinks(undefined))
    for (const suffix of ['&mode=unknown', '&owner=pilot', 'x', '0000000000'])
      expect(accountLinks(entry + suffix, 'history')).toEqual(accountLinks(undefined))
  }
  const distant = 'mode=unknown&galaxy=42'
  expect(accountLinks(distant, 'history')).toEqual(accountLinks(distant))
})

it('keeps only a canonical pending start on the account and flight paths', () => {
  for (const start of [
    'mode=sol',
    'mode=sandbox',
    'mode=unknown',
    'mode=unknown&galaxy=0',
    'mode=unknown&galaxy=4294967295',
  ])
    expect(accountLinks(start)).toEqual({
      signInUrl: '/account?' + start,
      signUpUrl: '/account?signup&' + start,
      playUrl: '/play?' + start,
    })

  for (const other of [
    undefined,
    '',
    { mode: 'sol' },
    'https://example.org/play?mode=sol',
    'mode=sol&mode=sandbox',
    'mode=sandbox&galaxy=42',
    'mode=unknown&galaxy=4294967296',
    'mode=unknown&galaxy=42&token=private',
    'mode=sol#fresh-orbit',
    'seed=42&body=moon',
    'observatory=sun',
    'selftest&mode=unknown',
  ])
    expect(accountLinks(other)).toEqual({
      signInUrl: '/account',
      signUpUrl: '/account?signup',
      playUrl: '/play',
    })
})
