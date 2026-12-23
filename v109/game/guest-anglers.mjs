import lakeMap from './lake-map-data.mjs';

// A day stores this choice once. Hashing its ID keeps the private roster
// deterministic while the profile transaction serializes concurrent starts.
function hash(value) {
  let result = 2166136261;
  for (const character of value) result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  return result >>> 0;
}
const quality = (cell, speciesId) => 1 + (cell.weightBonus?.[speciesId] ?? 0)
  + (speciesId === 'walleye' && cell.habitat === 'Reef edge' ? 7 : 0);
export function chooseGuest(dayId, speciesId, eligible) {
  if (!eligible || hash(`${dayId}:visit`) % 4 === 0) return null;
  // Keep both teaching spots free throughout the day.
  const cells = lakeMap.cells.filter(cell => cell.area !== 'starter-shore');
  const weights = cells.map(cell => quality(cell, speciesId) ** 2);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = hash(`${dayId}:spot`) % total;
  const cell = cells.find((_, index) => (roll -= weights[index]) < 0);
  return { cellId: cell.id, speciesId: speciesId ?? null };
}

export function guestAlternative(day, hasAccess) {
  const occupied = lakeMap.cells.find(cell => cell.id === day.guest?.cellId);
  if (!occupied) return null;
  const remaining = day.allowance - day.opened.length;
  return lakeMap.cells.filter(cell => cell.id !== occupied.id && hasAccess(cell.area)
    && (day.opened.includes(cell.id) ? day.rosters?.[cell.id]?.length > 0 : remaining > 0))
    .sort((a, b) => quality(b, day.guest.speciesId) - quality(a, day.guest.speciesId)
      || Math.hypot(a.x - occupied.x, a.y - occupied.y) - Math.hypot(b.x - occupied.x, b.y - occupied.y))[0] ?? null;
}
