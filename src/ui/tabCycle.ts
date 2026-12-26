// Cycle through the visible controls, including any that a browser leaves
// out of its system tab order.
export function tabCycle(event: KeyboardEvent, layer: HTMLElement, selector: string) {
  const controls = Array.from(layer.querySelectorAll<HTMLElement>(selector)).filter(
    (item) => item.getClientRects().length,
  )
  const i = controls.indexOf(document.activeElement as HTMLElement)
  event.preventDefault()
  controls.at(event.shiftKey ? (i <= 0 ? -1 : i - 1) : (i + 1) % controls.length)?.focus()
}
