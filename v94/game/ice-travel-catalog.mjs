import lake from './lake-map-data.mjs';

export const iceRamp = Object.freeze({ x: 73, y: 287 });

export const travelVehicles = Object.freeze([
  { id: 'walk', label: 'Walk', cost: 0, fullMs: 60_000, paceMs: 120_000, turnMs: 275, color: '#64784a' },
  { id: 'snowdog', label: 'Snowdog', cost: 24, fullMs: 38_500, paceMs: 77_000, turnMs: 325, color: '#c79141' },
  { id: 'snowmobile', label: 'Snowmobile', cost: 70, fullMs: 31_500, paceMs: 63_000, turnMs: 230, color: '#b6473d' },
  { id: 'car', label: 'Small car', cost: 115, fullMs: 26_500, paceMs: 53_000, turnMs: 365, color: '#427a8c' },
  { id: 'truck', label: 'Truck', cost: 170, fullMs: 10_000, paceMs: 40_000, turnMs: 415, color: '#48655b' },
  { id: 'snow-tractor', label: 'Snow tractor', cost: 255, fullMs: 23_500, paceMs: 47_000, turnMs: 470, color: '#8f4035' },
].map(Object.freeze));

export function vehicleById(id) {
  return travelVehicles.find(vehicle => vehicle.id === id);
}

export function travelOptions(profile) {
  const owned = profile?.travel?.owned;
  return travelVehicles.filter(vehicle => vehicle.id === 'walk' || (Array.isArray(owned) && owned.includes(vehicle.id)));
}

const distanceFromRamp = cell => Math.hypot(cell.x - iceRamp.x, cell.y - iceRamp.y);
const longestDistance = Math.max(...lake.cells.map(distanceFromRamp));

// Camera compositions indexed by the game's north-up grid, with inferred shore profiles.
const approaches = {
  A2: ['headland', .22], B1: ['headland', .44], C1: ['bay', .23], D1: ['bay', .48],
  B2: ['headland', .56], C2: ['bay', .40], D2: ['bay', .70], A3: ['headland', .34],
  B3: ['open', .32], C3: ['open', .49], D3: ['open', .65], D4: ['reeds', .67],
  B4: ['reeds', .29], C4: ['open', .78], E4: ['reeds', .80], C5: ['reeds', .48],
};

export function routeFor(cell, modeId, from = iceRamp) {
  const vehicle = vehicleById(modeId);
  if (!vehicle || !cell || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return null;

  const distance = Math.hypot(cell.x - from.x, cell.y - from.y);
  const share = Math.min(1, distance / longestDistance);
  const durationMs = Math.max(6_000, Math.round(share * vehicle.fullMs));
  // Shorten the playable course while keeping the established ground and gait speed.
  const cruiseSpeed = from === iceRamp && share * vehicle.paceMs < 6_000
    ? distance / 6_000 : longestDistance / vehicle.paceMs;
  const courseDistance = cruiseSpeed * durationMs;
  const bearing = Math.atan2(cell.x - from.x, from.y - cell.y);
  const viewOffset = Math.tanh(bearing * .62 - (cell.y - 250) / 420);
  const shore = cell.x < 150 ? 'west' : cell.x >= 310 && cell.y >= 240 ? 'east' : 'open';
  const [profile, focal] = approaches[cell.id] ?? ['open', .5];
  const shoreLine = { headland: .764, bay: .735, open: .754, reeds: .764 }[profile];
  const portrait = { headland: 'shore', bay: 'basin', open: 'basin', reeds: 'reeds' }[profile];
  const rampBearing = Math.atan2(cell.x - iceRamp.x, iceRamp.y - cell.y);
  const angleOffset = Math.atan2(Math.sin(bearing - rampBearing), Math.cos(bearing - rampBearing));
  return {
    bearing,
    viewOffset,
    backdrop: '../assets/fishing/travel/shore-' + shore + '.webp',
    panorama: `../assets/fishing/travel/crossing/shore-${profile}.webp`,
    portrait: `../assets/fishing/travel/crossing/portrait-${portrait}.webp`,
    shoreLine,
    focal: Math.min(.88, Math.max(.12, focal + angleOffset * .15)),
    distance,
    durationMs,
    courseDistance,
    maxCoins: modeId === 'walk' ? 0 : Math.max(2, Math.ceil(12 * share)),
  };
}

export function formatTravelTime(durationMs) {
  const seconds = Math.ceil(durationMs / 1_000);
  if (seconds < 60) return seconds + ' sec';
  const remainder = seconds % 60;
  return Math.floor(seconds / 60) + ' min' + (remainder ? ' ' + remainder + ' sec' : '');
}
