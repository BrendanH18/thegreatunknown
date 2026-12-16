import type { Texture, Object3D } from 'three/webgpu'
import type {
  Body,
  EarthMaps,
  JobPool,
  MappedWorldFactory,
  Random,
  Settings,
  WorldFactory,
} from '../../src/core/contracts'
import { createWorldFactory } from '../../src/planet'

declare const jobs: JobPool, random: Random, earth: Body, settings: Settings
declare const maps: EarthMaps<Texture>
const factory = createWorldFactory(jobs, random)
const legacy: WorldFactory<Object3D> = factory
legacy(earth, settings)
factory(earth, settings, Promise.resolve(maps))
// @ts-expect-error All three textures must be supplied together.
factory(earth, settings, Promise.resolve({ day: maps.day, lights: maps.lights }))
// @ts-expect-error The transfer owner supplies a promise, never a bare set.
factory(earth, settings, maps)
export const mapped: MappedWorldFactory<Object3D, Texture> = factory
