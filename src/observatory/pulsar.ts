import { lighthouse } from '../../shaders/planet/pulsar'
import { targets, type OpenInstrument } from './contracts'
import { instrument, plate } from './stellar'

const turn = Math.PI * 2
const period = 16
const inclination = 0.59

export const open: OpenInstrument = async (context) => {
  context.check()
  const { proof, target, voyage } = context
  if (
    target.key !== 'pulsar' ||
    target.id !== targets[2].id ||
    voyage.authority.mode !== 'sandbox' ||
    voyage.authority.seed !== target.seed ||
    !proof ||
    !('route' in proof) ||
    proof.row.id !== target.id ||
    proof.row.kind !== 'primary' ||
    proof.row.seed !== target.seed ||
    proof.row.mode !== 'sandbox' ||
    proof.time !== 0 ||
    proof.display !== 'refused' ||
    proof.progression ||
    proof.arrival ||
    proof.route.arrival ||
    !proof.route.blocked ||
    proof.route.observation
  )
    throw Error('Expected a refused remote pulsar record')
  const { system, profile } = proof.route
  const body = system.bodies[0]
  const beam = profile.beam
  if (
    system.star.id !== target.id ||
    system.star.spectralClass !== 'Pulsar' ||
    body?.kind !== 'neutron-star' ||
    body.id !== target.id ||
    !beam ||
    !(
      body.spinRate > 0 &&
      beam.tilt < Math.PI / 2 &&
      beam.halfAngle > 0 &&
      beam.tilt - beam.halfAngle > inclination
    )
  )
    throw Error('Missing beam geometry')

  const model = lighthouse(beam.halfAngle, inclination)
  const tilt = Math.sin(beam.tilt)
  const pole = Math.cos(beam.tilt)
  const ms = ((1000 * turn) / body.spinRate).toFixed(1)
  const speed = `${ms} ms per turn · shown in ${period} s · arrival refused`
  return instrument(
    context,
    {
      caption: `${body.radius / 1000} km radius · ${speed}`,
      alternateLabel: 'Highlight field lines',
      alternateCaption: `Dipole sketch · ${((beam.tilt * 360) / turn).toFixed(1)}° tilt · ${speed}`,
    },
    {
      ...plate(model.color),
      update(view) {
        const a = turn * ((view.seconds % period) / period) + 0.73
        model.phase.value = a
        const y = tilt * Math.sin(a)
        model.axis.value.set(
          tilt * Math.cos(a),
          y * Math.cos(inclination) + pole * Math.sin(inclination),
          pole * Math.cos(inclination) - y * Math.sin(inclination),
        )
        model.field.value = Number(view.alternate)
      },
    },
    1.08,
  )
}
