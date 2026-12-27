import { GPUFeatureName as features } from 'three/src/renderers/webgpu/utils/WebGPUConstants.js'

// Three r187 destroys internally requested devices asynchronously. Supply
// our own so a discarded document need not reach another microtask. Keep
// this listener independent of the view, including during queue retirement.
export class TerminalRelease {
  private device?: GPUDevice
  private detached = false
  departed = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('pagehide', this.hide)
  }

  private hide = (event: PageTransitionEvent) => {
    if (event.persisted) return
    this.departed = true
    this.release()
  }

  check() {
    if (this.departed) throw new DOMException('Document departed', 'AbortError')
  }

  async request(gpu: GPU) {
    // Match the r187 non-XR adapter and feature policy. A refusal selects
    // WebGL directly, never a second attempt to acquire a device.
    // A busy GPU process can leave either request pending across tabs.
    // Bound acquisition only. The actual flight has its own lifetime.
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), 8000)
    })
    try {
      const adapter = await Promise.race([
        gpu.requestAdapter({
          featureLevel: 'compatibility',
          xrCompatible: false,
        } as GPURequestAdapterOptions),
        timeout,
      ])
      if (adapter && !this.departed) {
        // The pinned renderer knows newer features than lib.dom. Ask
        // only for names actually advertised by this adapter.
        const requiredFeatures = Object.values(features).filter((name) =>
          adapter.features.has(name),
        ) as GPUFeatureName[]
        const requested = adapter.requestDevice({ requiredFeatures })
        const device = await Promise.race([requested, timeout])
        if (!device) {
          // A late device has never owned the canvas. Leave the WebGL
          // surface alone and retire only the resource we requested.
          void requested.then(
            (late) => late.destroy(),
            () => {},
          )
          return undefined
        }
        this.device = device
      }
    } catch {
      return undefined
    } finally {
      clearTimeout(timer!)
    }
    if (this.departed) this.release()
    return this.device
  }

  unconfigure() {
    if (this.detached || !this.device) return
    this.detached = true
    // Renderer.getContext() can configure an as-yet unused surface.
    const context = this.canvas.getContext('webgpu') as GPUCanvasContext | null
    if (
      context &&
      (!context.getConfiguration || context.getConfiguration()?.device === this.device)
    ) {
      context.unconfigure()
      this.canvas.width = this.canvas.height = 0
    }
  }

  release = () => {
    window.removeEventListener('pagehide', this.hide)
    const device = this.device
    if (!device) return
    try {
      this.unconfigure()
    } finally {
      delete this.device
      device.destroy()
    }
  }
}
