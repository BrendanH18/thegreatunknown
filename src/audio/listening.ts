// Private offline analysis. Keep channels independent through subtraction
// and projection so stereo motion cannot masquerade as silence.
type Stereo = readonly [Float32Array, Float32Array]

export function measure(signal: Stereo, reference?: Stereo) {
  const n = signal[0].length
  if (!n || signal[1].length !== n || reference?.some((channel) => channel.length !== n))
    throw new RangeError('Expected aligned, nonempty stereo windows')
  let peak = 0
  let energy = 0
  const residual = (c: 0 | 1) =>
    signal[c].map((sample, i) => {
      const value = sample - (reference?.[c][i] ?? 0)
      peak = Math.max(peak, Math.abs(value))
      energy += value * value
      return value
    })
  const samples = [residual(0), residual(1)] as const
  if (!Number.isFinite(energy)) throw new RangeError('Nonfinite PCM')
  return { samples, peak, rms: Math.sqrt(energy / (2 * n)) }
}

// Stereo RMS of the coherent component at hz, using a periodic Hann window.
// For a bin-centred sinusoid the window's coherent gain is one half.
export function toneRms(signal: Stereo, rate: number, start: number, hz: number) {
  const offset = Math.round(start * rate)
  const n = Math.round(0.08 * rate)
  let power = 0
  for (const channel of signal) {
    if (offset < 0 || offset + n > channel.length) throw new RangeError('Missing pulse')
    let re = 0
    let im = 0
    for (let i = 0; i < n; i++) {
      const value = channel[offset + i]! * (1 - Math.cos((2 * Math.PI * i) / n))
      const angle = (2 * Math.PI * hz * i) / rate
      re += value * Math.cos(angle)
      im += value * Math.sin(angle)
    }
    power += re * re + im * im
  }
  return Math.sqrt(power) / n
}

export function marginDb(change: number, background: number) {
  // -120 dBFS analysis floor for silent bins. This is not a hearing threshold.
  return 20 * Math.log10(Math.max(change, 1e-6) / Math.max(background, 1e-6))
}
