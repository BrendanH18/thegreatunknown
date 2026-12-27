import postgres from 'postgres'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import type { Mode } from '../../src/core/contracts/runtime.ts'
import { flightLimit, type CloudHistory } from '../../src/core/cloudProtocol.ts'
import {
  compare,
  digest,
  insertVersion,
  retained,
  RetiredAccount,
  publicVersion,
  type Catalog,
  type Objects,
  type Version,
} from './storage.ts'

// Allow a guest rollout or rollback without deleting sealed Clerk settings.
export function accountKey(env: NodeJS.ProcessEnv) {
  return env.TGU_GUEST_ONLY === 'true' ? undefined : env.CLERK_PUBLISHABLE_KEY
}

// Use identical connection settings in the deploy check and the live service.
export function connectStorage(env: NodeJS.ProcessEnv) {
  function required(name: string) {
    const value = env[name]
    if (!value) throw new Error('Missing ' + name)
    return value
  }
  const endpoint = required('ENDPOINT')
  if (new URL(endpoint).protocol !== 'https:') throw new Error('Use the HTTPS bucket endpoint')
  const url = required('DATABASE_URL')
  const bucket = privateBucket(required('BUCKET'), {
    endpoint,
    region: required('REGION'),
    forcePathStyle: env.TGU_BUCKET_PATH_STYLE === 'true',
    credentials: {
      accessKeyId: required('ACCESS_KEY_ID'),
      secretAccessKey: required('SECRET_ACCESS_KEY'),
    },
  })
  const db = postgresCatalog(url)
  return { db, bucket }
}

interface Slot {
  mode: Mode
  versions: Version[]
}

export function postgresCatalog(url: string) {
  const sql = postgres(url, {
    max: 4,
    idle_timeout: 30,
    connect_timeout: 8,
    onnotice() {},
    connection: { statement_timeout: 15000, lock_timeout: 8000 },
  })
  let setup: Promise<void> | undefined
  async function initialize() {
    await sql.begin(async (tx) => {
      // Several Railway replicas can receive their first request together.
      await tx`SELECT pg_advisory_xact_lock(11923801)`
      await tx`CREATE TABLE IF NOT EXISTS tgu_save_slots (
      owner text NOT NULL, mode text NOT NULL CHECK (mode IN ('sol','unknown','sandbox')),
      versions jsonb NOT NULL DEFAULT '[]'::jsonb, PRIMARY KEY(owner,mode)
    )`
      await tx`CREATE TABLE IF NOT EXISTS tgu_save_garbage (
      id uuid PRIMARY KEY, expires timestamptz NOT NULL DEFAULT now() + interval '1 hour'
    )`
      await tx`CREATE INDEX IF NOT EXISTS tgu_expiry ON tgu_save_garbage(expires)`
      await tx`CREATE TABLE IF NOT EXISTS tgu_retired_accounts (
      fingerprint text PRIMARY KEY, expires timestamptz NOT NULL DEFAULT now() + interval '1 hour'
    )`
    })
  }
  function ready() {
    return (setup ??= initialize().catch((error: unknown) => {
      setup = undefined
      throw error
    }))
  }
  // Serialize deletion against publication, including a first write with no
  // slot to lock yet. The brief marker outlives accepted tokens and uploads.
  async function retire(owner: string) {
    await ready()
    const fingerprint = digest(Buffer.from(owner))
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${fingerprint},0))`
      await tx`INSERT INTO tgu_retired_accounts (fingerprint) VALUES (${fingerprint})
        ON CONFLICT DO NOTHING`
      const deleted = await tx<
        Slot[]
      >`DELETE FROM tgu_save_slots WHERE owner=${owner} RETURNING versions`
      for (const row of deleted)
        for (const version of row.versions) {
          await tx`INSERT INTO tgu_save_garbage (id,expires) VALUES (${version.id},now()) ON CONFLICT DO NOTHING`
        }
    })
  }
  const catalog: Catalog = {
    async history(owner) {
      await ready()
      const rows = await sql<
        Slot[]
      >`SELECT mode, versions FROM tgu_save_slots WHERE owner = ${owner}`
      const result: CloudHistory = { sol: [], unknown: [], sandbox: [] }
      for (const row of rows) result[row.mode] = row.versions.map(publicVersion)
      return result
    },
    async versions(owner, mode) {
      await ready()
      const [slot] = await sql<
        Slot[]
      >`SELECT versions FROM tgu_save_slots WHERE owner = ${owner} AND mode = ${mode}`
      return slot?.versions ?? []
    },
    async requireActive(owner) {
      await ready()
      const retired = await sql`SELECT 1 FROM tgu_retired_accounts
        WHERE fingerprint = ${digest(Buffer.from(owner))}`
      if (retired.length) throw new RetiredAccount()
    },
    async reserve(owner, id) {
      await ready()
      const fingerprint = digest(Buffer.from(owner))
      const created = await sql`INSERT INTO tgu_save_garbage (id)
        SELECT ${id}::uuid WHERE NOT EXISTS (
          SELECT 1 FROM tgu_retired_accounts WHERE fingerprint=${fingerprint}
        ) RETURNING id`
      if (!created.length) throw new RetiredAccount()
    },
    async publish(owner, mode, next) {
      await ready()
      const published = await sql.begin(async (tx) => {
        const fingerprint = digest(Buffer.from(owner))
        await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${fingerprint},0))`
        const retired =
          await tx`SELECT 1 FROM tgu_retired_accounts WHERE fingerprint=${fingerprint}`
        if (retired.length) {
          // Deletion landed while this file was uploading. The upload has
          // now finished, so the next sweep can safely remove it. Commit
          // that change before reporting the retired session to the API.
          await tx`UPDATE tgu_save_garbage SET expires=now() WHERE id=${next.id}`
          return 'retired' as const
        }
        await tx`INSERT INTO tgu_save_slots (owner,mode) VALUES (${owner},${mode}) ON CONFLICT DO NOTHING`
        const [slot] = await tx<Slot[]>`SELECT versions FROM tgu_save_slots
          WHERE owner = ${owner} AND mode = ${mode} FOR UPDATE`
        const versions = slot!.versions
        // Re-check under the lock, including concurrent first writes and
        // responses lost before the browser could acknowledge a commit.
        const result = compare(versions, next)
        if (result !== undefined) return result
        const claimed = await tx`DELETE FROM tgu_save_garbage WHERE id = ${next.id} RETURNING id`
        if (!claimed.length) throw new Error('Save expired during upload')
        const history = insertVersion(versions, next)
        for (const expired of history.slice(retained)) {
          await tx`INSERT INTO tgu_save_garbage (id) VALUES (${expired.id})`
        }
        await tx`UPDATE tgu_save_slots SET versions = ${tx.json(history.slice(0, retained).map((v) => ({ ...v })))}
          WHERE owner = ${owner} AND mode = ${mode}`
        return next
      })
      if (published === 'retired') throw new RetiredAccount()
      return published
    },
    async reap(remove) {
      await ready()
      await sql`DELETE FROM tgu_retired_accounts WHERE expires < now()`
      // Keep the lock on a single garbage record during its bounded delete.
      // An expired upload cannot be published concurrently with collection.
      for (let i = 0; i < 32; i++) {
        const removed = await sql.begin(async (tx) => {
          const [garbage] = await tx<{ id: string }[]>`SELECT id FROM tgu_save_garbage
            WHERE expires < now() ORDER BY expires LIMIT 1 FOR UPDATE SKIP LOCKED`
          if (!garbage) return false
          await remove(garbage.id)
          await tx`DELETE FROM tgu_save_garbage WHERE id = ${garbage.id}`
          return true
        })
        if (!removed) break
      }
    },
  }
  return { catalog, retire, close: () => sql.end({ timeout: 5 }) }
}

export function privateBucket(bucket: string, config: S3ClientConfig) {
  const client = new S3Client({
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    ...config,
  })
  function key(id: string) {
    return { Bucket: bucket, Key: 'flights/v1/' + id + '.gz' }
  }
  const objects: Objects = {
    async put(id, data) {
      await client.send(
        new PutObjectCommand({ ...key(id), Body: data, ContentType: 'application/gzip' }),
        {
          abortSignal: AbortSignal.timeout(90000),
        },
      )
    },
    async get(id) {
      const response = await client.send(new GetObjectCommand(key(id)), {
        abortSignal: AbortSignal.timeout(90000),
      })
      if (
        !response.Body ||
        !response.ContentLength ||
        response.ContentLength > flightLimit + 1024 * 1024
      ) {
        throw new Error('Invalid object')
      }
      return Buffer.from(await response.Body.transformToByteArray())
    },
    async remove(id) {
      await client.send(new DeleteObjectCommand(key(id)), {
        abortSignal: AbortSignal.timeout(10000),
      })
    },
  }
  return { objects, close: () => client.destroy() }
}
