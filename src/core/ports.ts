import type { DockReading, PortId, PortPose, ShipLog } from './contracts'

export const portNames: Readonly<Record<PortId, string>> = {
  earth: 'Meridian',
  moon: 'Far Lantern',
  mars: 'Aster Vale',
  jupiter: 'Stormwatch',
  saturn: 'Shepherd',
}
export const portIds = Object.keys(portNames) as PortId[]
/** Stormwatch's outbound assist. Metres above Jupiter and kg paid to the tug. */
export const highOrbitAltitude = 6_000_000_000
export const highOrbitFeeKg = 500
export const finishes = ['ivory', 'cobalt', 'vermilion', 'graphite'] as const
export const payloads = ['standard', 'spectrometer', 'relay'] as const

export function emptyShipLog(): ShipLog {
  return { outfit: { finish: 'ivory', payload: 'standard' }, berth: null, calls: [] }
}

/** Metres from the origin of the station's receiving collar. */
export const collarOffset = 8.4
// Protective cylinder in port coordinates, including a swept ship.
export const stationFenderRadius = 66
export const stationFenderBack = -54
export const stagingRange = 160
export const pilotRange = 1000
export const stationRange = 30_000
// Emergency supply level in kg, about 20 m/s on the stock translation jets.
export const dockingFuel = 40

export function portPose(): PortPose {
  return {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    attitude: { x: 0, y: 0, z: 0, w: 1 },
    spin: { x: 0, y: 0, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    out: { x: 0, y: 0, z: 1 },
  }
}

export function dockReading(): DockReading {
  return {
    range: 0,
    rangeRate: 0,
    gap: 0,
    right: 0,
    up: 0,
    closing: 0,
    across: 0,
    vertical: 0,
    drift: 0,
    offset: 0,
    angle: 0,
    spin: 0,
    aligned: false,
    ready: false,
    warning: '',
  }
}
