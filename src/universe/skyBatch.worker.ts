import { generate, type Request } from './skyBatchWire'
import { starsJob } from './stars.worker'

const scope = self as DedicatedWorkerGlobalScope
scope.onmessageerror = () => {
  throw new Error('Unreadable sky batch')
}
scope.onmessage = ({ data }: MessageEvent<Request>) => {
  const result = generate(data, starsJob)
  scope.postMessage(
    result,
    result.groups.map((group) => group.rows.buffer),
  )
}
