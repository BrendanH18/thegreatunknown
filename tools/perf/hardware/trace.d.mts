type Adapter = { vendor: string; architecture?: string; isFallbackAdapter?: boolean }
type Series = {
  times: { stage: string; ms: number; submits: number }[]
  pipelines: { stage: string }[]
}
export function hardware(adapters: Adapter[]): boolean
export function summarize(trace: Series): Record<string, Record<string, number>>
