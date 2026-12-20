import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { firstOrbit } from './firstOrbit'

function memory() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memory())
  vi.stubGlobal('sessionStorage', memory())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test('guest dismissal, completion and skipping belong to their own pilot', () => {
  localStorage.setItem('tgu.firstOrbit.dismissed.v1', '1')
  expect(firstOrbit().opening()).toBe('replay')
  const a = firstOrbit('one/user_A')
  const b = firstOrbit('one/user_B')
  expect(a.opening()).toBe('offer')
  a.choose(false)
  expect(firstOrbit('one/user_A').opening()).toBe('replay')
  expect(firstOrbit('two/user_A').opening()).toBe('offer')
  expect(b.opening()).toBe('offer')
  b.remember()
  expect(firstOrbit('one/user_B').opening()).toBe('replay')
})

test('a requested lesson starts once, never for another pilot or a guest', () => {
  const a = firstOrbit('one/user_A')
  a.remember()
  a.choose(true)
  expect(firstOrbit('one/user_A').opening()).toBe('active')
  expect(a.opening()).toBe('replay')
  a.choose(true)
  expect(firstOrbit('one/user_B').opening()).toBe('offer')
  expect(a.opening()).toBe('replay')
  a.choose(true)
  expect(firstOrbit().opening()).toBe('offer')
  expect(a.opening()).toBe('replay')
})

test('starting a guest lesson leaves the invitation available until skip or completion', () => {
  const guest = firstOrbit()
  guest.choose(true)
  expect(guest.opening()).toBe('active')
  expect(firstOrbit().opening()).toBe('offer')
  guest.remember()
  expect(firstOrbit().opening()).toBe('replay')
})

test('choosing independent guest flight dismisses future invitations', () => {
  const guest = firstOrbit()
  guest.choose(false)
  expect(guest.opening()).toBe('replay')
  expect(firstOrbit().opening()).toBe('replay')
})

test('denied storage leaves the normal invitation available', () => {
  const pilot = firstOrbit('one/user_A')
  vi.stubGlobal('localStorage', undefined)
  vi.stubGlobal('sessionStorage', undefined)
  pilot.choose(true)
  pilot.remember()
  expect(pilot.opening()).toBe('offer')
})

test('a guest can choose either path without browser storage or a second navigation', () => {
  vi.stubGlobal('localStorage', undefined)
  vi.stubGlobal('sessionStorage', undefined)
  const guest = firstOrbit()
  guest.choose(true)
  expect(guest.opening()).toBe('active')
  expect(guest.opening()).toBe('offer')
  guest.choose(false)
  expect(guest.opening()).toBe('replay')
  expect(guest.opening()).toBe('offer')
})
