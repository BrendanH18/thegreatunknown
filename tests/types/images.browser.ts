import type { Object3D, Texture } from 'three/webgpu'
import type {
  Action,
  MapDecoder,
  MappedWorldFactory,
  PackedImage,
  WorldFactory,
} from '../../src/core/contracts'
import type { Source } from '../../src/render/uploads/transfer'
import type { createWorldFactory } from '../../src/planet'

type Assert<T extends true> = T
type Mapped = MappedWorldFactory<Object3D, Texture>
export type ImageChecks = [
  Assert<Source extends PackedImage ? true : false>,
  Assert<PackedImage extends Source ? true : false>,
  Assert<Mapped extends WorldFactory<Object3D> ? true : false>,
  Assert<ReturnType<typeof createWorldFactory> extends Mapped ? true : false>,
  Assert<{ type: 'frameTarget' } extends Action ? true : false>,
]

declare const decoder: MapDecoder
declare const image: PackedImage
// @ts-expect-error Decoding an arbitrary URL is outside the application inventory.
void decoder.decode('/private/secret', new AbortController().signal)
// @ts-expect-error An image request needs a cancellation signal.
void decoder.decode('day-4096')
// @ts-expect-error The upload queue cannot remove a level from a borrowed chain.
image.levels.pop()
