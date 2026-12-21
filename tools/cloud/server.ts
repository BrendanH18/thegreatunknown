import { createHost, type Deployment } from '../host.ts'
import { previewHeaders } from '../server-policy.ts'
import { publicDsn } from '../../src/core/crash.ts'
import { serverReporter } from './crash.ts'
import { clerkOrigin } from '../../src/core/cloudProtocol.ts'
import { clerkAuth } from './auth.ts'
import { saveApi } from './api.ts'
import { deletionWebhook } from './deletion.ts'
import { accountKey, connectStorage } from './railway.ts'
import { cloudStorage } from './storage.ts'

// Only the separate account page embeds sign-in controls. Preserve isolation
// and the original WASM / worker policy for the flight and every static asset.
export function accountHeaders(issuer: string, interactive: boolean, agent = '') {
  // Both policies isolate the flight. Credentialless also admits Clerk
  // Protect's no-cors requests without third-party cookies. WebKit and
  // unknown clients need require-corp to keep SharedArrayBuffer available.
  const chromium = Number(/\bChrome\/(\d+)/.exec(agent)?.[1])
  const firefox = Number(/\bFirefox\/(\d+)/.exec(agent)?.[1])
  const credentialless = chromium >= 120 || (firefox >= 120 && !agent.includes('Android'))
  const protect = ' https://*.protect.clerk.com'
  const challenge = interactive ? ' https://challenges.cloudflare.com' : ''
  const csp =
    previewHeaders['Content-Security-Policy']
      .replace("script-src 'self'", "script-src 'self' " + issuer + protect + challenge)
      .replace("img-src 'self'", "img-src 'self' https://img.clerk.com " + issuer)
      .replace("form-action 'none'", interactive ? "form-action 'self'" : "form-action 'none'") +
    "; connect-src 'self' " +
    issuer +
    ' https://*.protect.clerk.com:*' +
    '; frame-src' +
    protect +
    challenge +
    (interactive ? ' ' + issuer : '')
  return {
    ...previewHeaders,
    ...(credentialless && { 'Cross-Origin-Embedder-Policy': 'credentialless' }),
    // Allow same-origin PUT requests to carry their Origin, and share only
    // the site origin with Clerk's Frontend API.
    'Referrer-Policy': 'strict-origin',
    ...(interactive && {
      'Cross-Origin-Embedder-Policy': 'unsafe-none',
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    }),
    'Content-Security-Policy': csp,
  }
}

export function deployment(env: NodeJS.ProcessEnv, report = serverReporter(env)) {
  const hosts = [env.RAILWAY_PUBLIC_DOMAIN, env.TGU_LEGACY_HOST].filter(
    (v): v is string => !!v && /^[a-z0-9.-]+$/.test(v),
  )
  if (env.RAILWAY_PUBLIC_DOMAIN || env.RAILWAY_ENVIRONMENT_NAME) {
    hosts.push('healthcheck.railway.app')
    if (
      env.RAILWAY_ENVIRONMENT_NAME === 'production' ||
      hosts.some((host) =>
        ['thegreatunknown.space', 'thegreatunknown.up.railway.app'].includes(host),
      )
    )
      hosts.push('thegreatunknown.space', 'thegreatunknown.up.railway.app')
  }
  const config: Deployment = { hosts }
  const target = publicDsn(env.SENTRY_DSN)
  if (target) config.reporting = { dsn: target.dsn, origin: target.origin }
  const key = accountKey(env)
  if (!key) {
    if (!hosts.length) {
      const port = Number(env.PORT ?? 4173)
      hosts.push('localhost:' + port, '127.0.0.1:' + port)
    }
    return { config, close: async () => {} }
  }
  const issuer = clerkOrigin(key)
  const origin = env.TGU_ORIGIN
  if (!origin) throw new Error('Missing TGU_ORIGIN')
  const url = new URL(origin)
  const local = ['localhost', '127.0.0.1'].includes(url.hostname)
  const environment = env.RAILWAY_ENVIRONMENT_NAME?.toLowerCase()
  if (
    origin !== url.origin ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.hostname === 'thegreatunknown.up.railway.app' ||
    (environment === 'production' && origin !== 'https://thegreatunknown.space') ||
    (environment === 'dev' && !key.startsWith('pk_test_')) ||
    (url.hostname === 'thegreatunknown.space' && key.startsWith('pk_test_'))
  ) {
    throw new Error('Check Clerk instance and canonical origin')
  }
  // A live account can be deleted through Clerk at any time. Only expose
  // cloud saves when the service can verify those deletion events.
  if (key.startsWith('pk_live_') && !env.CLERK_WEBHOOK_SIGNING_SECRET?.trim())
    throw new Error('Missing Clerk deletion webhook signing secret')
  hosts.push(url.host)
  const { db, bucket } = connectStorage(env)
  const storage = cloudStorage(db.catalog, bucket.objects)
  const saves = saveApi({
    origin,
    issuer,
    authenticate: clerkAuth(issuer, origin),
    storage,
    ...(report && { onError: (error: unknown) => void report(error, 'saves') }),
  })
  const deletion =
    env.CLERK_WEBHOOK_SIGNING_SECRET &&
    deletionWebhook(issuer, env.CLERK_WEBHOOK_SIGNING_SECRET, db.retire)
  config.cloud = {
    host: url.host,
    key,
    api: (request, response) =>
      deletion && request.url === '/api/clerk'
        ? deletion(request, response)
        : saves(request, response),
    headers: (interactive, agent) => accountHeaders(issuer, interactive, agent),
  }
  const sweep = setInterval(() => {
    void storage.reap().catch((error: unknown) => {
      console.warn('Cloud cleanup deferred')
      void report?.(error, 'cleanup')
    })
  }, 60000)
  sweep.unref()
  return {
    config,
    async close() {
      clearInterval(sweep)
      await db.close()
      bucket.close()
    },
  }
}

if (import.meta.main) {
  const report = serverReporter(process.env)
  let server: ReturnType<typeof createHost> | null = null
  // Node also promotes an unhandled rejection to an uncaught exception.
  // Close admission immediately and keep the normal nonzero fatal exit.
  if (report)
    process.once('uncaughtException', (error) => {
      process.exitCode = 1
      console.error('Fatal server error')
      setTimeout(() => process.exit(1), 2500)
      server?.close()
      void report(error, 'process').finally(() => process.exit(1))
    })
  const app = deployment(process.env, report)
  server = createHost('dist', app.config)
  server.listen(Number(process.env.PORT ?? 4173), '0.0.0.0')
  process.once('SIGTERM', () => server?.close(() => void app.close()))
}
