import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseSync, Visitor, type Plugin } from 'vite'
import { inventory, inventoryPath, publicFiles } from './host-build.ts'

// Worker sub-builds are flattened into assets. The parent graph no longer
// has their import edges. Follow literal sibling imports in the emitted JS.
function visitWorker(name: string, bytes: Buffer, visit: (name: string) => void) {
  const parsed = parseSync(name, bytes.toString())
  if (parsed.errors.length) throw new Error('Invalid worker ' + name)
  function dependency(source: unknown) {
    if (typeof source !== 'string' || !/^\.\/[^/]+\.js$/.test(source)) {
      throw new Error('Unexpected worker dependency in ' + name)
    }
    visit('assets/' + source.slice(2))
  }
  new Visitor({
    ImportDeclaration: (node) => dependency(node.source.value),
    ExportAllDeclaration: (node) => dependency(node.source.value),
    ExportNamedDeclaration: (node) => {
      if (node.source) dependency(node.source.value)
    },
    ImportExpression({ source }) {
      if (source.type === 'TemplateLiteral' && !source.expressions.length) {
        dependency(source.quasis[0]?.value.cooked)
      } else dependency(source.type === 'Literal' && source.value)
    },
  }).visit(parsed.program)
}

// Trust the bundler's reachable outputs and selected public originals only.
// Never generate an allowlist by scanning a potentially stale output directory.
export const manifestFor = (programs: readonly string[] = []): Plugin => ({
  name: 'release-manifest',
  apply: 'build',
  enforce: 'post',
  writeBundle({ dir }, bundle) {
    if (!dir) throw new Error('Expected a build directory')
    const files = new Map<string, Buffer>()
    function visit(name: string) {
      const path = '/' + name
      if (files.has(path)) return
      const output = bundle[name]
      if (!output) throw new Error('Missing dependency ' + name)
      const bytes = Buffer.from(output.type === 'chunk' ? output.code : output.source)
      files.set(path, bytes)
      if (name === 'index.html') {
        const entry = bytes
          .toString()
          .match(/<script type="module"[^>]*src="\/(assets\/[^"]+\.js)"/)
        if (!entry) throw new Error('Missing module entry')
        visit(entry[1]!)
      }
      if (output.type === 'chunk') {
        for (const dep of [...output.imports, ...output.dynamicImports]) visit(dep)
      } else if (name.endsWith('.js')) visitWorker(name, bytes, visit)
      // Vite emits worker entries as assets, outside the normal chunk imports.
      for (const dep of output.viteMetadata?.importedAssets ?? []) visit(dep)
      for (const dep of output.viteMetadata?.importedCss ?? []) visit(dep)
    }
    visit('index.html')
    for (const file of programs) visit(file)
    for (const name of Object.keys(bundle)) {
      if (!files.has('/' + name)) throw new Error('Unreachable output ' + name)
    }
    for (const path of publicFiles.keys()) {
      files.set(path, readFileSync(join(this.environment.config.publicDir, path)))
    }
    const file = inventoryPath(dir)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, inventory(files))
  },
})

export const releaseManifest = manifestFor()
