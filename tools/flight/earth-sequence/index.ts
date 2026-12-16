import { openEarthRig } from '../../physics/earth-contact'
import type { OpenEarthSequence } from '../earth-link'
import { sequence } from './sequence'

export const openEarthSequence: OpenEarthSequence = sequence(openEarthRig)
