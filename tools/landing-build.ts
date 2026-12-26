import { createHash } from 'node:crypto'
import { build, type Plugin } from 'vite'
import { transfer } from '../src/universe/deflection.ts'
import { forecastLimit } from './flight/return-forecast/size.ts'
import { manifestFor } from './host-manifest.ts'

async function bundle(name: 'forecast' | 'contact', entry: string) {
  const result = await build({
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    define: { __PRIVATE_PREDICTION__: JSON.stringify('standard'), __STANDALONE_FLIGHT__: 'true' },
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

// Trace the light paths once on the build machine. Both the release host
// and the development server serve these bytes only on an optical request.
export function lensTable() {
  const source = Buffer.from(transfer().buffer)
  const expected = '2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6'
  if (createHash('sha256').update(source).digest('hex') !== expected)
    throw Error('Unexpected v1 deflection table')
  return { source, fileName: 'v1.r32f', url: '/v1.r32f' }
}

export function landingBuild(): Plugin[] {
  const names: string[] = []
  const bytes = new Map<string, Buffer>()
  const programs: Plugin = {
    name: 'flight-assets',
    // A retry needs the exact entry URL even when the browser returns
    // a cached import error. Listing an entry here triggers no download.
    transformIndexHtml(html, { bundle }) {
      if (!bundle) return html
      return ['flightTerrain', 'landingView', 'rapier', 'landing', 'portTools', 'missionTools'].map(
        (name) => {
          const entries = Object.values(bundle).filter(
            (output) => output.type === 'chunk' && output.name === name && output.isDynamicEntry,
          )
          if (entries.length !== 1) throw Error('Expected one flight module for ' + name)
          return {
            tag: 'meta',
            attrs: { name: 'flight-module-' + name, content: '/' + entries[0]!.fileName },
          }
        },
      )
    },
    async config() {
      const forecast = await bundle('forecast', 'tools/flight/return-forecast/worker.ts')
      if (forecast.size > forecastLimit)
        throw Error(`Forecast program is ${forecast.size} bytes, over ${forecastLimit}`)
      const contact = await bundle('contact', 'tools/flight/pilot-release/entry.ts')
      names.length = 0
      bytes.clear()
      for (const file of [forecast, contact, lensTable()]) {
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
        response.setHeader(
          'Content-Type',
          request.url === '/v1.r32f'
            ? 'application/octet-stream'
            : 'text/javascript; charset=utf-8',
        )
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
