import { once } from 'node:events'
import type { Server } from 'node:http'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { clerkAuth } from '../tools/cloud/auth.ts'
import { postgresCatalog } from '../tools/cloud/railway.ts'
import {
  cloudStorage,
  compare,
  insertVersion,
  publicVersion,
  retained,
  RetiredAccount,
  type Catalog,
  type Objects,
  type Version,
} from '../tools/cloud/storage.ts'

export const issuer = 'https://pilot.clerk.accounts.dev'
export const key = 'pk_test_' + Buffer.from(new URL(issuer).hostname + '$').toString('base64url')

export async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No HTTP server')
  return 'http://127.0.0.1:' + address.port
}

export async function signing() {
  const pair = await generateKeyPair('RS256')
  const jwk = await exportJWK(pair.publicKey)
  const keys = createLocalJWKSet({ keys: [{ ...jwk, kid: 'test-key' }] })
  return {
    authenticate: (origin: string) => clerkAuth(issuer, origin, keys),
    token(origin: string, subject: string, overrides: Record<string, unknown> = {}) {
      const now = Math.floor(Date.now() / 1000)
      return new SignJWT({
        iss: issuer,
        sub: subject,
        azp: origin,
        sid: 'sess_test',
        sts: 'active',
        nbf: now - 2,
        iat: now,
        exp: now + 300,
        ...overrides,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .sign(pair.privateKey)
    },
  }
}

export function memoryCatalog(retired: ReadonlySet<string> = new Set()): Catalog {
  const rows = new Map<string, Version[]>()
  async function requireActive(owner: string) {
    if (retired.has(owner)) throw new RetiredAccount()
  }
  return {
    requireActive,
    async history(owner) {
      const slot = (mode: string) =>
        retired.has(owner) ? [] : (rows.get(owner + '/' + mode) ?? []).map(publicVersion)
      return { sol: slot('sol'), unknown: slot('unknown'), sandbox: slot('sandbox') }
    },
    async versions(owner, mode) {
      return (!retired.has(owner) && rows.get(owner + '/' + mode)) || []
    },
    reserve: requireActive,
    async publish(owner, mode, next) {
      if (retired.has(owner)) throw new RetiredAccount()
      const id = owner + '/' + mode
      const current = rows.get(id) ?? []
      const result = compare(current, next)
      if (result !== undefined) return result
      rows.set(id, insertVersion(current, next).slice(0, retained))
      return next
    },
    async reap() {},
  }
}

export function testStorage() {
  const url = process.env.TGU_TEST_DATABASE_URL
  const postgres = url ? postgresCatalog(url) : null
  const retired = new Set<string>()
  const catalog = postgres?.catalog ?? memoryCatalog(retired)
  const bucket = new Map<string, Buffer>()
  const objects: Objects = {
    async put(id, bytes) {
      bucket.set(id, bytes)
    },
    async get(id) {
      const bytes = bucket.get(id)
      if (!bytes) throw new Error('Missing object')
      return bytes
    },
    async remove(id) {
      bucket.delete(id)
    },
  }
  return {
    storage: cloudStorage(catalog, objects),
    objects,
    bucket,
    retire: async (owner: string) => {
      retired.add(owner)
      await postgres?.retire(owner)
    },
    close: async () => {
      await postgres?.close()
    },
  }
}
