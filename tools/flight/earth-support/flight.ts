import { earthGate, type ReturnSample } from '../return-guidance'
import { check } from './rig'
export type Profile = 'nominal' | 'delayed' | 'edge'

// Hold the source itself, never an imported state or a completed
// callback replay. Dispose only after the local owner releases it.
export async function approach(bits: Uint8Array, id: Profile, high = false) {
  const start = await earthGate(bits)
  const source = start()
  let accepted: ReturnSample | undefined
  try {
    check(source.send('begin'), 'Start')
    for (let i = 0; i < 10000 && !accepted && !source.done; i++) {
      source.step(64, 8, (x) => {
        if (
          x.window?.action === 'brake' &&
          x.altitude <= (id === 'delayed' ? 110000 : id === 'edge' ? 108020 : 120001)
        )
          check(source.send('brake'), 'Brake')
        if (
          x.window?.action === 'approach' &&
          x.altitude <= (id === 'delayed' ? 6600 : id === 'edge' ? 6510 : 35000)
        )
          check(source.send('approach'), 'Approach')
        if (x.phase === (high ? 'checkpoint' : 'gate')) accepted = x
      })
      const phase = source.read().phase
      if (phase === 'offer') check(source.send('descend'), 'Descend')
      if (phase === 'checkpoint' && !high) check(source.send('lower'), 'Lower')
    }
    check(accepted && source.step() === 0, 'Missing frozen stop')
    return { source, accepted: accepted as ReturnSample }
  } catch (e) {
    source.dispose()
    throw e
  }
}
