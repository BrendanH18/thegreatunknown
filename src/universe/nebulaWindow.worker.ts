import { raster, type Field } from './nebulaWindowField'

self.onmessage = ({ data }: MessageEvent<Field>) => {
  const pixels = raster(data)
  self.postMessage(pixels, { transfer: [pixels.buffer] })
}
