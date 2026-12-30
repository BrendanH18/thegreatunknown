import type { FlightRecord } from './contracts/archive'
import type { Mode } from './contracts/runtime'

// Limits are in uncompressed bytes. The storage codec preserves signed zero.
export const flightLimit = 128 * 1024 * 1024
export const transferTimeoutMs = 120_000
export const latestFlightVersion = 7
export const saveModes = ['sol', 'unknown', 'sandbox'] as const satisfies readonly Mode[]
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const sha256 = /^[a-f0-9]{64}$/
export const clerkUser = /^user_[A-Za-z0-9_-]{1,128}$/

export function playerSelection(origin: string) {
  return 'tgu-player.' + origin
}

/** Display hints only. Never use these to construct or verify a flight. */
export interface SavePreview {
  readonly location: string
  readonly surveyed: number
}

export function isPreview(value: unknown): value is SavePreview {
  const preview = value as SavePreview | undefined
  return (
    typeof preview?.location === 'string' &&
    /^[\p{L}\p{N} ,.·'’+()−-]{1,96}$/u.test(preview.location) &&
    Number.isSafeInteger(preview.surveyed) &&
    preview.surveyed >= 0 &&
    preview.surveyed <= 1_000_000
  )
}

export interface CloudSave {
  readonly id: string
  readonly digest: string
  readonly size: number
  readonly seed: number
  readonly time: number
  /** Server receipt time, independent of the flight's position in history. */
  readonly savedAt: number
  /** Original device date. Old clients omit it and undated backups use null. */
  readonly sourceSavedAt?: number | null
  readonly preview?: SavePreview
}

export function flightDate({
  savedAt,
  sourceSavedAt,
}: Partial<Pick<CloudSave, 'savedAt' | 'sourceSavedAt'>>) {
  return sourceSavedAt === undefined ? savedAt : (sourceSavedAt ?? undefined)
}

// Allow a minute of clock skew between devices before flagging a save.
export function isFutureFlight(savedAt: number | undefined, now: number) {
  return savedAt !== undefined && savedAt > now + 60_000
}

export type CloudHistory = Record<Mode, CloudSave[]>

// A transfer retains its original wire format, even after a newer client opens it.
export function isFlightVersion(value: unknown): value is FlightRecord['version'] {
  return value === 3 || value === 4 || value === 5 || value === 6 || value === latestFlightVersion
}

export function isMode(value: string): value is Mode {
  return saveModes.some((mode) => mode === value)
}

export function isSave(item: unknown): item is CloudSave {
  if (!item || typeof item !== 'object') return false
  const save = item as CloudSave
  return (
    typeof save.id === 'string' &&
    uuid.test(save.id) &&
    typeof save.digest === 'string' &&
    sha256.test(save.digest) &&
    Number.isSafeInteger(save.size) &&
    save.size > 0 &&
    save.size <= flightLimit &&
    Number.isInteger(save.seed) &&
    save.seed >= 0 &&
    save.seed <= 0xffffffff &&
    Number.isFinite(save.time) &&
    Number.isSafeInteger(save.savedAt) &&
    save.savedAt > 0 &&
    save.savedAt < 8.64e15 &&
    (save.sourceSavedAt == null ||
      (Number.isSafeInteger(save.sourceSavedAt) &&
        save.sourceSavedAt > 0 &&
        save.sourceSavedAt <= save.savedAt))
  )
}

// The server and game must use the same dedicated Clerk instance. The key
// contains a base64-encoded Frontend API hostname terminated by a dollar sign.
export function clerkOrigin(key: string) {
  const match = /^pk_(?:live|test)_([a-zA-Z0-9+/_=-]{1,400})$/.exec(key)
  if (!match) throw new Error('Invalid Clerk publishable key')
  const host = atob(match[1]!.replaceAll('-', '+').replaceAll('_', '/'))
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}\$$/.test(host)) throw new Error('Invalid Clerk domain')
  return 'https://' + host.slice(0, -1)
}
