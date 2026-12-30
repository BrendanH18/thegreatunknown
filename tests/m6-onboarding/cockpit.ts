import { Box3, MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { cockpitFrame } from '../../src/render/cockpit'
import { instruments } from '../../src/render/instruments'

// DOM rectangles cannot tell us when a message covers the physical display.
// Project its actual face, which follows the camera and compensates for FOV.
export function instrumentFace(width: number, height: number) {
  const material = new MeshBasicNodeMaterial()
  const display = instruments()
  const seat = cockpitFrame(material, display)
  try {
    const camera = new PerspectiveCamera(51, width / height)
    seat.update(camera.quaternion, camera, new Vector3(0, -1, 0), height)
    seat.root.updateMatrixWorld()
    const vertices = display.mesh.geometry.getAttribute('position')
    const box = new Box3()
    const point = new Vector3()
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(display.mesh.matrixWorld).project(camera)
      box.expandByPoint(point)
    }
    return {
      left: (1 + box.min.x) / 2,
      right: (1 + box.max.x) / 2,
      top: (1 - box.max.y) / 2,
      bottom: (1 - box.min.y) / 2,
    }
  } finally {
    seat.dispose()
    material.dispose()
  }
}
