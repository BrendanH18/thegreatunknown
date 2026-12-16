import { preparePatch } from '../planet/ground/contact'
import { snapshot, type Command, type Reply } from '../core/contactWorkerProtocol'

const scope = self as DedicatedWorkerGlobalScope
const turns = new MessageChannel()
function send(reply: Reply, transfer: Transferable[] = []) {
  scope.postMessage(reply, transfer)
}

function start({ id, site }: Extract<Command, { type: 'build' }>) {
  const begin = performance.now()
  const key = snapshot(site)
  const job = preparePatch(key.kind, key.radius, key.seed, key.axis)
  return { id, site: key, begin, job }
}
let active: ReturnType<typeof start> | undefined

// A single scheduled turn, even upon cancellation. Acknowledge only once
// the builder and its partial arrays are out of the worker's live state.
turns.port1.onmessage = () => {
  if (!active) return
  const { id, site, begin, job } = active
  try {
    const until = performance.now() + 4
    do {
      const patch = job.advance(128)
      if (patch) {
        active = undefined
        const arrays = [patch.vertices.buffer, patch.indices.buffer, patch.excluded.buffer]
        send({ type: 'mesh', id, site, patch, elapsed: performance.now() - begin }, arrays)
        send({ type: 'released', id, remainingBytes: arrays.reduce((n, a) => n + a.byteLength, 0) })
        return
      }
    } while (performance.now() < until)
    turns.port2.postMessage(null)
  } catch {
    active = undefined
    send({ id, type: job.stats().cancelled ? 'cancelled' : 'failed' })
  }
}

scope.onmessage = ({ data }: MessageEvent<Command>) => {
  if (data.type === 'cancel') {
    if (active?.id === data.id) active.job.cancel()
    return
  }
  if (active) throw Error('Concurrent contact builder')
  try {
    active = start(data)
    send({ type: 'started', id: data.id })
    turns.port2.postMessage(null)
  } catch {
    active = undefined
    send({ type: 'failed', id: data.id })
  }
}
