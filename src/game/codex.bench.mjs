// Boat, Node 24. Use Vite to resolve the game's TypeScript imports without listening.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { version } from 'node:process'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false },
})
try {
  const { indexRecords } = await vite.ssrLoadModule('/src/game/codex.ts')
  const count = 65_536
  const ids = Array.from({ length: count }, (_, i) => 'world/' + i)
  const journal = {
    mode: 'unknown',
    seed: 42,
    discoveries: ids.map((bodyId, time) => ({ bodyId, time, first: true, name: 'World ' + time })),
    visited: ids,
    sampled: ids.slice(),
    data: 4 * count,
    resources: 2 * count,
    upgrades: { engine: 0, scanner: 0, shield: 0, jump: 0 },
    cooldown: 0,
    objective: 'Survey',
  }
  const buildMs = []
  const lookupMs = []
  for (let pass = 0; pass < 9; pass++) {
    const start = performance.now()
    const records = indexRecords(journal)
    const built = performance.now()
    let sum = 0
    for (let i = 0; i < count; i++) {
      // Odd stride visits each ID once, independent of discovery order.
      const row = records.entry(ids[(i * 8191) % count])
      if (row.recordedVisit && row.discovery.sampled) sum += row.discovery.timeTdbSeconds
    }
    const end = performance.now()
    assert.equal(sum, (count * (count - 1)) / 2)
    assert.equal(records.proposedName(ids[0], 'WORLD 65535'), null)
    if (pass >= 2) {
      buildMs.push(built - start)
      lookupMs.push(end - built)
    }
  }
  const median = (values) => values.toSorted((a, b) => a - b)[3]
  log(
    JSON.stringify(
      {
        version,
        count,
        warmups: 2,
        buildMs,
        lookupMs,
        medianBuildMs: median(buildMs),
        medianFullTraversalMs: median(lookupMs),
        medianNsPerLookup: (median(lookupMs) * 1e6) / count,
      },
      null,
      2,
    ),
  )
} finally {
  await vite.close()
}
