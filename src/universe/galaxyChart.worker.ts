import { rasterChart } from './galaxyChartField'

self.onmessage = ({ data }: MessageEvent<number>) => {
  const pixels = rasterChart(data)
  self.postMessage(pixels, { transfer: [pixels.buffer] })
}
