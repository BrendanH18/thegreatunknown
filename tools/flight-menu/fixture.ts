/// <reference types="vite/client" />
import { createInput, defaultSettings } from '../../src/core'
import type { Action, FlightMenu, MenuSample } from '../../src/core/contracts'
import { createFlightMenu } from '../../src/ui'

const host = document.querySelector('main')!
const canvas = document.querySelector('canvas')!
const params = new URLSearchParams(location.search)
host.classList.toggle('safe', params.has('safe'))
const actions: Action[] = []
let fail = false
function dispatch(action: Action) {
  if (fail) throw Error('Rejected')
  actions.push(action)
}
const input = createInput(canvas, dispatch, defaultSettings())
let sample: MenuSample = {
  mode: 'sol',
  seed: 4294967295,
  busy: false,
  notice: '',
  canSave: true,
  canTravel: true,
  slots: [
    { mode: 'unknown', revision: 0, seed: null, time: null },
    { mode: 'sol', revision: 5, seed: 3124099261, time: 21074220.5 },
    { mode: 'sandbox', revision: 3, seed: 0, time: 0 },
  ],
}
let menu: FlightMenu
function open() {
  menu = createFlightMenu(host, dispatch)
  menu.update(sample)
}
canvas.focus()
if (!params.has('wait')) open()
const fixture = {
  actions,
  open,
  input: () => input.stats(),
  fail: (value: boolean) => {
    fail = value
  },
  update(patch: Partial<MenuSample>) {
    sample = { ...sample, ...patch }
    menu.update(sample)
  },
  dispose: () => menu.dispose(),
  measure() {
    const start = performance.now()
    for (let i = 0; i < 3600; i++) menu.update(sample)
    const unchanged = performance.now()
    for (let i = 0; i < 120; i++) menu.update({ ...sample })
    return {
      idle3600Ms: unchanged - start,
      updates120Ms: performance.now() - unchanged,
      ...menu.stats(),
    }
  },
}
Object.assign(window, { flightMenu: fixture })
export type MenuFixture = typeof fixture
window.addEventListener('pagehide', () => {
  menu?.dispose()
  input.dispose()
})
