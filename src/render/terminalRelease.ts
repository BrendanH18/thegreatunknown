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
    try {
      const adapter = await gpu.requestAdapter({
        featureLevel: 'compatibility',
        xrCompatible: false,
      } as GPURequestAdapterOptions)
      if (adapter && !this.departed) {
        // The pinned renderer knows newer features than lib.dom. Ask
        // only for names actually advertised by this adapter.
        const requiredFeatures = Object.values(features).filter((name) =>
          adapter.features.has(name),
        ) as GPUFeatureName[]
        this.device = await adapter.requestDevice({ requiredFeatures })
      }
    } catch {
      return undefined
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
