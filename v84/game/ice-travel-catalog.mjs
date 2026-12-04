import lake from './lake-map-data.mjs';

export const iceRamp = Object.freeze({ x: 73, y: 287 });

export const travelVehicles = Object.freeze([
  { id: 'walk', label: 'Walk', cost: 0, fullMs: 120_000, turnMs: 275, color: '#64784a' },
  { id: 'snowdog', label: 'Snowdog', cost: 24, fullMs: 77_000, turnMs: 325, color: '#c79141' },
  { id: 'snowmobile', label: 'Snowmobile', cost: 70, fullMs: 63_000, turnMs: 230, color: '#b6473d' },
  { id: 'car', label: 'Small car', cost: 115, fullMs: 53_000, turnMs: 365, color: '#427a8c' },
  { id: 'truck', label: 'Truck', cost: 170, fullMs: 40_000, turnMs: 415, color: '#48655b' },
  { id: 'snow-tractor', label: 'Snow tractor', cost: 255, fullMs: 47_000, turnMs: 470, color: '#8f4035' },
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

export function routeFor(cell, modeId) {
  const vehicle = vehicleById(modeId);
  if (!vehicle || !cell || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return null;

  const distance = distanceFromRamp(cell);
  const share = Math.min(1, distance / longestDistance);
  const bearing = Math.atan2(cell.x - iceRamp.x, iceRamp.y - cell.y);
  const viewOffset = Math.tanh(bearing * .62 - (cell.y - 250) / 420);
  const shore = cell.x < 150 ? 'west' : cell.x >= 310 && cell.y >= 240 ? 'east' : 'open';
  return {
    bearing,
    viewOffset,
    backdrop: '../assets/fishing/travel/shore-' + shore + '.webp',
    distance,
    durationMs: Math.max(6_000, Math.round(share * vehicle.fullMs)),
    maxCoins: modeId === 'walk' ? 0 : Math.max(2, Math.ceil(12 * share)),
  };
}

export function formatTravelTime(durationMs) {
  const seconds = Math.ceil(durationMs / 1_000);
  if (seconds < 60) return seconds + ' sec';
  const remainder = seconds % 60;
  return Math.floor(seconds / 60) + ' min' + (remainder ? ' ' + remainder + ' sec' : '');
}
