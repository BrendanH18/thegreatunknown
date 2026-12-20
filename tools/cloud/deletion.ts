import type { RequestListener } from 'node:http'
import { Webhook } from 'svix'
import { clerkUser } from '../../src/core/cloudProtocol.ts'

// The endpoint secret belongs to one Clerk instance. Verify the exact
// signed bytes and timestamp before parsing an event or touching storage.
export function deletionWebhook(
  issuer: string,
  secret: string,
  retire: (owner: string) => Promise<void>,
): RequestListener {
  const verifier = new Webhook(secret)
  return async (request, response) => {
    function end(status: number) {
      response.writeHead(status, {
        'Cache-Control': 'no-store',
        ...(!request.complete && { Connection: 'close' }),
      })
      response.end()
    }
    if (request.method !== 'POST') return end(405)
    const length = Number(request.headers['content-length'])
    if (!Number.isSafeInteger(length) || length <= 0 || length > 65536) return end(413)
    let subject: string
    try {
      const chunks: Buffer[] = []
      let received = 0
      for await (const chunk of request) {
        if (!Buffer.isBuffer(chunk) || (received += chunk.length) > length) return end(413)
        chunks.push(chunk)
      }
      const raw = Buffer.concat(chunks)
      const headers: Record<string, string> = {}
      for (const name of ['svix-id', 'svix-timestamp', 'svix-signature']) {
        const values = request.headersDistinct[name]
        if (values?.length !== 1) return end(401)
        headers[name] = values[0]!
      }
      verifier.verify(raw, headers)
      const event = JSON.parse(raw.toString('utf8'))
      if (event.type !== 'user.deleted') return end(204)
      if (
        typeof event.data?.id !== 'string' ||
        !clerkUser.test(event.data.id) ||
        event.data.deleted !== true
      )
        return end(400)
      subject = event.data.id
    } catch {
      return end(401)
    }
    try {
      await retire(issuer + '/' + subject)
      end(204)
    } catch {
      end(503)
    }
  }
}
