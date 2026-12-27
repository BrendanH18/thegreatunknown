// The lesson supplies centre radii in metres, including the accepted result
// at cutoff. Give the altitude detail its own linear axis, independent of the
// true-scale map. Round only the limits and printed values, never the marks.
export function altitudeScale(before: number, preview: number, measured?: number) {
  const low = Math.min(before, measured ?? before)
  const high = Math.max(preview, measured ?? preview)
  const padding = Math.max(0.1, (high - low) / 10)
  const base = 10 ** Math.floor(Math.log10(padding))
  const step = base * (padding <= base * 2 ? 2 : padding <= base * 5 ? 5 : 10)
  const start = Number((Math.floor((low - padding) / step) * step).toFixed(1))
  const end = Number((Math.ceil((high + padding) / step) * step).toFixed(1))
  const position = (height: number) => (100 * (height - start)) / (end - start)
  return { start, end, position, spacing: (100 * step) / (end - start) }
}

export function altitudePlot(before: number, preview: number, measured?: number) {
  const { start, end, position, spacing } = altitudeScale(before, preview, measured)
  const gain = (measured ?? preview) - before
  // Separate lanes keep the result visible even within a metre of the
  // prediction. The lesson's atomic status carries the same readings aloud.
  const mark = (label: string, height: number) =>
    `<span>${label}</span><i style="--at:${position(height)}%"></i><strong>${height.toFixed(1)}</strong>`
  return `
    <div class="rise"><b>+${gain.toFixed(1)} km</b> ${measured === undefined ? 'predicted' : 'measured'}</div>
    <div class="altitudeTitle">Far side (Ap) · km above Earth</div>
    <div class="altitudeScale" style="--origin:${position(before)}%;--tick:${spacing}%">
      ${mark('Before', before)}
      ${mark('Preview', preview)}
      ${measured === undefined ? '' : mark('Measured', measured)}
      <div class="limits"><span>${start}</span><span>${end}</span></div>
    </div>
    ${measured === undefined ? '' : `<div class="residual">${((measured - preview) * 1000).toFixed(2)} m vs preview</div>`}`
}
