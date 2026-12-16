import { contactSetting, openEarthSequence as ordinary } from '../../physics/contact-library/entry'
import { prepareAir } from '../../physics/air-resume'
import { createRelease } from '../earth-transfer'

export { contactSetting }
export const openEarthSequence = createRelease(prepareAir)
if (openEarthSequence === ordinary) throw Error('Missing flight handover')
