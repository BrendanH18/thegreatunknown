import {
  Mesh,
  MeshBasicNodeMaterial,
  SphereGeometry,
  Vector3,
  Group,
  type Texture,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import { earth, limb } from '../../shaders/planet/earth'
import type { Body, EarthMaps, WorldVisual } from '../core/contracts'

// The W5 factory accepts only complete 4096/8192 chains. Keep these
// temporary 1024/512 mip tails private, using the same projection and light.
export function previewEarth(body: Body, maps: Promise<EarthMaps<Texture>>): WorldVisual<Group> {
  const root = new Group()
  const geometry = new SphereGeometry(1, 128, 64)
  const eye = uniform(new Vector3(2, 0, 0)),
    sun = uniform(new Vector3(1, 0, 0))
  const top = body.atmosphere?.top ?? 90000
  const sky = new Mesh(geometry, limb(eye, sun, body.radius, top))
  const globe = new Mesh(geometry, new MeshBasicNodeMaterial({ color: body.color }))
  globe.scale.setScalar(body.radius)
  sky.scale.setScalar(body.radius + top)
  root.add(globe, sky)
  let status = 'loading'
  void maps
    .then(({ day, lights, cloud }) => {
      if (status === 'disposed') return
      const material = earth(eye, sun, body.radius, day, lights, cloud)
      globe.material.dispose()
      globe.material = material
      status = 'ready'
    })
    .catch(() => {
      if (status !== 'disposed') status = 'failed'
    })
  return {
    root,
    stats: () => ({ status }),
    update(camera, direction) {
      eye.value.copy(camera).multiplyScalar(1 / body.radius)
      sun.value.copy(direction).normalize()
    },
    dispose() {
      status = 'disposed'
      globe.material.dispose()
      sky.material.dispose()
      geometry.dispose()
      root.clear()
    },
  }
}
