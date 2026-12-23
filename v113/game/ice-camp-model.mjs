// Candidate catalog prices are tuning values for the Campaign economy.
export const campShelters = Object.freeze([
  { id: 'open-ice', label: 'Open ice', cost: 0, slots: [] },
  { id: 'tent', label: 'Tent', cost: 36, slots: ['wall', 'shelf'] },
  { id: 'ice-castle', label: 'Ice castle', cost: 120, slots: ['wall', 'shelf', 'tv', 'bench'] },
].map(Object.freeze));
export const campDecor = Object.freeze([
  { id: 'perch-print', label: 'Perch print', cost: 8, slots: ['wall'] },
  { id: 'lantern', label: 'Lantern', cost: 10, slots: ['shelf'] },
  { id: 'tv', label: 'TV', cost: 20, slots: ['tv'] },
  { id: 'thermos', label: 'Thermos', cost: 6, slots: ['shelf', 'bench'] },
].map(Object.freeze));

export function campState(profile) {
  const saved = profile?.camp ?? {};
  return {
    shelterId: saved.shelterId ?? 'open-ice',
    ownedShelters: Array.isArray(saved.ownedShelters) ? saved.ownedShelters : [],
    ownedDecor: Array.isArray(saved.ownedDecor) ? saved.ownedDecor : [],
    placements: saved.placements && typeof saved.placements === 'object' && !Array.isArray(saved.placements) ? saved.placements : {},
  };
}

export function equippedCampShelter(profile) {
  const camp = campState(profile);
  return camp.ownedShelters.includes(camp.shelterId) && campShelters.some(item =>
    item.id === camp.shelterId && item.slots.length) ? camp.shelterId : 'open-ice';
}

export function placedCampDecor(camp, shelterId) {
  const shelter = campShelters.find(item => item.id === shelterId);
  const placed = camp.placements[shelterId] ?? {};
  return (shelter?.slots ?? []).flatMap(slot => {
    const item = campDecor.find(entry => entry.id === placed[slot]);
    return item?.slots.includes(slot) && camp.ownedDecor.includes(item.id) ? [[slot, item.id]] : [];
  });
}

export function applyCampChange(profile, command) {
  const { type, shelterId, itemId, slotId, saveEpoch } = command;
  if (saveEpoch !== undefined && (profile.saveEpoch ?? null) !== saveEpoch) return { profile, status: 'stale-save' };
  const camp = campState(profile);
  const shelter = campShelters.find(item => item.id === shelterId);
  const item = campDecor.find(entry => entry.id === itemId);
  const commit = (next, status, cost = 0) => ({ status, profile: { ...profile, revision: profile.revision + 1,
    coins: profile.coins - cost, camp: next } });
  const buy = (item, key, status) => {
    if (!item) return { profile, status: 'invalid-camp-item' };
    if (item.id === 'open-ice' || camp[key].includes(item.id)) return { profile, status: 'already-owned' };
    if (!Number.isSafeInteger(profile.coins) || profile.coins < 0) return { profile, status: 'invalid-camp-item' };
    const cost = profile.cheats?.unlimited ? 0 : item.cost;
    if (profile.coins < cost) return { profile, status: 'unaffordable' };
    return commit({ ...camp, [key]: [...camp[key], item.id] }, status, cost);
  };
  if (type === 'buy-shelter') return buy(shelter, 'ownedShelters', 'shelter-bought');
  if (type === 'buy-decor') return buy(item, 'ownedDecor', 'decor-bought');
  if (type === 'equip-shelter') {
    if (!shelter) return { profile, status: 'invalid-camp-item' };
    if (shelter.id !== 'open-ice' && !camp.ownedShelters.includes(shelter.id)) return { profile, status: 'not-owned' };
    if (camp.shelterId === shelter.id) return { profile, status: 'already-equipped' };
    return commit({ ...camp, shelterId: shelter.id }, 'shelter-equipped');
  }
  if (type === 'place-decor' || type === 'remove-decor') {
    const current = campShelters.find(entry => entry.id === camp.shelterId);
    if (type === 'place-decor' && !item) return { profile, status: 'invalid-camp-item' };
    if (type === 'place-decor' && !camp.ownedDecor.includes(item.id)) return { profile, status: 'not-owned' };
    if (!current?.slots.includes(slotId) || (item && !item.slots.includes(slotId))) return { profile, status: 'incompatible-slot' };
    const placed = { ...(camp.placements[current.id] ?? {}) };
    if (type === 'remove-decor') {
      if (!Object.hasOwn(placed, slotId)) return { profile, status: 'slot-empty' };
      delete placed[slotId];
    } else {
      if (placed[slotId] === item.id) return { profile, status: 'already-placed' };
      for (const [slot, id] of Object.entries(placed)) if (id === item.id) delete placed[slot];
      placed[slotId] = item.id;
    }
    return commit({ ...camp, placements: { ...camp.placements, [current.id]: placed } },
      type === 'place-decor' ? 'decor-placed' : 'decor-removed');
  }
  return { profile, status: 'invalid-camp-item' };
}
