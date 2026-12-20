import { randomUUID } from 'node:crypto'
import { accountKey, connectStorage } from './railway.ts'
import { cloudStorage, packFlight, type Catalog, type Objects } from './storage.ts'

// The private Railway network is available during pre-deploy. Use a fresh
// owner outside Clerk's namespace so the check never touches a pilot's rows.
export async function verifyStorage(
  catalog: Catalog,
  objects: Objects,
  retire: (owner: string) => Promise<void>,
) {
  const owner = 'preflight:' + randomUUID()
  const data = Buffer.from(randomUUID())
  const storage = cloudStorage(catalog, objects)
  const mode = 'sandbox'
  const receipt = await storage.save(
    owner,
    { mode, request: randomUUID(), seed: 1, time: 0, parent: null },
    await packFlight([data]),
  )
  if (!receipt) throw new Error('Could not create a test save')
  try {
    const saved = await storage.read(owner, mode, receipt.id)
    if (!saved?.data.equals(data)) throw new Error('Test save failed verification')
  } finally {
    // Retire first so an interrupted delete is retried by normal cleanup.
    await retire(owner)
    await objects.remove(receipt.id)
  }
  if ((await storage.history(owner))[mode].length) throw new Error('Test save still visible')
}

async function run() {
  if (!accountKey(process.env) && process.env.TGU_CHECK_STORAGE !== 'true') {
    console.log('Guest release without cloud storage')
    return
  }
  const { db, bucket } = connectStorage(process.env)
  try {
    await verifyStorage(db.catalog, bucket.objects, db.retire)
    console.log('Private save write, read and removal verified')
  } finally {
    await db.close()
    bucket.close()
  }
}

if (import.meta.main) {
  try {
    await run()
  } catch {
    // Connection errors can include service URLs and credentials.
    console.error('Private save check failed. Check the database and bucket references.')
    process.exitCode = 1
  }
}
