import { afterEach, expect, test, vi } from 'vitest'
import { exporter } from '../../src/ui/observatory/capture'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { activeElement: null })
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  let complete: BlobCallback | undefined
  const canvas = Object.assign(new EventTarget(), {
    width: 1280,
    height: 800,
    toBlob(done: BlobCallback) {
      complete = done
    },
  })
  const link = {
    hidden: true,
    href: '',
    removeAttribute() {
      this.href = ''
    },
  }
  const message = { textContent: '' }
  const button = { ariaBusy: 'false' }
  const tray = {
    hidden: true,
    querySelector: (s: string) => (s === 'a' ? link : s === 'span' ? message : {}),
  }
  const photo = exporter(
    canvas as unknown as HTMLCanvasElement,
    button as HTMLButtonElement,
    tray as unknown as HTMLElement,
  )
  const draw = () => {
    canvas.dispatchEvent(new Event('observatory-draw'))
    return complete!
  }
  photo.capture('hole', () => {})
  return { photo, button, link, message, create, revoke, draw }
}

const png = new Blob(['pixels'], { type: 'image/png' })

test('an immediate capture survives the first slow readback and releases its URL', () => {
  const { photo, button, link, message, revoke, draw } = setup()
  const complete = draw()
  vi.advanceTimersByTime(27000)
  expect(button.ariaBusy).toBe('true')
  expect(message.textContent).toContain('Dismiss')
  complete(png)
  expect(button.ariaBusy).toBe('false')
  expect(message.textContent).toBe('1280 × 800')
  expect(link.href).toBe('blob:test')
  expect(vi.getTimerCount()).toBe(0)
  photo.clear()
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test')
})

test('a stalled draw can be retried and an abandoned encode cannot win the retry', () => {
  const { photo, create, button, message, draw } = setup()
  vi.advanceTimersByTime(45000)
  expect(button.ariaBusy).toBe('false')
  expect(message.textContent).toContain('Try again')
  photo.capture('hole', () => {})
  const late = draw()
  vi.advanceTimersByTime(16000)
  photo.clear()
  expect(vi.getTimerCount()).toBe(0)
  photo.capture('sun', () => {})
  const current = draw()
  late(png)
  expect(create).not.toHaveBeenCalled()
  current(png)
  expect(create).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  photo.clear()
})
