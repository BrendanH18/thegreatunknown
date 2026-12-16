import type { OpenEarthSequence } from '../earth-link'

type Setting = 'standard' | 'default' | '2000'
type Library = { contactSetting: Setting; openEarthSequence: OpenEarthSequence }

// Construct once for this pilot. takeContact consumes the live gate before
// this request. A module fetch can finish after pagehide, but must never
// create a local world then. Rejections also spend this attempt.
export function opener(
  binding: Readonly<{ setting: Setting; url: string }>,
  load: (url: string) => Promise<Library> = (url) => import(/* @vite-ignore */ url),
): OpenEarthSequence {
  const { setting, url } = binding
  if (
    !['standard', 'default', '2000'].includes(setting) ||
    !/^\/contact\/[0-9a-f]{64}\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.m?js$/.test(url)
  )
    throw Error('Invalid contact binding')
  let spent = false
  return async (bits, owner, gate, signal) => {
    signal.throwIfAborted()
    if (spent || gate.phase !== 'gate' || gate.paused) throw Error('Contact unavailable')
    spent = true
    const module = await load(url)
    signal.throwIfAborted()
    if (
      module.contactSetting !== setting ||
      typeof module.openEarthSequence !== 'function' ||
      Object.keys(module).sort().join(',') !== 'contactSetting,openEarthSequence'
    )
      throw Error('Contact library mismatch')
    return module.openEarthSequence(bits, owner, gate, signal)
  }
}
