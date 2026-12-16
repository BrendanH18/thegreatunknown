import { run, type Request } from './route'
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  self.onmessage = null
  try {
    self.postMessage(await run(data))
  } catch (error) {
    self.postMessage({ failure: String(error) })
  }
}
