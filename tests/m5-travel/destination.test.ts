import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { arrivalTime } from '../../src/flight/arrival'
import { checkOrbit, insertion } from '../../src/flight/journeyOrbit'
import { surveyDetails } from '../../src/flight/journeyPanels'
import { createProgression, quoteJump } from '../../src/game'
import { reading } from '../fixtures/telemetry'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

it('parks at Sol, Ran and a generated primary at the accepted epoch', async () => {
  const bytes = Uint8Array.from(readFileSync('public/catalogue/hyg-4.4.bin')).buffer
  vi.stubGlobal('fetch', async () => new Response(bytes))
  const signal = new AbortController().signal
  const voyage = await openVoyage('sandbox', 0, signal)
  const game = createProgression('sandbox', 0)
  const id = 'gen/1/11,0,1/1'
  const epoch = arrivalTime + 901
  try {
    for (const key of ['sun', 'hyg/16496', id]) {
      const destination = (await voyage.resolve(key, signal))!
      const system = voyage.system(destination.star)
      const parked = insertion(system, destination, epoch)
      checkOrbit(system, parked, epoch)
      expect((await surveyDetails(voyage, key, signal))?.star?.id).toBe(key)
      if (key === 'sun') expect(parked.frameId).toBe('earth')
      if (key === id) expect(parked.frameId).toBe(id + '/disk/p0')
    }
    const primary = (await voyage.resolve(id, signal))!
    const disk = voyage.system(primary.star)
    const child = id + '/binary/b'
    expect(await voyage.resolve(child, signal)).toBeUndefined()
    expect(await voyage.authority.star(child, signal)).toBeNull()
    expect(() => insertion(disk, { ...primary, startId: child }, epoch)).toThrow()
    const companion = disk.companions[0]!
    expect(companion.id).toBe(child)
    const lookup = vi.fn(voyage.authority.star)
    const observed = { ...voyage, authority: { ...voyage.authority, star: lookup } }
    expect(await surveyDetails(observed, child, signal)).toMatchObject({
      star: companion,
      body: { id: child, parentId: id, kind: 'star' },
    })
    expect(lookup).not.toHaveBeenCalled()
    const ship = insertion(voyage.sol, (await voyage.resolve('sun'))!, epoch)
    const source = reading(voyage.sol, ship, epoch)
    expect(quoteJump(companion, game.journal, source).blocked).toBe('Choose the primary star')
    expect(quoteJump(primary.star, game.journal, source)).toMatchObject({
      blocked: null,
      fuelKg: 500 / 3,
      afterJumpSeconds: 20,
    })
  } finally {
    game.dispose()
    voyage.dispose()
  }
})
