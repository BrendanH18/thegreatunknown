import { build } from 'vite'

/** Bundle one browser module in memory as a script with a global name. */
export async function bundle(entry: string, name: string) {
  const output = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: { write: false, lib: { entry, name, formats: ['iife'] } },
  })
  const result = Array.isArray(output) ? output[0]! : output
  if (!('output' in result)) throw Error('Expected an in-memory bundle')
  return result.output[0].code
}
