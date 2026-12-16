import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { env } from 'node:process'

const directories = ['/usr/lib/x86_64-linux-gnu', '/usr/local/nvidia/lib64', '/usr/lib64']
const utilities = ['/usr/bin/nvidia-smi', '/usr/local/nvidia/bin/nvidia-smi']
const libraries = {
  egl: 'libEGL_nvidia.so.0',
  glx: 'libGLX_nvidia.so.0',
  cuda: 'libcuda.so.1',
}

export function parseCard(text) {
  const match = /^(NVIDIA [a-zA-Z0-9 ._+-]{1,80}), *(\d{3,4}(?:\.\d{1,4}){1,3}), *(\d{1,7})$/.exec(
    text.trim(),
  )
  if (match) return { model: match[1], version: match[2], memoryMiB: Number(match[3]) }
}

function queryCard(smi) {
  const result = spawnSync(
    smi,
    ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader,nounits'],
    {
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: directories.join(':') },
      timeout: 2500,
      killSignal: 'SIGKILL',
      maxBuffer: 1024,
    },
  )
  if (result.status === 0) return parseCard(result.stdout)
}

// A container runtime may mount only the versioned file. Derive exactly
// one additional filename from the numeric version, without globbing.
function library(name, version) {
  const prefix = libraries[name].slice(0, -1)
  const files = [libraries[name]]
  if (version) files.push(prefix + version)
  for (const file of files) {
    for (const dir of directories) {
      const path = dir + '/' + file
      if (!existsSync(path)) continue
      const target = realpathSync(path)
      const leaf = basename(target)
      if (
        directories.includes(dirname(target)) &&
        leaf.startsWith(prefix) &&
        /^\d+(\.\d+)*$/.test(leaf.slice(prefix.length))
      )
        return target
    }
  }
}

function check(action, variables) {
  const run = spawnSync('./vkcheck', [action], {
    timeout: 2000,
    killSignal: 'SIGKILL',
    stdio: 'ignore',
    env: variables,
  })
  if (run.error?.code === 'ETIMEDOUT') return 'timeout'
  if (run.status === 0) return 'ok'
  return (
    {
      10: 'loader-unavailable',
      11: 'loader-symbols',
      12: 'instance-failed',
      13: 'enumeration-failed',
      14: 'no-device',
      15: 'multiple-devices',
      16: 'cpu',
      17: 'wrong-device',
      18: 'no-graphics-queue',
    }[run.status] ?? 'probe-failed'
  )
}

// Don't follow arbitrary host manifests, implicit layers or inherited search
// paths. Probe the host loader separately. Use the packed loader for enumeration.
export function discover(
  real,
  find = library,
  probe = check,
  exists = existsSync,
  query = queryCard,
) {
  const smi = utilities.find(exists)
  const card = real && smi ? query(smi) : undefined
  const report = {
    systemLoader: probe('system', { HOME: env.HOME }),
    bundledLoader: probe('bundle', {}),
    utility: !!smi,
    card,
    cuda: !!find('cuda', card?.version),
    installedManifest: ['/etc', '/usr/share'].some((dir) =>
      exists(dir + '/vulkan/icd.d/nvidia_icd.json'),
    ),
    drivers: [],
  }
  if (report.bundledLoader !== 'ok') return { report, failure: 'bundled-loader' }
  for (const name of real ? ['egl', 'glx'] : ['swiftshader']) {
    const path = real ? find(name, card?.version) : resolve('chrome/libvk_swiftshader.so')
    if (!path) continue
    const manifest = resolve(env.HOME, name + '.json')
    writeFileSync(
      manifest,
      JSON.stringify({
        file_format_version: '1.0.0',
        ICD: { library_path: path, api_version: '1.3.0' },
      }),
      { flag: 'wx' },
    )
    const variables = {
      HOME: env.HOME,
      PATH: '/usr/bin:/bin',
      LANG: 'C.UTF-8',
      LD_LIBRARY_PATH: resolve('lib') + ':' + directories.join(':'),
      VK_DRIVER_FILES: manifest,
      VK_ICD_FILENAMES: manifest,
      VK_LOADER_LAYERS_DISABLE: '~implicit~',
    }
    const status = probe('enumerate', variables)
    report.drivers.push({ name, status })
    if (real ? status === 'ok' : status === 'cpu') {
      report.selected = name
      const failure = !real || card ? null : smi ? 'card' : 'missing-utility'
      return { report, variables, smi, failure }
    }
  }
  const failure = report.drivers.length
    ? 'no-usable-icd'
    : report.cuda
      ? 'compute-only'
      : 'missing-icd'
  return { report, failure }
}
