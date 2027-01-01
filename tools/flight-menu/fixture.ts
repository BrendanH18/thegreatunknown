/// <reference types="vite/client" />
import { createInput, defaultSettings } from '../../src/core'
import type { Action, FlightMenu, MenuSample } from '../../src/core/contracts'
import type { Service } from '../../src/game/sandbox'
import { createFlightMenu } from '../../src/ui'

const host = document.querySelector('main')!
const canvas = document.querySelector('canvas')!
const params = new URLSearchParams(location.search)
const ended = params.has('ended')
const preview = params.has('preview') && !ended
host.classList.toggle('safe', params.has('safe'))
const actions: Action[] = []
const services: Service[] = []
let fail = false
let risk = ''
function dispatch(action: Action) {
  if (fail) throw Error('Rejected')
  actions.push(action)
}
const input = createInput(canvas, dispatch, defaultSettings())
let sample: MenuSample = {
  mode: preview ? 'sandbox' : 'sol',
  seed: preview ? 42 : 4294967295,
  busy: false,
  notice: '',
  canSave: !ended,
  canTravel: !ended,
  slots: [
    { mode: 'unknown', revision: 0, seed: null, time: null },
    { mode: 'sol', revision: 5, seed: 3124099261, time: 21074220.5 },
    { mode: 'sandbox', revision: 3, seed: 0, time: 0 },
  ],
}
let menu: FlightMenu
function open() {
  menu = createFlightMenu(
    host,
    dispatch,
    preview ? (command) => services.push(command) : undefined,
    undefined,
    preview
      ? {
          getLink: () => location.origin + '/play?seed=42&body=moon',
          description: 'Share an orbit around this body in Sandbox',
        }
      : undefined,
    ended,
    () => risk,
  )
  menu.update(sample)
}
canvas.focus()
if (!params.has('wait')) open()
const fixture = {
  actions,
  services,
  open,
  input: () => input.stats(),
  fail: (value: boolean) => {
    fail = value
  },
  setRisk(value: string) {
    risk = value
  },
  update(patch: Partial<MenuSample>) {
    sample = { ...sample, ...patch }
    menu.update(sample)
  },
  dispose: () => menu.dispose(),
}
Object.assign(window, { flightMenu: fixture })
export type MenuFixture = typeof fixture
window.addEventListener('pagehide', () => {
  menu?.dispose()
  input.dispose()
})
