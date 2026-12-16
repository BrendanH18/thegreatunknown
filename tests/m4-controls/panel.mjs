/* global document,AbortController */
import { instruments, shell } from '../../tools/flight/earth-display/instruments.mjs'
import { bind } from '../../tools/flight/return-instruments/press.mjs'
import sheet from '../../tools/flight/earth-display/deck.css?inline'

const style = document.createElement('style')
style.textContent = sheet
document.head.append(style)
document.body.innerHTML = shell
const root = document.querySelector('main')
root.querySelector('.ri-cancel').remove()
// Reserve the agreed phone gauge height. The mission itself runs in W10's
// integrated flight, not in this component check.
root.querySelector('.ri-gauges').style.height = '72px'
const deck = instruments(root)
export const sent = []
bind(
  root,
  root.querySelector('.ri-view'),
  (b) => sent.push(b.dataset.command),
  new AbortController().signal,
)

export function offer(state, actions, reason) {
  root.dataset.stage = state
  deck.show({ picture: { phase: state, reason } }, {})
  deck.buttons(actions, true)
}

export function finish() {
  deck.finish(Error('Internal diagnostic'), undefined)
}
