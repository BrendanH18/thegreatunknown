/** Display a single-word option without changing its stored value. */
export function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
