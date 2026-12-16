import { decodeMap } from './pixels'

const scope = self as DedicatedWorkerGlobalScope
scope.onmessageerror = () => {
  scope.postMessage({ error: 'Unreadable layer request' })
}
scope.onmessage = async ({ data }) => {
  try {
    const image = await decodeMap(data)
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
