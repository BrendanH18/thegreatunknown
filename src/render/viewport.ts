import {
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  Vector3,
} from 'three/webgpu'
import { materialColor, materialOpacity, uniform, uv, vec3 } from 'three/tsl'
import { bodyRotation, relativeState } from '../core'
import type { Body, CameraPose, Frame, Session, WorldFactory, WorldVisual } from '../core/contracts'

function smooth(low: number, high: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

// Fade a shaded disc over the detailed visual. Its plane is perpendicular
// to the sightline, so even off axis the tangent cone projects correctly.
// Let the opaque interior cover the sphere before dropping the detail draw.
function disc({ color, radius, parentId }: Body) {
  const light = uniform(new Vector3())
  const phase = uniform(0)
  const material = new MeshBasicNodeMaterial({
    color,
    transparent: true,
    depthWrite: false,
  })
  const p = uv().sub(0.5).mul(3)
  const r = p.length()
  const normal = vec3(p, p.dot(p).oneMinus().max(0).sqrt())
  const shade = normal.dot(light).max(0).oneMinus().mul(phase).oneMinus()
  material.colorNode = materialColor.mul(shade)
  material.opacityNode = materialOpacity.mul(
    r.smoothstep(1, r.fwidth().mul(0.65).max(0.001).add(1)).oneMinus(),
  )
  const mesh = new Mesh(new PlaneGeometry(3, 3), material)
  const inverse = new Quaternion()
  return {
    mesh,
    place(offset: Vector3, sun: Vector3, pixels: number, fade: number, focal: number) {
      const distance = offset.length()
      const depth = distance - radius
      mesh.position.copy(offset).multiplyScalar(depth / distance)
      mesh.lookAt(0, 0, 0)
      light.value.copy(sun).applyQuaternion(inverse.copy(mesh.quaternion).invert())
      const resolved = smooth(0, 2.5, pixels)
      phase.value = parentId === null ? 0 : 0.96 * resolved
      material.opacity = fade * (0.22 + 0.78 * resolved)
      // A visibility aid below ~2 px. Only the unresolved point is enlarged.
      const size = pixels + 1.1 * Math.max(0, 1 - pixels / 2.2) ** 2
      mesh.scale.setScalar((depth * size) / focal)
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

interface Entry {
  id: string
  detail?: WorldVisual<Object3D>
  point?: ReturnType<typeof disc>
}

function release(entry: Entry) {
  entry.point?.dispose()
  entry.detail?.root.removeFromParent()
  entry.detail?.dispose()
}

export function createViewport(
  scene: Scene,
  camera: PerspectiveCamera,
  factory: WorldFactory<Object3D>,
) {
  const entries: Entry[] = []
  const zero = new Vector3()
  const origin = {
    id: 'origin',
    parent: null as Frame | null,
    position: new Vector3(),
    velocity: zero,
  }
  const eye = { id: 'eye', parent: origin, position: new Vector3(), velocity: zero }
  const offset = new Vector3()
  const sun = new Vector3()
  const relative = { position: offset, velocity: new Vector3() }
  const lighting = { position: sun, velocity: new Vector3() }
  const local = new Vector3()
  const spin = { x: 0, y: 0, z: 0, w: 1 }
  const inverse = new Quaternion()
  let frameId: string | undefined
  let rebases = 0
  let details = 0
  let points = 0

  function update(session: Session, pose: CameraPose, height: number) {
    const { sources, time } = session.flight
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
    }
    camera.quaternion.copy(pose.attitude)
    const focal = (height / 2) * camera.projectionMatrix.elements[5]
    if (frameId !== pose.frame.id || origin.position.distanceToSquared(pose.position) >= 1e6) {
      frameId = pose.frame.id
      origin.position.copy(pose.position)
      rebases++
    }
    // Represent the residual as its own edge so W1 compensates even
    // across a change of common ancestor. Never retain a borrowed tree.
    eye.position.subVectors(pose.position, origin.position)
    origin.parent = pose.frame
    details = points = 0
    try {
      while (entries.length > sources.length) release(entries.pop()!)
      for (let i = 0; i < sources.length; i++) {
        const { body, frame } = sources[i]!
        let entry = entries[i]
        if (entry?.id !== body.id) {
          if (entry) release(entry)
          entry = entries[i] = { id: body.id }
        }
        relativeState(frame, eye, relative)
        const distance = offset.length()
        const pixels =
          distance <= body.radius
            ? Infinity
            : (focal * body.radius) / Math.sqrt(distance ** 2 - body.radius ** 2)
        const blend = 1 - smooth(3, 10, pixels)
        if (body.parentId === null) sun.set(0, 0, 1)
        else {
          relativeState(sources[0]!.frame, frame, lighting)
          sun.normalize()
        }
        if (blend > 0) {
          if (!entry.point) {
            entry.point = disc(body)
            scene.add(entry.point.mesh)
          }
          entry.point.place(offset, sun, pixels, blend, focal)
          points++
        }
        if (entry.point) entry.point.mesh.visible = blend > 0
        if (blend < 1) {
          if (!entry.detail) {
            entry.detail = factory(body, session.settings)
            scene.add(entry.detail.root)
          }
          const { root } = entry.detail
          root.position.copy(offset)
          bodyRotation(body, time, spin)
          root.quaternion.copy(spin)
          inverse.copy(root.quaternion).invert()
          local.copy(offset).negate().applyQuaternion(inverse)
          entry.detail.update(local, sun.applyQuaternion(inverse), time)
          details++
        }
        if (entry.detail) entry.detail.root.visible = blend < 1
      }
    } finally {
      origin.parent = null
    }
  }
  return {
    update,
    stats: () => ({ rebases, details, points }),
    dispose() {
      while (entries.length) release(entries.pop()!)
    },
  }
}
