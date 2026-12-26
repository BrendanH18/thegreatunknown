import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { expect, test } from 'vitest'
import { saveApi } from '../tools/cloud/api.ts'
import { digest } from '../tools/cloud/storage.ts'
import { issuer, listen, testStorage } from './cloudFixture.ts'

// Use the real database in CI. A signed session can outlive its account.
test('a retired account gets 401 for every save request while its session is still accepted', async () => {
  const { storage, retire, close } = testStorage()
  const origin = 'https://thegreatunknown.space'
  const [user, other] = ['user_' + randomUUID(), 'user_' + randomUUID()]
  const server = createServer(
    saveApi({ issuer, origin, storage, authenticate: async (token) => token }),
  )
  const url = (await listen(server)) + '/api/saves'
  const session = (player: string) => ({ Authorization: 'Bearer ' + player, 'X-Player': player })
  function upload(player: string, parent?: string) {
    const body = Buffer.from(
      '{"header":{"mode":"sol","revision":1,"seed":1,"time":0},"record":{"version":7,"fixture":true}}',
    )
    return fetch(url + '/sol', {
      method: 'PUT',
      body,
      headers: {
        ...session(player),
        Origin: origin,
        'Content-Type': 'application/octet-stream',
        ...(parent ? { 'If-Match': `"${parent}"` } : { 'If-None-Match': '*' }),
        'X-Save-Digest': digest(body),
        'Idempotency-Key': randomUUID(),
      },
    })
  }
  const get = (player: string, path = '') => fetch(url + path, { headers: session(player) })
  try {
    // A new pilot has no saves either, but must be able to start.
    expect((await get(user)).status).toBe(200)
    const { id } = await (await upload(user)).json()
    expect((await get(user, '/sol/' + id)).status).toBe(200)
    expect((await get(user, '/sandbox/' + id)).status).toBe(404)
    await retire(issuer + '/' + user)
    const replies = await Promise.all([
      get(user),
      get(user, '/sol/' + id),
      upload(user, id),
      upload(user),
    ])
    expect(replies.map((reply) => reply.status)).toEqual([401, 401, 401, 401])
    expect((await get(other)).status).toBe(200)
    expect((await upload(other)).status).toBe(200)
  } finally {
    await server[Symbol.asyncDispose]()
    await close()
  }
})
