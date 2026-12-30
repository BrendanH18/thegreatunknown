/* global document,AbortController */
import { instruments, shell } from '../../tools/flight/earth-display/instruments.mjs'
import { mountCockpit } from '../../tools/flight/return-cockpit/index.mjs'
import { bind } from '../../tools/flight/return-instruments/press.mjs'
import sheet from '../../tools/flight/earth-display/deck.css?inline'

const style = document.createElement('style')
style.textContent = sheet
document.head.append(style)
document.body.innerHTML = shell
const root = document.querySelector('main')
root.querySelector('.ri-cancel').remove()
const cockpit = mountCockpit(root.querySelector('.ri-gauges'))
const deck = instruments(root)
export const sent = []
bind(
  root,
  root.querySelector('.ri-view'),
  (b) => sent.push(b.dataset.command),
  new AbortController().signal,
)

export function offer(state, actions, reason, notice) {
  root.dataset.stage = state
  const deciding = state === 'deferred' || state === 'paused'
  const motion =
    state === 'offer' || deciding
      ? {
          altitude: 1030,
          clearance: state === 'paused' ? 839.2 : 854.2,
          relativeSpeed: 1.5,
          up: -1.5,
        }
      : { altitude: 6600, clearance: 6416, relativeSpeed: 245.1, up: -245.1 }
  deck.show({ picture: { phase: state, reason, notice, ...motion } }, {}, deciding)
  deck.buttons(actions, !deciding, deciding)
  cockpit.show(
    {
      picture: {
        ...motion,
        drift: 0.04,
        fuel: 9000,
        throttle: 0,
        ablator: 1.8,
        ship: { heat: 0.66 },
        shield: { temperatureK: 1142, shieldWarning: 'low' },
        air: { pressurePa: 46600, dynamicPa: 15800 },
      },
    },
    1,
  )
}

export function finish() {
  deck.finish(Error('Internal diagnostic'), undefined)
}
