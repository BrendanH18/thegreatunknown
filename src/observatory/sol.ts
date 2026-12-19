import { Group, Vector3 } from 'three/webgpu'
import { photosphere } from '../../shaders/planet/stellar'
import { field } from '../../shaders/planet/detail'
import { orbitalDetail } from '../planet/orbitalDetail'
import { circulation, giant } from '../planet/giant'
import type { OpenInstrument } from './contracts'
import { instrument, plate } from './stellar'

const turn = 2 * Math.PI

export const open: OpenInstrument = async (context) => {
  context.check()
  const { voyage, target, proof } = context
  const { authority, sol } = voyage
  const body = sol.bodies.find((b) => b.id === target.id)
  const sun = sol.bodies.find((b) => b.id === 'sun')
  const earth = sol.bodies.find((b) => b.id === 'earth')
  if (
    proof !== null ||
    authority.mode !== 'sandbox' ||
    authority.seed !== 0 ||
    target.seed !== 0 ||
    sol.star.id !== 'sun' ||
    !body ||
    !earth ||
    sun?.kind !== 'star' ||
    body.id !== target.key
  )
    throw Error('Expected Sandbox 0 Sol')

  const scale = (body.radius / earth.radius).toFixed(1)
  if (target.key === 'sun') {
    const map = orbitalDetail(sun.id)
    const disk = photosphere(field(map))
    const surface = plate(disk.color)
    return instrument(
      context,
      {
        caption: `Filtered light · ${sun.temperature} K · ${scale} Earth diameters · 1 h/s`,
        alternateLabel: 'Corona',
        alternateCaption: 'Disc masked · enhanced streamers and prominence loops · 1 h/s',
      },
      {
        root: surface.root,
        dispose() {
          surface.dispose()
          map.dispose()
        },
        update(view) {
          disk.phase.value = (view.seconds * 3600 * sun.spinRate) % turn
          disk.mask.value = Number(view.alternate)
        },
      },
      0.85,
    )
  }
  if (target.key !== 'jupiter' || body.kind !== 'gas') throw Error('Expected Jupiter')
  const atmosphere = giant(body, context.settings.preset === 'low', sun)
  const flow = circulation(body)
  const eye = new Vector3()
  const light = new Vector3()
  // Put the body-fixed +Z pole up and express the scene in Jovian radii.
  const root = new Group()
  const roll = 0.135
  root.rotation.set(-Math.PI / 2, 0, roll, 'ZXY')
  root.add(atmosphere.root)
  return instrument(
    context,
    {
      caption: `${scale} Earth diameters · ${(turn / body.spinRate / 3600).toFixed(2)} h rotation · 10 min/s`,
      alternateLabel: 'Track storm',
      alternateCaption: `Red Spot close-up · ${Math.round((2 * flow.width * body.radius) / 1000)} km wide · winds at 6 h/s`,
    },
    {
      root,
      update(view, diameter) {
        const time = view.seconds * (view.alternate ? 21600 : 600)
        const longitude =
          flow.longitude + (view.alternate ? time * flow.drift : 0.3 - time * body.spinRate)
        // In tracking mode compensate for the storm's drift and project
        // its latitude into the rolled image before the user's pan.
        const magnification = view.alternate ? 2.6 : 1
        const offset = view.alternate ? magnification * Math.sin(flow.latitude) : 0
        root.scale.setScalar(magnification / body.radius)
        root.position.set(Math.sin(roll) * offset, -Math.cos(roll) * offset, 0)
        atmosphere.root.rotation.z = -Math.PI / 2 - longitude
        eye.set(Math.cos(longitude), Math.sin(longitude), 0).multiplyScalar(1000 * body.radius)
        light.set(Math.cos(longitude - 0.48), Math.sin(longitude - 0.48), 0.17)
        atmosphere.update(eye, light, time, diameter * magnification)
      },
      dispose: atmosphere.dispose,
    },
    1,
  )
}
