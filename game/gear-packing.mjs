const footprints = { auger: [3, 1], line: [2, 1], hook: [1, 1], bait: [1, 1], sonar: [2, 2], camera: [2, 1] };

export function createGearPacking(owned, catalog) {
  const items = catalog.filter(({ id, category }) => owned.includes(id) && Object.hasOwn(footprints, category))
    .map(({ id, category }) => {
      const [width, height] = footprints[category];
      return { id, width, height };
    });
  if (!items.length) return undefined;
  const columns = items.length <= 3 ? 4 : items.length <= 7 ? 5 : 6;
  // Size each case from a layout that fits. Keep the solution out of the tray.
  let used = 0;
  let shelf = 0;
  let rows = 0;
  for (const { width, height } of [...items].sort((a, b) => b.height - a.height || b.width - a.width)) {
    if (used + width > columns) {
      rows += shelf;
      used = 0;
      shelf = 0;
    }
    used += width;
    shelf = Math.max(shelf, height);
  }
  return { items, columns, rows: Math.max(3, rows + shelf), placements: {} };
}

export function pendingGearPacking(profile) {
  const packing = profile.dayRecap?.packing;
  return packing?.finished ? undefined : packing;
}

export function gearFootprint(item, rotated) {
  const { width, height } = item;
  return rotated ? { width: height, height: width } : { width, height };
}

export function gearFits(packing, item, { x, y, rotated }) {
  const { width, height } = gearFootprint(item, rotated);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0
    || x + width > packing.columns || y + height > packing.rows) return false;
  return !packing.items.some(other => {
    if (other.id === item.id) return false;
    const spot = packing.placements[other.id];
    if (!spot) return false;
    const size = gearFootprint(other, spot.rotated);
    return x < spot.x + size.width && x + width > spot.x && y < spot.y + size.height && y + height > spot.y;
  });
}

export function updateGearPacking(profile, { dayId, action, itemId, x, y, rotated }) {
  const recap = profile.dayRecap;
  if (!recap || recap.id !== dayId) return { profile, status: 'stale-day' };
  const packing = pendingGearPacking(profile);
  if (!packing) return { profile, status: recap.packing?.finished ? 'packing-finished' : 'stale-day' };

  const save = (next, status, extra) => ({
    profile: { ...profile, ...extra, revision: profile.revision + 1, dayRecap: { ...recap, packing: next } }, status,
  });
  if (action === 'finish') {
    if (!packing.items.every(({ id }) => Object.hasOwn(packing.placements, id))) return { profile, status: 'packing-incomplete' };
    return save({ ...packing, finished: true }, 'packing-finished', { packedGear: { ...packing, dayId } });
  }
  if (action === 'reset') return save({ ...packing, placements: {} }, 'packing-updated');
  const item = packing.items.find(({ id }) => id === itemId);
  if (!item) return { profile, status: 'invalid' };

  const placements = { ...packing.placements };
  if (action === 'remove') delete placements[item.id];
  else if (action === 'place') {
    const spot = { x, y, rotated: rotated === true };
    if (!gearFits(packing, item, spot)) return { profile, status: 'packing-no-fit' };
    placements[item.id] = spot;
  } else return { profile, status: 'invalid' };
  return save({ ...packing, placements }, 'packing-updated');
}
