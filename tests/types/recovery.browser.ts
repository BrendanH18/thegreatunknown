import type { CreateFlightArchive, RecoverableArchive } from '../../src/core/contracts'
import { createFlightArchive } from '../../src/game'

const original: CreateFlightArchive = createFlightArchive
const extended: RecoverableArchive = createFlightArchive()
declare const signal: AbortSignal
void original().inspect('sol', signal)
void extended.prepareRecovery('sol', signal)
void extended.exportPreserved('sandbox', 'fingerprint', signal)
// @ts-expect-error Explicit extended capability required.
void original().prepareRecovery('sol', signal)
