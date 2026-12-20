import { createHash, randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import type { Mode } from '../../src/core/contracts/runtime.ts'
import type { CloudHistory, CloudSave } from '../../src/core/cloudProtocol.ts'

export const retained = 3
export class RetiredAccount extends Error {}

export interface Proposal {
  mode: Mode
  parent: string | null
  request: string
  digest: string
  seed: number
  time: number
}

export interface Version extends CloudSave {
  parent: string | null
  request: string
}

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
  reserve(owner: string, id: string): Promise<void>
  publish(owner: string, mode: Mode, next: Version): Promise<Version | null>
  reap(remove: Objects['remove']): Promise<void>
}

export function publicVersion({ id, digest, seed, time, size, savedAt }: CloudSave): CloudSave {
  return { id, digest, seed, time, size, savedAt }
}

export function compare(
  versions: readonly Version[],
  proposal: Pick<Version, 'parent' | 'request' | 'digest'>,
) {
  const retry = versions.find((v) => v.request === proposal.request)
  if (retry)
    return retry.digest === proposal.digest && retry.parent === proposal.parent ? retry : null
  if ((versions[0]?.id ?? null) !== proposal.parent) return null
  return undefined
}

export function digest(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

const pack = promisify(gzip)
const unpack = promisify(gunzip)

export function cloudStorage(catalog: Catalog, objects: Objects) {
  return {
    history: (owner: string) => catalog.history(owner),
    async save(owner: string, input: Proposal, data: Buffer) {
      const existing = compare(await catalog.versions(owner, input.mode), input)
      if (existing !== undefined) return existing && publicVersion(existing)
      const id = randomUUID()
      const { mode, ...meta } = input
      const compressed = await pack(data)
      await catalog.reserve(owner, id)
      await objects.put(id, compressed)
      const result = await catalog.publish(owner, mode, {
        ...meta,
        id,
        size: data.byteLength,
        savedAt: Date.now(),
      })
      return result && publicVersion(result)
    },
    async read(owner: string, mode: Mode, id: string, admit?: (bytes: number) => void) {
      const version = (await catalog.versions(owner, mode)).find((v) => v.id === id)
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
