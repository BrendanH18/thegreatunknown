import type { JobPool } from '../core/contracts'
import { createDeck } from '../ui/observatory'
import type { Key, OpenInstrument, Preferences } from './contracts'
import { createOwner } from './owner'

async function load(key: Key): Promise<OpenInstrument> {
  switch (key) {
    case 'hole':
      return (await import('./hole')).open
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

export function mount(host: HTMLElement, settings: Preferences, jobs: JobPool, close: () => void) {
  function start(key: Key) {
    return createOwner(host, settings, jobs, close, createDeck, load, key, restart)
  }
  // A lost canvas cannot be reused. Retry with a fresh native dialog,
  // keeping the same pause and the player's chosen target.
  function restart(key: Key) {
    owner.dispose()
    owner = start(key)
  }
  let owner = start('hole')
  return { stats: () => owner.stats(), dispose: () => owner.dispose() }
}
