/** Local Approach checks this ground-relative speed on every tick, in m/s. */
export const approachDriftLimit = 80
export const driftWarning = `Drift > ${approachDriftLimit} m/s`
export const driftRequired = driftWarning + ' · Rate → Zero rates'
export const surfaceReminder = 'Surface assist on · open Flights for landing controls'
