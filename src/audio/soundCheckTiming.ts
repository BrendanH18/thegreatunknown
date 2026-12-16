// Store only browser observations. Missing readings (including no signal)
// stay null. None of these clocks observes the speaker.
export function reading(mode: 'Silent' | 'Preview' | 'Wake', inputMs: number, volume: number) {
  return {
    mode,
    inputMs,
    volume,
    outcome: 'Measuring',
    elapsedMs: 0,
    returnToTapMs: null as number | null,
    constructMs: null as number | null,
    resumeCallMs: null as number | null,
    runningMs: null as number | null,
    graphMs: null as number | null,
    clockMs: null as number | null,
    signalMs: null as number | null,
    outputEstimateMs: null as number | null,
    firstCallbackMs: null as number | null,
    maxCallbackGapMs: null as number | null,
    callbacks: 0,
  }
}
export type Reading = ReturnType<typeof reading>

export function observeFrame(row: Reading, now: number, advanced: boolean, signal: boolean) {
  const elapsed = now - row.inputMs
  // Charge the gesture-to-first-callback wait even on a stalled constructor.
  row.maxCallbackGapMs = Math.max(row.maxCallbackGapMs ?? 0, elapsed - row.elapsedMs)
  row.firstCallbackMs ??= elapsed
  row.elapsedMs = elapsed
  row.callbacks++
  if (advanced) row.clockMs ??= elapsed
  if (signal) row.signalMs ??= elapsed
}

export function level(volume: number) {
  return Number.isFinite(volume) ? Math.max(0, Math.min(volume, 0.18)) : 0
}
