import { preview } from 'vite'

// Correct WebGPU pixels on a CPU need Vulkan as well as ANGLE on SwiftShader.
export const softwareGpu = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]

export const isolatedPreview = (outDir: string, port: number) =>
  preview({
    configFile: false,
    build: { outDir },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
