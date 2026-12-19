// Run from the project root with Node 24. This measures CPU work on the
// flight's terrain code. Draw acknowledgements are simulated, not GPU timings.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { setImmediate } from 'node:timers/promises'
import { Group, Matrix3, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
const load = (name) => vite.ssrLoadModule('/src/' + name + '.ts')
const { solarSystem } = await load('universe/sol')
const { createRandom } = await load('core/random')
const { createLod } = await load('planet/ground/lod')
const { createGroundMaterial } = await load('planet/ground/material')
const { createTerrainView } = await load('planet/ground/view')
const { bodyRotation } = await load('core/index')
const { flightGround, flightSeeds } = await load('planet/flightGround')
const { terrainJob } = await load('planet/terrain.worker')
await vite.close()

const body = solarSystem().bodies.find((b) => b.id === 'moon')
const seed = flightSeeds(1)(body)
const axis = new Vector3(-1, -0.283, -0.178).normalize()
const radius = body.radius + flightGround(1).height(body, axis)
const sun = new Vector3(-1, 0, 0)
const pose = {
  position: axis.clone().multiplyScalar(radius + 10),
  direction: axis.clone().negate(),
  velocity: new Vector3(),
  verticalFov: 51,
  pixelHeight: 1440,
  aspect: 16 / 9,
}
const selector = (submit) => createLod({ submit }, body.kind, body.radius, seed, undefined, 144)

async function measure(name, count, operation) {
  const ms = []
  for (let i = 0; i < 6; i++) {
    const start = performance.now()
    await operation()
    if (i) ms.push((performance.now() - start) / count)
  }
  log(JSON.stringify({ name, count, ms, medianMs: ms.toSorted((a, b) => a - b)[2] }))
}

// Warm a real 10 m lunar cut, including all internal tiles. Use one local
// lane so worker generation is measured independently of transfer latency.
let lod
await measure('cold lunar cut', 1, async () => {
  lod?.dispose()
  lod = selector(async (job) => terrainJob(job))
  lod.update(pose)
  await setImmediate()
  lod.update(pose)
  assert.equal(lod.stats().pending, 0)
  assert.equal(lod.stats().failed, 0)
})
const hash = createHash('sha256')
for (const t of lod.plan) hash.update(t.data)
log(
  JSON.stringify({ tiles: lod.plan.length, leaves: lod.leaves.length, sha256: hash.digest('hex') }),
)

await measure('held pose selection', 5000, () => {
  let count = 0
  for (let i = 0; i < 5000; i++) {
    lod.update(pose)
    count += lod.leaves.length
  }
  assert.equal(count, 5000 * lod.leaves.length)
})

// Compare the exact upload-only draw ranges with the published ranges.
// Charge all bytes even when the hidden draw uses fewer indices.
const random = createRandom(1).fork('terrain').fork(body.id)
const frame = { body, rotation: new Matrix3(), show: false }
let ground
await measure('ground material', 10, () => {
  for (let i = 0; i < 10; i++) {
    ground?.dispose()
    ground = createGroundMaterial(body.kind, body.radius, random, frame)
  }
})
let staged = 0
let uploads = 0
for (let i = 0; i < 20 && !ground.stats().current; i++) {
  ground.update(lod.leaves, pose.position, sun, 1048576)
  uploads += ground.stats().upload
  for (const mesh of ground.root.children) {
    if (!mesh.visible || mesh.material !== ground.staging) continue
    staged += mesh.geometry.drawRange.count / 3
    mesh.onAfterRender()
  }
  ground.submitted()
}
assert.equal(ground.stats().current, true)
assert.equal(ground.stats().active, lod.leaves.length)
let published = 0
for (const mesh of ground.root.children) published += mesh.geometry.drawRange.count / 3
const detail = createHash('sha256').update(ground.detail.image.data).digest('hex')
log(JSON.stringify({ staged, published, uploads, detail }))
ground.dispose()
lod.dispose()

// Include the terrain pose, frustum, material updates, all visible mesh
// callbacks and submission. Keep the eye at the same site, time and FOV.
const spin = new Quaternion()
bodyRotation(body, 0, spin)
const camera = new PerspectiveCamera(51, 16 / 9, 0.02, 1e14)
camera.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), axis.clone().applyQuaternion(spin))
camera.updateMatrixWorld()
const source = { id: 'sun', parent: null, position: new Vector3(), velocity: new Vector3() }
const primary = { ...source, id: body.id, parent: source, position: new Vector3(1e11, 0, 0) }
const observer = { ...source, id: 'eye', parent: primary, position: pose.position.clone() }
observer.position.applyQuaternion(spin)
const sample = { observer, primary, source, camera, time: 0, pixelHeight: 1440, allowance: 1048576 }
const visit = createTerrainView(
  body,
  seed,
  { submit: async (job) => terrainJob(job) },
  random,
  { root: new Group(), update() {}, dispose() {} },
  { initTexture() {} },
  undefined,
  true,
)
const draw = (node) => node.onAfterRender()
function render() {
  visit.update(sample)
  visit.root.traverseVisible(draw)
  visit.submitted()
}
for (let i = 0; i < 20 && !visit.stats().current; i++) {
  render()
  await setImmediate()
}
assert.equal(visit.stats().current, true)
await measure('held terrain frame', 3000, () => {
  for (let i = 0; i < 3000; i++) render()
  const { terrain, level, drawn, painted, missedDraws } = visit.stats()
  assert.ok(terrain && level === 18 && drawn === painted && missedDraws === 0)
})
const { active, drawn, level } = visit.stats()
log(JSON.stringify({ active, drawn, level }))
visit.dispose()

// A moving selection stress test. Keep delivery blocked so the same
// sequence of requested tiles is compared independently of worker speed.
const blocked = new Promise(() => {})
const steps = 192
let requested = 0
await measure('moving selection', 2 * steps + 1, () => {
  const moving = selector(() => blocked)
  let total = 0
  for (let step = -steps; step <= steps; step++) {
    const height = 10 * 120000 ** (Math.abs(step) / steps)
    pose.position.copy(axis).multiplyScalar(radius + height)
    moving.update(pose)
    total += moving.plan.length
  }
  moving.dispose()
  requested ||= total
  assert.equal(total, requested)
})
log(JSON.stringify({ requested }))
