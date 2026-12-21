import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { publicFiles, readBuild } from '../host-build.ts'

const name = '@dimforge/rapier3d-compat'
const pkg = 'node_modules/' + name + '/'

// These pins cover the inspected distribution, not the completeness of its notices.
// Include the whole frozen lock to catch changes to resolution, overrides and patches.
const pins = {
  'pnpm-lock.yaml': '5e28dd880e274fbbfc80d735e604466bf8edc72d8ab17680d434644c5614dfd4',
  'public/licenses/sentry.txt': '016c36fa85ede611746381998b0cbfaf6b9ee1e59730609ec29e425859d8616e',
  'public/approach.bin': 'afcbfce0b009943bb79b9f2cdd907c0dbb53e9957a9697c2f1e7831fde3e5ce8',
  'public/catalogue/hyg-4.4.bin':
    '584af917ceb8254416339b56aa56efc2cec0171f434dc4c4e42bd6601823b06d',
  'public/catalogue/bright-4.4.bin':
    'be43cf502a432c2be048fd7581d152e26b59419b9f87755ca4c61abbd18c4924',
  'tools/notices/archives.sha256':
    '2fdf08155692fd2d2c829dc926e5b4a9a177e02bd0d5cff53359f5b75772a19a',
  [pkg + 'LICENSE']: '4c05555705e3efde601fb1252ae48f1d63992af8a8fb8947745b7fa834e8f519',
  [pkg + 'package.json']: '5abcda69edc27faac2516ab958bf3bb8b1f912ee1e47df4d2b9aea67535a20b3',
  [pkg + 'dist/rapier_wasm3d_bg.wasm']:
    '17cfa80eebd8de0291b948496dbffba724b98b489687f8272ca236a7bbf1dd4b',
  [pkg + 'dist/rapier.mjs']: '02dc6a4e2fffc013bab08fbb44fa68f501d8303615e9afe4c7d89ad4eedda0d0',
  [pkg + 'dist/rapier.cjs']: 'fca22b2f33d4e88d2992215f42df6312093476db7fea4197816fb8e4ce17cba4',
  [pkg + 'dist/rapier.mjs.map']: '2e24c2791d3e50590ab464eb54f31840965b2b773e88b70e4326d0b8cd5ba19b',
  [pkg + 'dist/rapier.cjs.map']: '653b48d17283e1011dc72377ec8e6c9da5ca5c1dc0634672917038d1e26cb55f',
}

function digest(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex')
}

function verify() {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(manifest.dependencies[name], '0.21.0', 'Unexpected direct Rapier dependency')
  const checked = (path: string) => {
    const data = readFileSync(path)
    assert.equal(digest(data), pins[path], 'Review changed bytes in ' + path)
    return data
  }
  checked('pnpm-lock.yaml')
  assert.equal(manifest.dependencies['@sentry/browser'], '10.78.2')
  checked('public/licenses/sentry.txt')
  checked(pkg + 'package.json')
  const build = readBuild('dist')
  for (const path of publicFiles.keys()) {
    assert(build.get(path)?.equals(readFileSync('public' + path)), path)
  }
  assert(build.get('/licenses/three.txt')?.equals(readFileSync('node_modules/three/LICENSE')))
  checked('public/catalogue/hyg-4.4.bin')
  checked('public/catalogue/bright-4.4.bin')
  assert.equal(
    digest(gunzipSync(checked('public/approach.bin'))),
    '1d7863cdaf26e8a20e381556f3343e301f7a6e65200463b5d22021568c570a02',
  )
  const notices = build.get('/licenses/rapier.txt')!
  const apache = checked(pkg + 'LICENSE')
  assert(notices.subarray(0, apache.length).equals(apache), 'Rapier LICENSE')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(notices)
  // Preserve the complete audited JS and Rust notices, including conditional terms.
  assert.equal(
    digest(text.slice(text.indexOf('Bundled JavaScript'))),
    'c276b0d213a2ad2a586f4e75a67ce5104b00c05d4208e3abbe09e4a099eaf724',
  )
  const archives = checked('tools/notices/archives.sha256').toString()
  const wasm = checked(pkg + 'dist/rapier_wasm3d_bg.wasm')
  const inline = wasm.toString('base64')
  const contacts = [...build.keys()].filter((path) => path.startsWith('/assets/contact-'))
  assert.equal(contacts.length, 1)
  const contact = build.get(contacts[0]!)!
  assert.equal(contacts[0], '/assets/contact-' + digest(contact) + '.js')
  assert(contact.includes(inline), 'Published WASM missing from contact program')
  const source = 'https://raw.githubusercontent.com/dimforge/rapier/'
  for (const file of ['arena.rs', 'graph.rs']) {
    assert(wasm.includes('/src/data/' + file))
    assert(text.includes(source + 'b716d375efc0201003f0cd9ef7168eee0b62c177/src/data/' + file))
  }
  for (const ext of ['mjs', 'cjs']) {
    const path = pkg + 'dist/rapier.' + ext
    assert(checked(path).includes('"' + inline + '"'), 'WASM mismatch in ' + path)
    const map = JSON.parse(checked(path + '.map').toString())
    for (const [source, sha] of Object.entries({
      'base64-js/index.js': '829eadd8a1a441d25be0cb93b00e16a0d0c20fd294db95d8f2ed87e6954b7182',
      'tslib/tslib.es6.js': '4331a0823a8e3607dcc0290fbbe3bb9048049e42b76a62c7f97d777eeb2c57fd',
    })) {
      const index = map.sources.indexOf('../../../../node_modules/' + source)
      assert(index >= 0 && digest(map.sourcesContent[index]) === sha, source)
    }
  }

  // Retained paths provide a lower bound only. Include rustc's remapped allocator path.
  const paths = wasm
    .toString('latin1')
    .matchAll(/\/(?:index\.crates\.io-[a-f0-9]+|rust\/deps)\/([\w-]+)-(\d+\.\d+\.\d+)\//g)
  const observed = new Set<string>()
  for (const [, crate, version] of paths) {
    const id = crate + '-' + version
    assert(archives.includes('  ' + id + '.crate\n'), id)
    assert(text.includes(crate + ' ' + version), id)
    observed.add(id)
  }
  assert.equal(observed.size, 11)
  // A release build can erase paths. Also check the binding and reference graph.
  for (const id of [
    'bincode 1.3.3',
    'byteorder 1.5.0',
    'foldhash 0.2.0',
    'libm 0.2.16',
    'ordered-float 5.3.0',
    'phf 0.13.1',
    'phf_shared 0.13.1',
    'slab 0.4.12',
  ]) {
    assert(text.includes(id), id)
    assert(archives.includes('  ' + id.replace(' ', '-') + '.crate\n'), id)
  }
  console.log({
    contact: contacts[0],
    wasm: digest(wasm),
    notices: digest(notices),
    observed: [...observed].sort(),
  })
}

verify()
