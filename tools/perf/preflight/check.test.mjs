import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { env } from 'node:process'
import test from 'node:test'
import { discover, parseCard } from '../hardware/driver.mjs'
import { select } from '../hardware/browser.mjs'

function host(t, libraries, outcomes = [], utility = true) {
  const home = env.HOME
  const dir = mkdtempSync(tmpdir() + '/icd-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  env.HOME = dir
  try {
    return discover(
      true,
      (name) => (libraries.includes(name) ? '/mock/' + name : undefined),
      (action, variables) => {
        if (action === 'system') return 'loader-unavailable'
        if (action === 'bundle') return 'ok'
        assert.equal(action, 'enumerate')
        assert.equal(variables.VK_ICD_FILENAMES, variables.VK_DRIVER_FILES)
        const manifest = JSON.parse(readFileSync(variables.VK_DRIVER_FILES))
        assert.equal(manifest.ICD.library_path, '/mock/' + libraries.shift())
        return outcomes.shift()
      },
      (path) => utility && path === '/usr/bin/nvidia-smi',
      () => parseCard('NVIDIA Example, 595.112.07, 24564'),
    )
  } finally {
    env.HOME = home
  }
}

test('only a single numeric driver version can supply a library suffix', () => {
  const row = 'NVIDIA Example, 595.112.07, 24564'
  assert.deepEqual(parseCard(row), {
    model: 'NVIDIA Example',
    version: '595.112.07',
    memoryMiB: 24564,
  })
  assert.equal(parseCard(row + '\n' + row), undefined)
  assert.equal(parseCard('NVIDIA Example, ../595.112.07, 24564'), undefined)
})

test('absent graphics and compute-only mounts have distinct outcomes', (t) => {
  assert.equal(host(t, []).failure, 'missing-icd')
  assert.equal(host(t, ['cuda']).failure, 'compute-only')
})

test('missing packaged loader stops before ICD access', () => {
  const result = discover(
    true,
    () => undefined,
    () => 'loader-unavailable',
    () => false,
  )
  assert.equal(result.failure, 'bundled-loader')
  assert.deepEqual(result.report.drivers, [])
})

test('a packaged loader may enumerate the second local ICD without a host manifest', (t) => {
  const { report, failure } = host(t, ['egl', 'glx'], ['instance-failed', 'ok'])
  assert.equal(failure, null)
  assert.equal(report.systemLoader, 'loader-unavailable')
  assert.equal(report.installedManifest, false)
  assert.equal(report.selected, 'glx')
  assert.deepEqual(
    report.drivers.map((d) => d.status),
    ['instance-failed', 'ok'],
  )
})

for (const outcome of [
  'no-device',
  'multiple-devices',
  'no-graphics-queue',
  'cpu',
  'wrong-device',
  'timeout',
]) {
  test('does not promote ICD outcome ' + outcome, (t) => {
    const { failure, report } = host(t, ['egl'], [outcome])
    assert.equal(failure, 'no-usable-icd')
    assert.equal(report.drivers[0].status, outcome)
  })
}

test('an enumerated device still requires the activity utility', (t) => {
  assert.equal(host(t, ['egl'], ['ok'], false).failure, 'missing-utility')
})

const secret = '/mock/path/DO_NOT_EXPORT'
async function simulate(cases) {
  const attempts = []
  const chromium = {
    async launch({ args, ignoreDefaultArgs }) {
      assert(!args.some((arg) => arg.includes('swiftshader')))
      assert(ignoreDefaultArgs.includes('--enable-unsafe-swiftshader'))
      const {
        vendor = 'nvidia',
        fallback = false,
        id = 0x10de,
        status = 'enabled',
        visible = true,
        fail = false,
      } = cases.shift()
      if (fail) throw Error(secret)
      const page = {
        goto: async () => {},
        screenshot: async () => '',
        evaluate: async (fn) =>
          fn.name === 'draw'
            ? { info: { vendor, description: secret, isFallbackAdapter: fallback } }
            : visible,
      }
      const gpu = {
        devices: [{ vendorId: id, deviceId: 1, deviceString: secret }],
        featureStatus: { webgpu: status },
        auxAttributes: {
          glVendor: 'Google Inc. (NVIDIA Corporation)',
          glRenderer: 'ANGLE (NVIDIA Corporation, Vulkan 1.3.0 (NVIDIA GPU), NVIDIA)',
        },
      }
      return {
        newContext: async () => ({ route: async () => {}, newPage: async () => page }),
        newBrowserCDPSession: async () => ({ send: async () => ({ gpu }) }),
        close: async () => {},
      }
    },
  }
  if (cases.length === 2) cases.push({ fail: true }, { fail: true })
  const choice = await select(chromium, 'hardware', {}, attempts)
  assert(!JSON.stringify(attempts).includes(secret))
  assert(!cases.length || choice)
  return { choice, failures: attempts.map((a) => a.failure) }
}

test('a blank compositor causes one bounded retry before selection', async () => {
  assert.deepEqual(await simulate([{ visible: false }, {}]), {
    choice: 'surfaceless',
    failures: ['blank-scene', null],
  })
  assert.equal((await simulate([{}])).choice, 'angle')
})

test('a working surface cannot override software or missing CDP evidence', async () => {
  assert.deepEqual(await simulate([{ fallback: true }, { id: 0 }]), {
    choice: null,
    failures: ['adapter-rejected', 'cdp-rejected', 'launch', 'launch'],
  })
  assert.deepEqual(await simulate([{ vendor: 'google' }, { status: 'disabled_off' }]), {
    choice: null,
    failures: ['adapter-rejected', 'cdp-rejected', 'launch', 'launch'],
  })
})

test('launch errors expose only a stage and never fall back to software', async () => {
  assert.deepEqual(await simulate([{ fail: true }, { fail: true }]), {
    choice: null,
    failures: ['launch', 'launch', 'launch', 'launch'],
  })
})
