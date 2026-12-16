import { raster, type SkyRequest } from './galacticLightField'

self.onmessage = ({ data }: MessageEvent<SkyRequest>) => {
  const pixels = raster(data)
  self.postMessage(pixels, { transfer: [pixels.buffer] })
}
