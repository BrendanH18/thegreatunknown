import { decodeMap } from './pixels'

const scope = self as DedicatedWorkerGlobalScope
scope.onmessageerror = () => {
  scope.postMessage({ error: 'Unreadable layer request' })
}
scope.onmessage = async ({ data }) => {
  try {
    if (typeof data !== 'string' && !(data?.bytes instanceof Uint8Array))
      throw new TypeError('Invalid encoded map')
    const image =
      typeof data === 'string' ? await decodeMap(data) : await decodeMap(data.layer, data.bytes)
    scope.postMessage(
      image,
      image.levels.map((level) => level.buffer),
    )
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message || error.name : String(error),
    })
  }
}
