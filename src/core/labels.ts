/** Display a single-word option without changing its stored value. */
export function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/** Reserve zero for a cut engine or an empty tank, even on whole-unit gauges. */
export function wholeReading(value: number) {
  return value > 0 && value < 1 ? '<1' : Math.round(value)
}
