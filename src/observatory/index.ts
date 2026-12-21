import type { JobPool } from '../core/contracts'
import { createDeck } from '../ui/observatory'
import type { Key, Preferences } from './contracts'
import { createOwner, type InstrumentLoader } from './owner'
import type { StationSky } from './stationSky'

async function load(key: Key, sky: StationSky): ReturnType<InstrumentLoader> {
  switch (key) {
    case 'hole': {
      const { prepare } = await import('./hole')
      return { prepare: (context) => prepare(context, sky) }
    }
    case 'nebula':
      return (await import('./nebula')).open
    case 'pulsar':
      return (await import('./pulsar')).open
    case 'jupiter':
    case 'sun':
      return (await import('./sol')).open
    case 'ocean':
    case 'ring':
    case 'rogue':
      return (await import('./worlds')).open
  }
}

export function mount(
  host: HTMLElement,
  settings: Preferences,
  jobs: JobPool,
  close: () => void,
  sky: StationSky = {},
  initial: Key = 'hole',
) {
  function start(key: Key) {
    return createOwner(
      host,
      settings,
      jobs,
      close,
      createDeck,
      (next) => load(next, sky),
      key,
      restart,
    )
  }
  // A lost canvas cannot be reused. Retry with a fresh native dialog,
  // keeping the same pause and the player's chosen target.
  function restart(key: Key) {
    owner.dispose()
    owner = start(key)
  }
  let owner = start(initial)
  return { stats: () => owner.stats(), dispose: () => owner.dispose() }
}
