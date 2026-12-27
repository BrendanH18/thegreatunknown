import { createHash, randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { createGzip, gunzip } from 'node:zlib'
import type { Mode } from '../../src/core/contracts/runtime.ts'
import type { CloudHistory, CloudSave, SavePreview } from '../../src/core/cloudProtocol.ts'

export const retained = 3
export class RetiredAccount extends Error {}

interface SaveRequest {
  parent: string | null
  request: string
  // Keep the original ordered precondition for retries, even after eviction
  // of the oldest entry. Ordinary writes and existing records omit this.
  earlier?: { history: string; position: 1 | 2 }
}

export interface Proposal extends SaveRequest {
  mode: Mode
  seed: number
  time: number
  sourceSavedAt?: number | null
  preview?: SavePreview
}

export type Version = CloudSave & SaveRequest

export interface Objects {
  put(key: string, data: Buffer): Promise<void>
  get(key: string): Promise<Buffer>
  remove(key: string): Promise<void>
}

// An unreachable object is reserved for cleanup before upload. Only the
// metadata transaction that publishes the version can cancel that cleanup.
export interface Catalog {
  history(owner: string): Promise<CloudHistory>
  versions(owner: string, mode: Mode): Promise<Version[]>
  /** Reject a deleted account. Its rows alone look like a new pilot's. */
  requireActive(owner: string): Promise<void>
  reserve(owner: string, id: string): Promise<void>
  publish(owner: string, mode: Mode, next: Version): Promise<Version | null>
  reap(remove: Objects['remove']): Promise<void>
}

export function publicVersion({
  id,
  digest,
  seed,
  time,
  size,
  savedAt,
  sourceSavedAt,
  preview,
}: CloudSave): CloudSave {
  return {
    id,
    digest,
    seed,
    time,
    size,
    savedAt,
    ...(sourceSavedAt !== undefined && { sourceSavedAt }),
    ...(preview && { preview }),
  }
}

export function compare(
  versions: readonly Version[],
  proposal: SaveRequest & Pick<CloudSave, 'digest'>,
) {
  const retry = versions.find((v) => v.request === proposal.request)
  if (retry)
    return retry.digest === proposal.digest &&
      retry.parent === proposal.parent &&
      retry.earlier?.history === proposal.earlier?.history &&
      retry.earlier?.position === proposal.earlier?.position
      ? retry
      : null
  if ((versions[0]?.id ?? null) !== proposal.parent) return null
  if (proposal.earlier && versions.map((v) => v.id).join(',') !== proposal.earlier.history)
    return null
  return undefined
}

export function insertVersion(versions: readonly Version[], next: Version) {
  const history = [...versions]
  history.splice(next.earlier?.position ?? 0, 0, next)
  return history
}

export function digest(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

const unpack = promisify(gunzip)

interface PackedFlight {
  compressed: Buffer
  size: number
  digest: string
}

// Hash the original bytes as gzip consumes them. Only retain compressed
// output for the bucket, with backpressure all the way to the sender.
export async function packFlight(
  source: Iterable<Buffer> | AsyncIterable<Buffer>,
): Promise<PackedFlight> {
  const hash = createHash('sha256')
  let size = 0
  async function* original() {
    for await (const chunk of source) {
      hash.update(chunk)
      size += chunk.length
      yield chunk
    }
  }
  const compressed = await pipeline(original(), createGzip(), async (output) => {
    const chunks: Buffer[] = []
    for await (const chunk of output) chunks.push(chunk)
    return Buffer.concat(chunks)
  })
  return { compressed, size, digest: hash.digest('hex') }
}

export function cloudStorage(catalog: Catalog, objects: Objects) {
  // Retirement deletes every row with its marker, so only an empty result
  // needs the check. Reading the rows first also covers a deletion between.
  async function versions(owner: string, mode: Mode) {
    const rows = await catalog.versions(owner, mode)
    if (!rows.length) await catalog.requireActive(owner)
    return rows
  }
  return {
    async history(owner: string) {
      const saves = await catalog.history(owner)
      if (!Object.values(saves).some((rows) => rows.length)) await catalog.requireActive(owner)
      return saves
    },
    async save(owner: string, input: Proposal, data: PackedFlight) {
      const { mode, ...meta } = input
      const proposal = { ...meta, digest: data.digest }
      const existing = compare(await versions(owner, mode), proposal)
      if (existing !== undefined) return existing && publicVersion(existing)
      const id = randomUUID()
      await catalog.reserve(owner, id)
      await objects.put(id, data.compressed)
      // Cap a fast device clock at the actual receipt time, even if the
      // server clock changed while the file was being uploaded.
      const savedAt = Date.now()
      if (proposal.sourceSavedAt != null)
        proposal.sourceSavedAt = Math.min(proposal.sourceSavedAt, savedAt)
      const result = await catalog.publish(owner, mode, {
        ...proposal,
        id,
        size: data.size,
        savedAt,
      })
      return result && publicVersion(result)
    },
    async read(owner: string, mode: Mode, id: string, admit?: (bytes: number) => void) {
      const version = (await versions(owner, mode)).find((v) => v.id === id)
      if (!version) return null
      admit?.(version.size)
      const data = await unpack(await objects.get(id), { maxOutputLength: version.size })
      if (data.length !== version.size || digest(data) !== version.digest)
        throw new Error('Damaged object')
      return { data, digest: version.digest }
    },
    reap: () => catalog.reap((id) => objects.remove(id)),
  }
}
export type CloudStorage = ReturnType<typeof cloudStorage>
