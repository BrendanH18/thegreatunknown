// Installed only by the external endurance test. Never hold a context,
// canvas or allocation alive for measurement. A lost context releases
// everything still in its ledger, even without individual delete calls.
export function probe() {
  const objects = new WeakSet<object>()
  const live: Record<string, number> = {}
  const contexts = new WeakMap<WebGL2RenderingContext, Record<string, number>>()
  const counts = { opened: 0, lost: 0, interrupted: false, live }
  const refs: WeakRef<WebGL2RenderingContext>[] = []
  Object.assign(window, {
    endurance: counts,
    reachable: () => refs.filter((ref) => ref.deref()).length,
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) counts.interrupted = true
  })
  const prototype = WebGL2RenderingContext.prototype
  for (const name of [
    'Buffer',
    'Framebuffer',
    'Program',
    'Query',
    'Renderbuffer',
    'Sampler',
    'Shader',
    'Texture',
    'VertexArray',
  ]) {
    live[name] = 0
    for (const action of ['create', 'delete']) {
      const key = action + name
      const original = Reflect.get(prototype, key) as (arg?: unknown) => object | null | void
      Reflect.set(prototype, key, function (this: WebGL2RenderingContext, ...args: [object?]) {
        const result = original.apply(this, args)
        let record = contexts.get(this)
        if (!record) {
          counts.opened++
          refs.push(new WeakRef(this))
          record = {}
          contexts.set(this, record)
          this.canvas.addEventListener(
            'webglcontextlost',
            () => {
              counts.lost++
              if (this.canvas === document.querySelector('#space')) counts.interrupted = true
              for (const [kind, n] of Object.entries(record!)) live[kind] = live[kind]! - n
            },
            { once: true },
          )
        }
        if (result && action === 'create') {
          objects.add(result)
          record[name] = (record[name] ?? 0) + 1
          live[name] = live[name]! + 1
        } else if (action === 'delete' && args[0] && objects.delete(args[0])) {
          record[name] = record[name]! - 1
          live[name] = live[name]! - 1
        }
        return result
      })
    }
  }
}

export function observe() {
  const { endurance, reachable } = window as Window & {
    reachable?: () => number
    endurance?: { opened: number; lost: number; live: Record<string, number>; interrupted: boolean }
  }
  const canvas = document.querySelector<HTMLCanvasElement>('#space')!
  return {
    gl: endurance,
    reachableContexts: reachable?.(),
    width: canvas.width,
    height: canvas.height,
    canvases: document.querySelectorAll('canvas').length,
    elements: document.getElementsByTagName('*').length,
    dialogs: document.querySelectorAll('dialog[open]').length,
    camera: document.querySelector('.cycleView span')?.textContent,
    rate: document.querySelector('.factor')?.textContent,
    scene: (performance.getEntriesByName('scene-budget').at(-1) as PerformanceMark)?.detail,
  }
}
