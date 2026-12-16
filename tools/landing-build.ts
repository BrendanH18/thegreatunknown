import { createHash } from 'node:crypto'
import { build, type Plugin } from 'vite'
import { manifestFor } from './host-manifest.ts'

async function bundle(name: 'forecast' | 'contact', entry: string) {
  const result = await build({
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    define: { __PRIVATE_PREDICTION__: JSON.stringify('standard') },
    build: {
      write: false,
      target: 'esnext',
      lib: { entry, formats: ['es'], fileName: () => name + '.js' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((part) =>
    'output' in part ? part.output : [],
  )
  const file = outputs[0]
  if (
    outputs.length !== 1 ||
    file?.type !== 'chunk' ||
    file.imports.length ||
    file.dynamicImports.length
  )
    throw Error('Expected a standalone ' + name + ' program')
  const source = Buffer.from(file.code)
  const sha = createHash('sha256').update(source).digest('hex')
  const fileName = 'assets/' + name + '-' + sha + '.js'
  return { source, fileName, url: '/' + fileName, size: source.length, sha }
}

// Vite serves the same immutable programs during development and in the
// release. Neither program nor Rapier is part of the initial game download.
export function landingBuild(): Plugin[] {
  const names: string[] = []
  const bytes = new Map<string, Buffer>()
  const programs: Plugin = {
    name: 'earth-return-programs',
    async config() {
      const forecast = await bundle('forecast', 'tools/flight/return-forecast/worker.ts')
      const contact = await bundle('contact', 'tools/flight/pilot-release/entry.ts')
      names.length = 0
      bytes.clear()
      for (const file of [forecast, contact]) {
        names.push(file.fileName)
        bytes.set(file.url, file.source)
      }
      const { url, size, sha } = forecast
      return {
        define: {
          __FORECAST__: JSON.stringify({ url, size, sha }),
          __CONTACT__: JSON.stringify({ setting: 'standard', url: contact.url }),
        },
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = bytes.get(request.url ?? '')
        if (!file) return next()
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        response.end(file)
      })
    },
    generateBundle() {
      for (const fileName of names) {
        this.emitFile({ type: 'asset', fileName, source: bytes.get('/' + fileName)! })
      }
    },
  }
  return [programs, manifestFor(names)]
}
