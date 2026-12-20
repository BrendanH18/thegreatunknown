// The worker must actually see and update the page's shared memory.
export async function roundTrip() {
  const code =
    'onmessage = ({data}) => { Atomics.add(data, 0, 1); postMessage(crossOriginIsolated) }'
  const source = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  const worker = new Worker(source)
  try {
    const shared = new Int32Array(new SharedArrayBuffer(4))
    Atomics.store(shared, 0, 41)
    const isolated = await new Promise<boolean>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Worker timeout')), 5000)
      worker.onerror = (event) => reject(new Error(event.message))
      worker.onmessage = (event) => {
        clearTimeout(timer)
        resolve(event.data)
      }
      worker.postMessage(shared)
    })
    return { page: crossOriginIsolated, worker: isolated, value: Atomics.load(shared, 0) }
  } finally {
    worker.terminate()
    URL.revokeObjectURL(source)
  }
}
