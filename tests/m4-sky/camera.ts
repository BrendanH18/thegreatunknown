import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { createJobs, createRandom } from '../../src/core'
import { createEphemeris } from '../../src/physics'
import { stallLimit } from '../../src/core/stall'
import { openEarthCamera } from '../../src/render/earthCamera'
import { createVoyage } from '../../src/universe'
import { holdCatalogue, localSky } from '../../tools/universe/return-catalogue/hold'

const owner = new AbortController()
const life = new AbortController()
const key = {}
const hold = holdCatalogue()
const limit = stallLimit(20000)
await hold.prepare(key, life.signal, owner.signal, limit)
limit.clear()
hold.seal(key, life.signal, owner.signal)
owner.abort()
const jobs = createJobs(
  () =>
    new Worker(new URL('../../src/workers/stars.worker.ts', import.meta.url), { type: 'module' }),
)
Object.defineProperty(jobs, localSky, { value: hold.claim(key) })
const voyage = await createVoyage('sandbox', 0, createRandom(0), jobs, life.signal)
const earth = voyage.sol.bodies.find((b) => b.id === 'earth')!
const time = 21074220
const tree = createEphemeris(voyage.sol)
tree.sample(time)
const source = tree.frame('sun')
const primary = tree.frame('earth')
const width = 640
const height = 360
const allowance = 1048576
const canvas = document.querySelector('canvas')!
let failure: Error | undefined
const stage = await openEarthCamera(canvas, {
  earth,
  sun: voyage.sol.bodies[0]!,
  voyage,
  signal: life.signal,
  loadCoast: (signal) => fetch('/approach.bin', { signal }),
  uploadBytes: allowance,
  coastTransfer: 'rows',
  failed: (error) => {
    failure = error
  },
})

// Keep the same inertial sightline and catalogue. Move the eye from
// solar elevation +30° to -30°, 2 km above the reference sphere.
const sun = new Vector3().copy(primary.position).normalize().negate()
const normal = new Vector3(0, 0, 1).cross(sun).normalize()
const camera = new PerspectiveCamera(55, width / height)
camera.up.copy(normal)
camera.lookAt(new Vector3().crossVectors(sun, normal).addScaledVector(normal, 0.3))
async function draw(day: boolean) {
  const position = normal
    .clone()
    .multiplyScalar(Math.sqrt(0.75))
    .addScaledVector(sun, day ? 0.5 : -0.5)
  position.multiplyScalar(earth.radius + 2000)
  const observer = { id: 'eye', parent: primary, position, velocity: new Vector3() }
  const sample = { observer, primary, source, camera, time, pixelHeight: height, allowance }
  const end = performance.now() + 95000
  for (;;) {
    await new Promise(requestAnimationFrame)
    const result = stage.draw({ sample, width, height })
    if (failure) throw failure
    if (result.ready) break
    if (performance.now() > end) throw Error(result.reason)
  }
  // Count isolated green-channel peaks against the four neighbours in
  // the upper sky only. Do not count coastline or terrain as points.
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height / 3)
  let peaks = 0
  let sum = 0
  const row = 4 * width
  for (let i = row + 1; i < data.length - row; i += 4) {
    const local = Math.max(data[i - row]!, data[i + row]!, data[i - 4]!, data[i + 4]!)
    if (data[i]! > local + 25) peaks++
    sum += data[i]!
  }
  const { field, backend } = stage.stats()
  return { field, backend, peaks, mean: sum / (width * (height / 3 - 2)) }
}
async function dispose() {
  await stage.dispose()
  life.abort()
  jobs.dispose()
  voyage.dispose()
}
Object.assign(window, { draw, dispose })
