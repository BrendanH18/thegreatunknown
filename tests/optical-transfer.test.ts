import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { lensTable } from '../tools/landing-build.ts'
import { mimeType } from '../tools/host-build.ts'

test('the deployable telescope uses the reviewed optical transfer, never arbitrary tables', () => {
  const { source, fileName, url } = lensTable()
  expect(url).toBe('/' + fileName)
  expect(mimeType(url)).toBe('application/octet-stream')
  expect(source.byteLength).toBe(2048 * 258 * 4)
  expect(createHash('sha256').update(source).digest('hex')).toBe(
    '2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6',
  )
  expect(() => mimeType('/other.r32f')).toThrow('Unexpected asset')
})
