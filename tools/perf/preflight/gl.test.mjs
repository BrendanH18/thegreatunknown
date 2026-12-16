import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { adapterInfo, options, select } from '../hardware/browser.mjs'
import { hardware, observe, summarize } from '../hardware/trace.mjs'
import { activity, flightGL, identity, processEvidence, timedInput } from '../hardware/proof.mjs'

const vendor = 'Google Inc. (NVIDIA Corporation)'
const renderer =
  'ANGLE (NVIDIA Corporation, Vulkan 1.3.0 (NVIDIA GeForce RTX 4090 (0x00002684)), NVIDIA)'
const stack = identity(vendor, renderer)
const graphics = { devices: [{ vendorId: 0, deviceId: 0 }], webgl: 'enabled', gl: 'nvidia', stack }
const device = { id: 12, cpuTime: 0, card: 0, control: true }
const running = processEvidence(device, { ...device, cpuTime: 2 })
const frame = { sameCanvas: true, live: true, mixed: false, backend: 'webgl2', unmasked: stack }
test('G007 blank WebGPU is retained alongside an independent GL preflight', async () => {
  const records = []
  const fake = {
    async launch({ args }) {
      const gpu = {
        devices: graphics.devices,
        featureStatus: { webgpu: 'enabled_readback', webgl: 'enabled' },
        auxAttributes: { glRenderer: renderer, glVendor: vendor },
      }
      const gl = args.includes('--disable-webgpu')
      const page = {
        goto: async () => {},
        screenshot: async () => '',
        evaluate: async (fn) =>
          fn.name === 'draw'
            ? gl
              ? {}
              : args.includes('--disable-vulkan-surface')
                ? { info: { vendor: 'nvidia', isFallbackAdapter: false } }
                : { failure: 'no-adapter' }
            : gl,
      }
      return {
        newContext: async () => ({ route: async () => {}, newPage: async () => page }),
        newBrowserCDPSession: async () => ({ send: async () => ({ gpu }) }),
        close: async () => {},
      }
    },
  }
  assert.equal(await select(fake, 'hardware', {}, records), 'angle-gl')
  assert.deepEqual(
    records.map((r) => r.choice),
    ['angle', 'surfaceless', 'angle-gl'],
  )
  assert(!JSON.stringify(records).includes('4090'))
  assert.deepEqual(
    records.map((r) => r.failure),
    ['no-adapter', 'blank-scene', null],
  )
  const { args } = options('angle-gl', {})
  assert(args.includes('--disable-webgpu') && !args.some((x) => x.includes('swiftshader')))
})

test('synthetic GL requires unmasked canvas, clean graphics stack and stable bound process', () => {
  const accept = (facts, info = graphics, process = running, adapters = []) =>
    flightGL(frame, facts, graphics, info, process, adapters)
  assert(accept(frame))
  for (const bad of [
    { sameCanvas: false },
    { live: false },
    { mixed: true },
    { backend: 'webgpu' },
    { unmasked: identity('', renderer) },
    { unmasked: identity(vendor, 'ANGLE (NVIDIA, Vulkan NVIDIA SwiftShader)') },
    { unmasked: identity(vendor, renderer + ' llvmpipe') },
    { unmasked: identity('Google Inc. (Intel)', renderer) },
    { unmasked: identity(vendor, 'NVIDIA flag --enable-gpu') },
  ])
    assert(!accept({ ...frame, ...bad }))
  for (const bad of [
    { devices: [] },
    { devices: [...graphics.devices, { vendorId: 0x10de, deviceId: 5 }] },
    { devices: [{ vendorId: 0x8086, deviceId: 3 }] },
    { devices: [{ vendorId: 0x10de, deviceId: 3 }] },
    { webgl: 'disabled_off', args: ['--enable-gpu'] },
    { webgl2: 'unverified' },
    { stack: identity(vendor, 'SwiftShader') },
  ])
    assert(!accept(frame, { ...graphics, ...bad }))
  for (const change of [
    { id: 15 },
    { card: null },
    { card: 1 },
    { control: false },
    { cpuTime: 0 },
  ])
    assert(!accept(frame, graphics, processEvidence(device, { ...device, cpuTime: 1, ...change })))
  assert(!accept(frame, graphics, running, [{ vendor: 'nvidia' }]))
})

test('synthetic accelerated sibling never stands in for a software game canvas', () => {
  class Context {
    drawElements() {}
    getExtension() {
      return { UNMASKED_VENDOR_WEBGL: 1, UNMASKED_RENDERER_WEBGL: 2 }
    }
    getParameter(id) {
      return id === 1 ? vendor : this.renderer
    }
    isContextLost() {
      return false
    }
  }
  function canvas(name) {
    const gl = new Context()
    gl.renderer = name
    gl.canvas = { dataset: { backend: 'webgl2' }, isConnected: true, getContext: () => gl }
    return gl
  }
  const flight = canvas('ANGLE (Google, Vulkan SwiftShader)')
  const sibling = canvas(renderer)
  const realm = {
    WebGL2RenderingContext: Context,
    addEventListener() {},
    requestAnimationFrame() {},
    document: {
      addEventListener() {},
      getElementById: () => flight.canvas,
      querySelectorAll: () => [flight.canvas],
    },
  }
  runInNewContext('(' + observe.toString() + ')()', realm)
  sibling.drawElements()
  assert(!realm.flightCanvas().sameCanvas)
  flight.drawElements()
  const state = realm.flightCanvas()
  assert(state.sameCanvas && state.mixed)
  assert.equal(identity(state.vendor, state.renderer).renderer, 'software')
  sibling.drawElements()
  assert(!realm.flightCanvas().sameCanvas)
})

test('synthetic power and flags alone cannot substitute for increased activity during input', () => {
  const samples = Array.from({ length: 10 }, (_, i) => ({
    at: i * 200,
    busy: i < 7 ? 4 : 35,
    used: i < 5 ? 5 : 400,
    watts: 250,
  }))
  const accepted = (s) => activity(s, 800, 1400, 1900)?.verified
  assert(accepted(samples))
  for (const change of [{ busy: 0 }, { busy: 10 }, { used: 400 }, { busy: 101 }, { at: 0 }])
    assert(!accepted(samples.map((s) => ({ ...s, ...change }))))
  assert(!accepted(samples.slice(4)))
  assert(!accepted(samples.slice(0, 8)))
  assert(!accepted(samples.map((s) => (s.at >= 1400 ? { ...s, busy: 0 } : s))))
})

test('synthetic first and warm burns need four ordered trusted acknowledgements', () => {
  const edges = ['first', 'coast', 'second', 'cut'].map((stage, i) => ({
    stage,
    down: i % 2 === 0,
    trusted: true,
    stamp: i * 20,
    at: i * 20 + 1,
    hud: i * 20 + 10,
  }))
  assert(timedInput(edges))
  for (const change of [
    { stage: 'cut' },
    { trusted: false },
    { hud: NaN },
    { at: 0 },
    { hud: 60 },
    { stamp: Infinity },
  ])
    assert(!timedInput(edges.map((e, i) => (i === 1 ? { ...e, ...change } : e))))
  assert(!timedInput(edges.slice(0, 3)))
})

test('synthetic mixed WebGPU evidence stays rejected across redaction', () => {
  const ok = { vendor: 'nvidia', isFallbackAdapter: false }
  assert(hardware([adapterInfo(ok)]))
  for (const description of ['NVIDIA + SwiftShader', 'Intel', 'Microsoft Basic Render Driver']) {
    const pair = [ok, { ...ok, description }]
    assert(!hardware(pair))
    assert(!hardware(pair.map(adapterInfo)))
  }
})

test('synthetic frame gaps require ordered clocks and work during every stage', () => {
  const stages = ['opening', 'first', 'coast', 'second', 'cut']
  const times = Array.from({ length: 25 }, (_, i) => ({
    ms: i * 17,
    submits: i,
    stage: stages[Math.floor(i / 5)],
  }))
  const trace = { times, pipelines: [] }
  assert.equal(summarize(trace).first.first, 17)
  times[8].ms = times[7].ms
  assert.throws(() => summarize(trace))
  times[8].ms = 8 * 17
  for (const frame of times.slice(15, 20)) frame.submits = 14
  assert.throws(() => summarize(trace))
})
