import { anglerSkillLimits, campaignGoals, campaignSpecimen, createCampaignRoster, lakes } from './rules.mjs?v=v102';
import lakeMap from './lake-map-data.mjs';
import { augers, starterAuger, drillPracticeMilestones } from './drilling.mjs';
import { createSaveId } from './save-id.mjs';
import { vehicleById, routeFor } from './ice-travel-catalog.mjs?v=hole-travel';
import { applyCampChange, campState, campShelters } from './ice-camp-model.mjs';
import { applyTentAction } from './tent-puzzle.mjs?v=walking-encounters';
import { createGearPacking, pendingGearPacking, updateGearPacking } from './gear-packing.mjs';
export { anglerSkillLimits, anglerSkills } from './rules.mjs?v=v102';

// Private VPN previews can run over HTTP, where randomUUID is unavailable.
export function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const speciesIds = new Set(lakes['mille-lacs'].fish.map(fish => fish.id));
export const shopItems = [
  { id: 'starter-line', category: 'line', name: 'Starter line', cost: 0, effect: '8 lb line. Adds 100 ms to set the hook with Jig.', strength: 8, lure: 'jig', windowMs: 100 },
  { id: 'stronger-line', category: 'line', name: 'Stronger line', cost: 10, level: 2, effect: '12 lb line. Fish take less line when they run.', strength: 12 },
  { id: 'starter-hook', category: 'hook', name: 'Standard hooks', cost: 0, effect: 'Standard hook timing with any lure.' },
  { id: 'finesse-hook', category: 'hook', name: 'Fine-wire jig setup', cost: 15, level: 2, effect: 'Adds 200 ms to set the hook with Jig. Standard timing with other lures.', lure: 'jig', windowMs: 200, targetDiameter: 56 },
  { id: 'octopus-hook', category: 'hook', name: 'Octopus hook', cost: 15, level: 2, effect: 'Get an extra 200 ms to set the hook with Minnow or Hot dog. Jig and Spoon keep their standard timing.', lure: 'minnow', windowMs: 200 },
  { id: 'line-control', category: 'training', name: 'Line Control', cost: 20, effect: 'Adds 350 ms to set the hook with any lure.', rank: 1 },
  { id: 'starter-license', category: 'license', name: 'Mille Lacs permit', cost: 0, effect: 'Free game access to every fishing spot on Mille Lacs.', area: 'starter-shore' },
  { id: 'pro-line', category: 'line', name: 'Pro line', cost: 100, level: 10, effect: '18 lb line. Fish take even less line when they run.', strength: 18 },
  { id: 'pro-hook', category: 'hook', name: 'Pro jig setup', cost: 80, level: 10, effect: 'Adds 400 ms to set the hook with Jig. Standard timing with other lures.', lure: 'jig', windowMs: 400, targetDiameter: 68 },
  { id: 'waxworm-bait', category: 'bait', name: 'Waxworm bait', cost: 15, level: 2, effect: 'Carry with Jig for 150 ms more to set the hook.', lure: 'jig', windowMs: 150 },
  ...augers.map(auger => ({ ...auger, category: 'auger' })),
  { id: 'fish-finder', category: 'sonar', name: 'Fish finder', cost: 25, level: 2, effect: 'Scan an open hole for fish returns before you fish.' },
  { id: 'underwater-camera', category: 'camera', name: 'Underwater camera', cost: 80, level: 4, effect: 'Look below an open hole before you fish.' },
  { id: 'live-minnow', category: 'bait', name: 'Hot dog', cost: 100, effect: 'Replaces Minnow on your rod and tip-up. Attracts pike and muskie and gives you 250 ms more to set the hook.', lure: 'hotdog', windowMs: 250 },
];

// XP is a projection of the existing, once-only Campaign payout ledger. Spending
// coins never spends XP, and old saves require no new award or replay marker.
export const campaignXpLevels = [0, 10, 40, 90, 160, 260, 400, 600, 850, 1200];
export const campaignSkillCap = 100;
export const campaignSkills = { lure: 'Lure Work', control: 'Line Control', drilling: 'Drilling' };
const legacyTechniques = {
  'line-control-1': ['control', 1],
  'line-control-2': ['control', 2],
  'lure-work-1': ['lure', 1],
  'lure-work-2': ['lure', 2],
  'drilling-1': ['drilling', 1],
};

export function campaignSkillRanks(profile) {
  const ranks = { lure: 0, control: 0, drilling: 0 };
  if (profile?.skillRanks) {
    for (const id of Object.keys(ranks)) {
      const rank = profile.skillRanks[id];
      if (Number.isSafeInteger(rank)) ranks[id] = Math.max(0, Math.min(campaignSkillCap, rank));
    }
    return ranks;
  }
  for (const id of new Set(Array.isArray(profile?.techniques) ? profile.techniques : [])) {
    const technique = Object.hasOwn(legacyTechniques, id) && legacyTechniques[id];
    if (technique) ranks[technique[0]] += technique[1];
  }
  return ranks;
}

export function campaignProgress(profile) {
  const xp = Object.values(profile?.awards ?? {}).reduce((sum, value) => sum + (Number.isSafeInteger(value) && value > 0 ? value : 0), 0);
  const level = campaignXpLevels.filter(required => xp >= required).length;
  const spent = Object.values(campaignSkillRanks(profile)).reduce((sum, rank) => sum + rank, 0);
  const earned = level - 1 + Math.floor(Math.max(0, xp - campaignXpLevels.at(-1)) / 100);
  return { xp, level, earned, points: Math.max(0, earned - spent), spent, nextXp: campaignXpLevels[level] ?? null };
}

function legacyAngler(profile) {
  const { control, lure } = campaignSkillRanks(profile);
  const { earned, spent } = campaignProgress(profile);
  // Catch receipts already carry one point each. Save only the difference
  // needed to preserve the old XP bank and refund ranks with no new equivalent.
  return {
    bonus: Math.max(0, Math.max(earned, spent) - campaignMilestone(profile).catches),
    ranks: { line: control, rhythm: 0, hook: lure },
  };
}

export function anglerSkillRanks(profile) {
  const ranks = (profile?.angler ?? legacyAngler(profile)).ranks;
  return Object.fromEntries(Object.entries(anglerSkillLimits).map(([id, limit]) => {
    const value = ranks?.[id];
    return [id, Number.isSafeInteger(value) ? Math.max(0, Math.min(limit, value)) : 0];
  }));
}

export function anglerProgress(profile) {
  const { bonus } = profile?.angler ?? legacyAngler(profile);
  const earned = campaignMilestone(profile).catches + (Number.isSafeInteger(bonus) && bonus > 0 ? bonus : 0);
  const spent = Object.values(anglerSkillRanks(profile)).reduce((sum, rank) => sum + rank, 0);
  return { earned, spent, points: Math.max(0, earned - spent) };
}

export function campaignTraining(profile, ranks = campaignSkillRanks(profile)) {
  const control = ranks.control + Number(Boolean(profile?.owned?.includes('line-control')));
  return {
    hookEarlyMs: ranks.lure ? 125 + Math.min(2, ranks.lure - 1) * 65 + Math.floor(Math.max(0, ranks.lure - 3) * 45 / 97) : 0,
    hookLateMs: control ? 350 + Math.min(2, control - 1) * 175 + Math.min(100, Math.max(0, control - 3)) * 4 : 0,
    aimBonus: ranks.lure ? 2 + Math.floor(ranks.lure / 10) : 0,
    drillReduction: Math.floor(ranks.drilling / 20),
  };
}
// Saved games through v101 automatically carried this purchase under its original ID.
export function hotDogEquipped(profile) {
  return !!profile?.owned?.includes('live-minnow') && profile.equipped?.bait !== null;
}

export function shopAvailability(profile, item) {
  const level = item.level ?? 1;
  const owned = profile?.owned?.includes(item.id);
  const equipped = item.id === 'live-minnow' ? hotDogEquipped(profile) : profile?.equipped?.[item.category] === item.id;
  const locked = !owned && campaignProgress(profile).level < level;
  const shortfall = profile?.cheats?.unlimited ? 0 : Math.max(0, item.cost - (profile?.coins ?? 0));
  return { level, owned, equipped, locked, shortfall, status: owned ? equipped ? 'equipped' : 'owned' : locked ? 'locked' : shortfall ? 'unaffordable' : 'available' };
}

export function areaPermit() {
  return shopItems.find(item => item.id === 'starter-license');
}

export function hasAreaAccess(profile) {
  return Boolean(profile?.owned.includes(areaPermit().id));
}

// Each goal receipt is the catch key, in the same order as the goals. Old saves begin at the first.
export function campaignGoal(profile) {
  const goal = campaignGoals[profile?.goalCatches?.length ?? 0];
  return goal?.speciesId === 'walleye' && hotDogEquipped(profile)
    ? { ...goal, clue: goal.clue.replace('a minnow', 'a hot dog') } : goal;
}

// The payout ledger holds Campaign awards only; Practice collection credit lives separately.
export function campaignMilestone(profile) {
  const catches = Object.values(profile?.awards ?? {}).filter(value => Number.isSafeInteger(value) && value > 0).length;
  return {
    id: 'lake-regular', name: 'Lake Regular', catches, goal: 2, earned: catches >= 2,
    description: 'Land and save two Campaign catches. A badge with no tackle or coin bonus.',
  };
}

export const cheatOptions = Object.freeze(['instant', 'easy', 'fast', 'hold', 'unlimited']);

const storeName = 'profile';
const trialParams = new URLSearchParams(globalThis.location?.search);
const trialRoute = trialParams.get('first-fish');
const trialId = trialParams.get('outing');
export const firstFishTrial = ['tutorial', 'campaign', 'starter'].includes(trialRoute)
  && /^[a-f0-9-]{36}$/.test(trialId ?? '') ? { route: trialRoute, id: trialId, oneHold: trialParams.get('auger') === 'hold' } : null;
export const readyStarterHole = lakeMap.cells.find(cell => cell.id === 'A3');
const profileKey = firstFishTrial ? `trial:${firstFishTrial.id}` : 'campaign';
let database;

function starterProfile() {
  return {
    version: 1,
    revision: 0,
    coins: 0,
    owned: ['starter-line', 'starter-hook', starterAuger.id],
    equipped: { line: 'starter-line', hook: 'starter-hook', auger: starterAuger.id, sonar: null, camera: null },
    awards: {},
    catchLocations: {},
    elapsedMs: 0,
  };
}

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const preview = globalThis.location?.pathname.startsWith('/audio-preview/');
    const request = indexedDB.open(preview ? 'fwbp-audio-preview' : 'fwbp-campaign', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const connection = request.result;
      const opening = database;
      const clearConnection = () => {
        if (database === opening) database = undefined;
      };
      connection.onclose = clearConnection;
      connection.onversionchange = () => {
        connection.close();
        clearConnection();
      };
      resolve(connection);
    };
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

function collectionProfile(stored) {
  const profile = stored ?? starterProfile();
  // Additional fields need no IndexedDB version change. Preserve unrelated save fields.
  const caughtSpecies = [...new Set((Array.isArray(profile.caughtSpecies) ? profile.caughtSpecies : []).filter(id => speciesIds.has(id)))];
  const studiedSpecies = [...new Set((Array.isArray(profile.studiedSpecies) ? profile.studiedSpecies : []).filter(id => caughtSpecies.includes(id)))];
  const collectionAwards = profile.collectionAwards && typeof profile.collectionAwards === 'object'
    && !Array.isArray(profile.collectionAwards) ? profile.collectionAwards : {};
  const { day: savedDay } = profile;
  const knownAugers = augers.filter(auger => profile.owned.includes(auger.id));
  const migrateAuger = !profile.owned.includes(starterAuger.id) || !knownAugers.some(auger => auger.id === profile.equipped.auger);
  const refund = profile.owned.includes('deep-reef-license') && !profile.reefPermitRefunded;
  const migrateSkills = Array.isArray(profile.techniques) && !profile.skillRanks;
  const angler = profile.angler ?? { ...legacyAngler(profile), ranks: anglerSkillRanks(profile) };
  // A saved day gains the extra slot when its roster storage is first added.
  let day = savedDay && !savedDay.rosters ? {
    ...savedDay,
    allowance: [1, 2].includes(savedDay.allowance) ? savedDay.allowance + 1 : savedDay.allowance,
    rosters: {},
  } : savedDay;
  if (day && !Object.hasOwn(day, 'rare')) day = prepareCampaignDay({ ...profile, day });
  const sameIds = (saved, normalized) => Array.isArray(saved)
    && saved.length === normalized.length && saved.every((id, index) => id === normalized[index]);
  if (profile.version >= 3 && sameIds(profile.caughtSpecies, caughtSpecies)
    && sameIds(profile.studiedSpecies, studiedSpecies) && collectionAwards === profile.collectionAwards
    && day === profile.day && angler === profile.angler && !refund && !migrateSkills && !migrateAuger
    && Object.hasOwn(profile.equipped, 'sonar') && Object.hasOwn(profile.equipped, 'camera')) return profile;
  return {
    ...profile,
    version: Math.max(3, profile.version ?? 1),
    revision: (profile.revision ?? 0) + (stored ? 1 : 0),
    caughtSpecies,
    studiedSpecies,
    collectionAwards,
    angler,
    equipped: { sonar: null, camera: null, ...profile.equipped,
      ...(migrateAuger && { auger: knownAugers.some(auger => auger.id === profile.equipped.auger) ? profile.equipped.auger : starterAuger.id }) },
    ...(day && { day }),
    ...(migrateAuger && {
      owned: [...new Set([...profile.owned, starterAuger.id])],
    }),
    ...(refund && { coins: profile.coins + 25, reefPermitRefunded: true }),
    ...(migrateSkills && { skillRanks: campaignSkillRanks(profile) }),
  };
}

async function readProfile(update) {
  const opening = openDatabase();
  const connection = await opening;
  // Reads also perform the once-only legacy migration under the same tab-safe lock.
  let transaction;
  try {
    transaction = connection.transaction(storeName, 'readwrite');
  } catch (error) {
    if (error.name !== 'InvalidStateError') throw error;
    // The browser can close a cached connection before a transaction starts.
    if (database === opening) database = undefined;
    transaction = (await openDatabase()).transaction(storeName, 'readwrite');
  }
  return new Promise((resolve, reject) => {
    const store = transaction.objectStore(storeName);
    const request = store.get(profileKey);
    let result, failure;
    request.onsuccess = () => {
      try {
        const profile = collectionProfile(request.result);
        result = update ? update(profile) : profile;
        const next = update ? result.profile : result;
        if (next !== request.result) store.put(next, profileKey);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('The campaign save was interrupted.'));
  });
}

// Keep the exact landed specimen outside the pending IndexedDB transaction. A
// reload can retry the same award key; the transaction makes the payout once-only.
const landingJournalPrefix = firstFishTrial ? `fwbp:trial-landing:${firstFishTrial.id}:` : 'fwbp:pending-landing:';
const withLandingLock = operation => navigator.locks
  ? navigator.locks.request('fwbp:landing-day', operation)
  : operation();

export async function saveLandingWithRecovery(command, onJournaled = () => {}) {
  return withLandingLock(async () => {
    const journalKey = landingJournalPrefix + command.key;
    localStorage.setItem(journalKey, JSON.stringify(command));
    onJournaled();
    const result = await applyProfile(command);
    if (['awarded', 'duplicate-award', 'stale-save'].includes(result.status)) localStorage.removeItem(journalKey);
    return result;
  });
}

export async function recoverPendingLandings() {
  const pending = [];
  let unresolved = false;
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(landingJournalPrefix)) pending.push(key);
  }
  for (const key of pending) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const command = JSON.parse(raw);
      if (command?.type !== 'award' || key !== landingJournalPrefix + command.key) { unresolved = true; continue; }
      const result = await applyProfile(command);
      if (['awarded', 'duplicate-award', 'stale-save'].includes(result.status)) localStorage.removeItem(key);
      else unresolved = true;
    } catch { unresolved = true; }
  }
  if (unresolved) throw new Error('A landed fish is still pending recovery.');
}

// The profile transaction serializes this check against award and end-day writes.
// An older runtime can still close the day, so stale journals must remain intact.
function hasPendingDayLanding(profile, dayId) {
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(landingJournalPrefix)) continue;
    let command;
    try { command = JSON.parse(localStorage.getItem(key)); } catch { continue; }
    if (command?.type !== 'award' || command.mode !== 'campaign' || command.dayId !== dayId
      || key !== landingJournalPrefix + command.key || (command.saveEpoch ?? null) !== (profile.saveEpoch ?? null)) continue;
    if (award(profile, command).status === 'awarded') return true;
  }
  return false;
}

export function loadProfile() {
  return readProfile();
}

const chicagoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' });
const lakeQuest = { speciesId: 'perch', target: 2, coins: 15 };

export function dailyLakeQuest(profile, now = new Date()) {
  const day = chicagoDate.format(now);
  const saved = profile?.dailyQuest;
  const current = saved?.day === day ? saved : { day, count: 0, claimed: false };
  return { ...lakeQuest, ...current };
}

// A location is useful only when the same saved roster can actually be fished.
export function campaignDayAnglers(day) {
  const all = [day?.guest, ...(Array.isArray(day?.anglers) ? day.anglers : [])].filter(a => a?.cellId);
  return all.filter((a, index) => all.findIndex(other => other.cellId === a.cellId) === index);
}

function cellUsable(profile, cell, roster) {
  const day = profile?.day;
  if (!day || !cell || (day.attempts?.length ?? 0) >= 6 || !routeFor(cell, 'walk')) return false;
  if (!hasAreaAccess(profile) && day.readyStarter !== cell.id) return false;
  if (campaignDayAnglers(day).some(a => a.cellId === cell.id) && !day.opened.includes(cell.id)) return false;
  if (!day.opened.includes(cell.id) && day.opened.length >= day.allowance) return false;
  return Array.isArray(roster) && roster.length > 0;
}

export function dailyQuestLead(profile, now = new Date(), eligibleRoster = (_cell, roster) => roster) {
  const quest = dailyLakeQuest(profile, now);
  if (quest.count >= quest.target) return { message: 'Your daily perch quest is complete.' };
  const day = profile?.day;
  const spot = lakeMap.cells.find(cell => {
    const roster = day?.rosters?.[cell.id] ?? (day?.rare?.cellId === cell.id ? day.rare.roster : day?.questProspect?.cellId === cell.id ? day.questProspect.roster : undefined);
    const available = eligibleRoster(cell, roster);
    return cellUsable(profile, cell, available) && available.some(fish => fish.speciesId === quest.speciesId);
  });
  const remaining = quest.target - quest.count;
  const goal = `Catch ${remaining}${quest.count ? ' more' : ''} yellow perch today for ${quest.coins} coins.`;
  return spot ? { message: `${goal} Try ${spot.id}.`, cellId: spot.id, label: 'Daily perch lead' }
    : { message: `${goal} I don’t know a spot you can reach right now.` };
}

export function dailyRareLead(profile) {
  const rare = profile?.day?.rare;
  if (rare?.landedKey) return { message: 'You already landed this day’s rare fish.' };
  const cell = lakeMap.cells.find(item => item.id === rare?.cellId);
  const roster = profile?.day?.rosters?.[rare?.cellId] ?? rare?.roster;
  if (!rare || !cellUsable(profile, cell, roster) || !roster.some(fish => fish.key === rare.fishKey)) {
    return { message: 'There is no reachable rare fish lead right now.' };
  }
  const name = lakes['mille-lacs'].fish.find(fish => fish.id === rare.speciesId)?.name ?? 'fish';
  return { message: `Look for the starred trophy ${name} at ${cell.id}.`, cellId: cell.id, label: 'Rare catch lead' };
}

function dayHash(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function dayRoster(day, cell, kind, elapsedMs, speciesId) {
  let seed = dayHash(`${day.id}:${kind}:${cell.id}`);
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return createCampaignRoster(cell, elapsedMs, random, speciesId);
}

function populateAnglers(day, receipts = {}) {
  const existing = campaignDayAnglers(day);
  const cap = Math.max(0, (day.allowance ?? 0) - 1);
  const target = Math.min(cap, 1 + 2 * (day.manualDrills ?? 0));
  const reached = Object.values(receipts).filter(receipt => receipt.dayId === day.id).map(receipt => receipt.cellId);
  const protectedIds = new Set(['A3', 'E4', ...day.opened, ...reached, day.currentSpot,
    day.rare?.cellId, day.questProspect?.cellId, ...existing.map(a => a.cellId)]);
  const options = lakeMap.cells.filter(cell => !protectedIds.has(cell.id) && routeFor(cell, 'walk'))
    .sort((a, b) => dayHash(`${day.id}:${a.id}`) - dayHash(`${day.id}:${b.id}`));
  // Leave enough unoccupied cells to use the remaining allowance, in addition to the rare cell.
  const freeNeeded = Math.max(0, day.allowance - day.opened.length - (day.rare && !day.opened.includes(day.rare.cellId) ? 1 : 0));
  const count = Math.min(Math.max(0, target - existing.length), Math.max(0, options.length - freeNeeded));
  day.anglers = [...(day.anglers ?? []), ...options.slice(0, count).map(cell => ({ cellId: cell.id, speciesId: null }))];
}

// Never rewrite an existing roster. An unopened reservation stores its entire roster.
function prepareCampaignDay(profile) {
  const day = { ...profile.day };
  if (Object.hasOwn(day, 'rare')) return day;
  const occupied = new Set(campaignDayAnglers(day).map(a => a.cellId));
  const existing = lakeMap.cells.filter(cell => day.opened.includes(cell.id)).flatMap(cell => (day.rosters[cell.id] ?? [])
    .filter(fish => fish.sizeRoll >= .86).map(fish => ({ cell, fish })));
  const candidate = existing.find(({ cell }) => !occupied.has(cell.id));
  if (candidate) day.rare = { cellId: candidate.cell.id, fishKey: candidate.fish.key, speciesId: candidate.fish.speciesId };
  else if (day.opened.length < day.allowance) {
    const cells = lakeMap.cells.filter(cell => !day.opened.includes(cell.id) && !occupied.has(cell.id) && routeFor(cell, 'walk'))
      .sort((a, b) => Number(a.area === 'starter-shore') - Number(b.area === 'starter-shore')
        || dayHash(`${day.id}:rare:${a.id}`) - dayHash(`${day.id}:rare:${b.id}`));
    const cell = cells[0];
    if (cell) {
      const roster = dayRoster(day, cell, 'rare', profile.elapsedMs, campaignGoal(profile)?.speciesId);
      roster[0] = { ...roster[0], sizeRoll: .93 };
      day.rare = { cellId: cell.id, fishKey: roster[0].key, speciesId: roster[0].speciesId, roster };
    }
  }
  if (!Object.hasOwn(day, 'rare')) day.rare = null;
  const prepared = prepareQuestProspect(profile, day);
  prepared.manualDrills ??= 0;
  populateAnglers(prepared, profile.travel?.receipts);
  return prepared;
}

function prepareQuestProspect(profile, day) {
  const occupied = new Set(campaignDayAnglers(day).map(a => a.cellId));
  const knownPerch = lakeMap.cells.some(cell => {
    const roster = day.rosters[cell.id] ?? (day.rare?.cellId === cell.id ? day.rare.roster
      : day.questProspect?.cellId === cell.id ? day.questProspect.roster : []);
    return !occupied.has(cell.id) && roster?.some(fish => fish.speciesId === 'perch');
  });
  if (knownPerch || day.opened.length >= day.allowance) return day;
  const cells = lakeMap.cells.filter(cell => cell.habitat === 'Weed edge' && !day.opened.includes(cell.id)
    && cell.id !== day.rare?.cellId && !occupied.has(cell.id));
  const cell = cells.find(cell => cell.id !== readyStarterHole.id) ?? cells[0];
  return cell ? { ...day, questProspect: { cellId: cell.id,
    roster: dayRoster(day, cell, 'quest', profile.elapsedMs, 'perch') } } : day;
}

export function campaignDayCatch(profile, key) {
  const record = profile.campaignCatchRewards?.[key];
  if (!record) return;
  return {
    key, ...record,
    fish: profile.landedFish?.[key],
    cellId: profile.catchLocations?.[key]?.cellId,
    xp: profile.awards[key],
  };
}

export function award(profile, { key, outcome, catch: fish, speciesId, mode = 'campaign', dayId, cellId, fishKey }) {
  const points = fish?.points;
  const localMode = mode === 'campaign' || mode === 'practice';
  // An omitted species remains compatible with already-open older releases.
  const validSpecies = speciesIds.has(speciesId);
  const hasSpecimen = mode === 'campaign' && fish?.quality !== undefined;
  const validSpecimen = validSpecies && fish?.speciesId === speciesId && Number.isFinite(fish.quality) && fish.quality > 0
    && Number.isFinite(fish.length) && fish.length > 0 && Number.isSafeInteger(fish.age) && fish.age > 0
    && Number.isSafeInteger(fish.offense) && fish.offense > 0
    && ['Standard', 'Trophy', 'Record'].includes(fish.grade)
    && typeof fish.hook?.id === 'string' && typeof fish.hook?.name === 'string'
    && typeof fish.line?.id === 'string' && typeof fish.line?.name === 'string';
  if (!localMode || outcome !== 'landed' || typeof key !== 'string' || !/^.+:\d+$/.test(key)
    || (speciesId !== undefined && !validSpecies) || (mode === 'practice' && !validSpecies)
    || (hasSpecimen && !validSpecimen) || !Number.isSafeInteger(points) || points <= 0) {
    return { profile, status: 'no-award' };
  }
  // Old numeric payout keys cannot be replayed to invent collection history.
  if (Object.hasOwn(profile.awards, key) || Object.hasOwn(profile.collectionAwards, key)) {
    return { profile, status: 'duplicate-award' };
  }
  const hasLocation = mode === 'campaign' && (dayId !== undefined || cellId !== undefined || fishKey !== undefined);
  let remaining;
  if (hasLocation) {
    if (!validSpecies || typeof dayId !== 'string' || !dayId || typeof cellId !== 'string' || !cellId
      || typeof fishKey !== 'string' || !fishKey) return { profile, status: 'no-award' };
    const { day } = profile;
    if (day?.id !== dayId) return { profile, status: 'stale-day' };
    const roster = day.rosters[cellId];
    if (!day.opened.includes(cellId) || !Array.isArray(roster)) return { profile, status: 'no-award' };
    const entry = roster.find(entry => entry.key === fishKey);
    if (!entry) return { profile, status: 'hole-fish-gone' };
    if (entry.speciesId !== speciesId) return { profile, status: 'no-award' };
    remaining = roster.filter(entry => entry.key !== fishKey);
  }
  const goal = mode === 'campaign' && validSpecies ? campaignGoal(profile) : undefined;
  const completesGoal = Boolean(goal && goal.speciesId === speciesId);
  const earned = goal && !completesGoal ? Math.max(1, Math.floor(points / 2)) : points;
  const discovery = validSpecies && !profile.caughtSpecies.includes(speciesId);
  const caughtSpecies = discovery ? [...profile.caughtSpecies, speciesId] : profile.caughtSpecies;
  const creditedCoins = mode === 'campaign' && !hasSpecimen ? earned : 0;
  if (!Number.isSafeInteger(profile.coins + creditedCoins)) return { profile, status: 'no-award' };
  const priorReward = profile.fishRewards?.[speciesId];
  const base = hasSpecimen ? Math.max(1, Math.round(fish.quality * 12)) : 0;
  const pendingCoins = base + (discovery ? Math.ceil(base / 2) : 0);
  const pendingTotal = (priorReward?.coins ?? 0) + pendingCoins;
  if (hasSpecimen && !Number.isSafeInteger(pendingTotal)) return { profile, status: 'no-award' };
  const quest = hasSpecimen ? dailyLakeQuest(profile) : undefined;
  const advancesQuest = quest && quest.speciesId === speciesId;
  const dailyQuest = advancesQuest ? { day: quest.day, count: Math.min(quest.count + 1, quest.target), claimed: quest.claimed } : undefined;
  return {
    profile: {
      ...profile,
      revision: profile.revision + 1,
      coins: profile.coins + creditedCoins,
      awards: mode === 'campaign' ? { ...profile.awards, [key]: earned } : profile.awards,
      collectionAwards: mode === 'practice' ? { ...profile.collectionAwards, [key]: speciesId } : profile.collectionAwards,
      caughtSpecies,
      ...(hasSpecimen && {
        landedFish: { ...profile.landedFish, [key]: structuredClone(fish) },
        fishRewards: {
          ...profile.fishRewards,
          [speciesId]: { coins: pendingTotal, discovery: discovery || priorReward?.discovery === true },
        },
      }),
      ...(dailyQuest && { dailyQuest }),
      ...(hasLocation && {
        day: prepareQuestProspect(profile, { ...profile.day, rosters: { ...profile.day.rosters, [cellId]: remaining },
          ...(profile.day.rare?.cellId === cellId && profile.day.rare?.fishKey === fishKey && { rare: { ...profile.day.rare, landedKey: key } }),
          catchKeys: [...(profile.day.catchKeys ?? []), key] }),
        campaignCatchRewards: { ...profile.campaignCatchRewards,
          [key]: { speciesId, coins: hasSpecimen ? pendingCoins : creditedCoins, discovery: hasSpecimen && discovery, claimed: !hasSpecimen } },

        catchLocations: { ...profile.catchLocations, [key]: { cellId, speciesId } },
      }),
      ...(completesGoal && { goalCatches: [...(profile.goalCatches ?? []), key] }),
    },
    status: 'awarded',
    earned: mode === 'campaign' ? earned : 0,
    ...(hasSpecimen && { pendingCoins }),
    milestoneReached: mode === 'campaign' && campaignMilestone(profile).catches === 1,
  };
}

function claimLakeReward(profile, { type, speciesId, key }) {
  const quest = type === 'collect-quest' ? dailyLakeQuest(profile) : undefined;
  const catchReward = type === 'collect-catch' && Object.hasOwn(profile.campaignCatchRewards ?? {}, key)
    ? profile.campaignCatchRewards[key] : undefined;
  const catchClaim = type === 'collect-catch';
  if (catchClaim && (!catchReward || catchReward.claimed)) return { profile, status: 'nothing-to-claim' };
  if (catchClaim) speciesId = catchReward.speciesId;
  const fish = !quest && speciesIds.has(speciesId) ? profile.fishRewards?.[speciesId] : undefined;
  const coins = quest ? (quest.count === quest.target && !quest.claimed ? quest.coins : 0)
    : catchClaim ? catchReward.coins : fish?.coins ?? 0;
  if (!Number.isSafeInteger(coins) || coins < 1) return { profile, status: 'nothing-to-claim' };
  if (!Number.isSafeInteger(profile.coins + coins) || (!quest && coins > (fish?.coins ?? 0))) {
    return { profile, status: 'invalid' };
  }
  let reward;
  if (quest) {
    reward = { dailyQuest: { day: quest.day, count: quest.count, claimed: true } };
  } else {
    const receipts = { ...profile.campaignCatchRewards };
    for (const [catchKey, entry] of Object.entries(receipts)) {
      if (entry.speciesId === speciesId && !entry.claimed && (!catchClaim || key === catchKey)) {
        receipts[catchKey] = { ...entry, claimed: true };
      }
    }
    const remaining = fish.coins - coins;
    reward = {
      fishRewards: { ...profile.fishRewards, [speciesId]: {
        coins: remaining,
        discovery: remaining > 0 && fish.discovery && !catchReward?.discovery,
      } },
      ...(profile.campaignCatchRewards && { campaignCatchRewards: receipts }),
    };
  }
  return {
    profile: { ...profile, ...reward, revision: profile.revision + 1, coins: profile.coins + coins },
    status: 'claimed',
    coins,
  };
}

function study(profile, speciesId) {
  if (!speciesIds.has(speciesId)) return { profile, status: 'invalid' };
  if (!profile.caughtSpecies.includes(speciesId)) return { profile, status: 'not-caught' };
  if (profile.studiedSpecies.includes(speciesId)) return { profile, status: 'already-studied' };
  return {
    profile: { ...profile, revision: profile.revision + 1, studiedSpecies: [...profile.studiedSpecies, speciesId] },
    status: 'studied',
  };
}

export function changeTackle(profile, { type, id, revision }) {
  if (profile.revision !== revision) return { profile, status: 'stale' };
  const item = shopItems.find(item => item.id === id);
  if (!item) return { profile, status: 'invalid' };
  const owned = profile.owned.includes(id);
  if (type === 'buy') {
    if (owned) return { profile, status: 'already-owned' };
    if (shopAvailability(profile, item).locked) return { profile, status: 'locked' };
    if (!profile.cheats?.unlimited && profile.coins < item.cost) return { profile, status: 'unaffordable' };
    return {
      profile: { ...profile, revision: profile.revision + 1, coins: profile.coins - (profile.cheats?.unlimited ? 0 : item.cost), owned: [...profile.owned, id],
        ...(id === 'live-minnow' && { equipped: { ...profile.equipped, bait: null } }) },
      status: 'bought',
    };
  }
  if (id === 'live-minnow' && ['equip', 'unequip'].includes(type)) {
    if (!owned) return { profile, status: 'not-owned' };
    const equip = type === 'equip';
    if (hotDogEquipped(profile) === equip) return { profile, status: 'already-equipped' };
    return { profile: { ...profile, revision: profile.revision + 1,
      equipped: { ...profile.equipped, bait: equip ? id : null } }, status: equip ? 'equipped' : 'unequipped' };
  }
  if (type !== 'equip' || item.category === 'bait' || !Object.hasOwn(profile.equipped, item.category)) return { profile, status: 'invalid' };
  if (!owned) return { profile, status: 'not-owned' };
  if (profile.equipped[item.category] === id) return { profile, status: 'already-equipped' };
  return {
    profile: { ...profile, revision: profile.revision + 1, equipped: { ...profile.equipped, [item.category]: id } },
    status: 'equipped',
  };
}

function saveClock(profile, { elapsedMs, dayId }) {
  if (dayId !== undefined && profile.day?.id !== dayId) return { profile, status: 'stale-day' };
  if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) return { profile, status: 'invalid' };
  if (elapsedMs <= profile.elapsedMs) return { profile, status: 'clock-current' };
  return { profile: { ...profile, elapsedMs }, status: 'clock-saved' };
}

export function currentCampaignSpot(profile) {
  const day = profile.day;
  if (!day) return;
  // Recover the last known location for days saved before arrivals stored it directly.
  const spotId = day.currentSpot ?? Object.values(profile.travel?.receipts ?? {})
    .findLast(receipt => receipt.dayId === day.id && (receipt.saveEpoch ?? null) === (profile.saveEpoch ?? null))?.cellId
    ?? day.opened.at(-1);
  return lakeMap.cells.find(cell => cell.id === spotId);
}

export function reachedCampaignSpot(profile, cellId) {
  return Boolean(profile.day && Object.values(profile.travel?.receipts ?? {}).some(receipt =>
    receipt.cellId === cellId && receipt.dayId === profile.day.id &&
    (receipt.saveEpoch ?? null) === (profile.saveEpoch ?? null)));
}

export function claimTravelFavor(profile, { dayId, saveEpoch, cellId, visitorId }) {
  if ((profile.saveEpoch ?? null) !== (saveEpoch ?? null)) return { profile, status: 'stale-save' };
  const { day } = profile;
  if (day?.id !== dayId || !day) return { profile, status: 'stale-day' };
  const creditedCoins = 5;
  if (!lakeMap.cells.some(cell => cell.id === cellId) || typeof visitorId !== 'string'
    || !visitorId.startsWith(`${cellId}:camp:`) || !/^\d{1,3}$/.test(visitorId.split(':').at(-1))
    || visitorId.split(':').length !== 3 || !Number.isSafeInteger(profile.coins + creditedCoins)) {
    return { profile, status: 'invalid-favor' };
  }
  const completed = day.travelFavors ?? [];
  if (completed.includes(visitorId)) return { profile, status: 'already-claimed', creditedCoins: 0 };
  return { status: 'claimed', creditedCoins, profile: {
    ...profile, revision: profile.revision + 1, coins: profile.coins + creditedCoins,
    day: { ...day, travelFavors: [...completed, visitorId] },
  } };
}

// Store the location, receipt and wallet credit together in the same transaction.
export function completeTravel(profile, { dayId, cellId, tripId, modeId, coins, saveEpoch, scout, shortcut = false, originArrival }) {
  if ((profile.saveEpoch ?? null) !== (saveEpoch ?? null)) return { profile, status: 'stale-save' };
  const day = profile.day;
  if (!day || day.id !== dayId) return { profile, status: 'stale-day' };
  const cell = lakeMap.cells.find(item => item.id === cellId);
  const vehicle = vehicleById(modeId);
  const travel = profile.travel ?? { owned: ['walk'], equipped: 'walk', receipts: {} };
  const receipts = travel.receipts ?? {};
  if (!cell || !vehicle || typeof tripId !== 'string' || !tripId.trim() || tripId.length > 128
    || !Number.isSafeInteger(coins) || coins < 0 || !Number.isSafeInteger(profile.coins)
    || !Number.isSafeInteger(profile.coins + coins)) return { profile, status: 'invalid-travel' };
  const receipt = Object.hasOwn(receipts, tripId) ? receipts[tripId] : undefined;
  if (receipt) {
    return { profile, status: receipt.dayId === dayId && receipt.cellId === cellId
      && receipt.modeId === modeId && receipt.coins === coins && receipt.saveEpoch === (saveEpoch ?? null)
      && Boolean(receipt.shortcut) === shortcut
      ? 'travel-arrived' : 'invalid-travel' };
  }
  if (originArrival !== undefined && (day.arrivalTrip ?? null) !== originArrival) return { profile, status: 'spot-changed' };
  if (shortcut && (modeId !== 'walk' || coins !== 0)) return { profile, status: 'invalid-travel' };
  if (shortcut && !reachedCampaignSpot(profile, cellId)) return { profile, status: 'unvisited-hole' };
  if (!(modeId === 'walk' || travel.owned?.includes(modeId))) return { profile, status: 'invalid-travel' };
  const route = routeFor(cell, modeId);
  if (!route || !Number.isSafeInteger(route.maxCoins) || coins > route.maxCoins) return { profile, status: 'invalid-travel' };
  if (!hasAreaAccess(profile)) return { profile, status: 'permit-required' };
  const alreadyOpen = day.opened.includes(cellId);
  if (!alreadyOpen && campaignDayAnglers(day).some(angler => angler.cellId === cellId)) return { profile, status: 'guest-occupied' };
  if (scout !== true && alreadyOpen && Array.isArray(day.rosters[cellId]) && !day.rosters[cellId].length) return { profile, status: 'hole-quiet' };
  if (!alreadyOpen && day.opened.length >= day.allowance) return { profile, status: 'daily-limit' };
  return { status: 'travel-arrived', profile: { ...profile, revision: profile.revision + 1,
    day: { ...day, currentSpot: cellId, arrivalTrip: tripId }, coins: profile.coins + coins, travel: { ...travel, receipts: { ...receipts,
      [tripId]: { dayId, cellId, modeId, coins, saveEpoch: saveEpoch ?? null, ...(shortcut && { shortcut }) } } } } };
}

export function changeVehicle(profile, { type, vehicleId, saveEpoch }) {
  if (saveEpoch !== undefined && (profile.saveEpoch ?? null) !== saveEpoch) return { profile, status: 'stale-save' };
  const vehicle = vehicleById(vehicleId);
  if (!vehicle) return { profile, status: 'invalid-vehicle' };
  const travel = profile.travel ?? { owned: ['walk'], equipped: 'walk', receipts: {} };
  const owned = vehicleId === 'walk' || travel.owned?.includes(vehicleId);
  if (type === 'buy-vehicle') {
    if (owned) return { profile, status: 'already-owned' };
    if (vehicleId !== 'snowdog' && !travel.owned?.includes('snowdog')) {
      return { profile, status: 'vehicle-locked', reason: 'snowdog-required' };
    }
    if (!Number.isSafeInteger(profile.coins) || profile.coins < 0) return { profile, status: 'invalid-vehicle' };
    const cost = profile.cheats?.unlimited ? 0 : vehicle.cost;
    if (profile.coins < cost) return { profile, status: 'unaffordable' };
    return { status: 'vehicle-bought', profile: { ...profile, revision: profile.revision + 1,
      coins: profile.coins - cost, travel: { ...travel, owned: [...new Set(['walk', ...(travel.owned ?? []), vehicleId])] } } };
  }
  if (type === 'equip-vehicle') {
    if (!owned) return { profile, status: 'not-owned' };
    if (travel.equipped === vehicleId) return { profile, status: 'already-equipped' };
    return { status: 'vehicle-equipped', profile: { ...profile, revision: profile.revision + 1,
      travel: { ...travel, equipped: vehicleId } } };
  }
  return { profile, status: 'invalid-vehicle' };
}

export function drillingPractice(profile) {
  const raw = profile?.drilledHoles;
  const holes = Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
  const rank = drillPracticeMilestones.filter(target => holes >= target).length;
  const legacy = Math.min(drillPracticeMilestones.length, Math.floor(campaignSkillRanks(profile).drilling / 20));
  return { holes, rank, allowance: 2 + Math.max(legacy, rank), next: drillPracticeMilestones[rank] };
}

export function updateDay(profile, command) {
  const { type, dayId, cellId, elapsedMs, drilled, requireCurrentSpot, saveEpoch, arrivalTrip } = command;
  const { day } = profile;
  if (type === 'pack-gear') return updateGearPacking(profile, command);
  const readyStarter = type === 'begin-starter-day';
  if (readyStarter && firstFishTrial?.route !== 'starter') return { profile, status: 'invalid' };
  if (readyStarter || type === 'begin-day' || type === 'next-day') {
    if (type === 'next-day' && (!profile.dayRecap || profile.dayRecap.id !== dayId)) {
      return { profile, status: day ? 'day-current' : 'stale-day' };
    }
    if (day) return { profile, status: 'day-current' };
    if (pendingGearPacking(profile)) return { profile, status: 'packing-pending' };
    if (type !== 'next-day' && profile.dayRecap) return { profile, status: 'recap-pending' };
    const id = createSaveId();
    const next = { ...profile, revision: profile.revision + 1,
      day: { id, allowance: drillingPractice(profile).allowance, drillReduction: 0, opened: [], rosters: {} } };
    if (readyStarter && !campaignMilestone(profile).catches) {
      const spot = readyStarterHole.id;
      next.day.opened = [spot];
      next.day.currentSpot = spot;
      next.day.readyStarter = spot;
      next.day.rosters[spot] = createCampaignRoster(readyStarterHole, profile.elapsedMs, undefined, 'perch');
    }
    next.day = prepareCampaignDay(next);
    delete next.dayRecap;
    return { profile: next, status: 'day-started' };
  }
  if (!day || day.id !== dayId) {
    return { profile, status: type === 'end-day' && profile.dayRecap?.id === dayId ? 'day-ended' : 'stale-day' };
  }
  if (type === 'end-day') {
    if (hasPendingDayLanding(profile, dayId)) return { profile, status: 'recovery-pending' };
    if (pendingGearPacking(profile)) return { profile, status: 'packing-pending' };
    const catchKeys = day.catchKeys ?? [];
    const earned = catchKeys.reduce((sum, key) => sum + (campaignDayCatch(profile, key)?.coins ?? 0), 0);
    const gearPacking = createGearPacking(day.id, profile.owned, shopItems);
    const next = {
      ...profile, revision: profile.revision + 1,
      dayRecap: { id: day.id, catchKeys, earned },
      ...(gearPacking && { gearPacking }),
      bestDayCoins: Math.max(profile.bestDayCoins ?? 0, earned),
    };
    delete next.day;
    return { profile: next, status: 'day-ended' };
  }
  const cell = lakeMap.cells.find(cell => cell.id === cellId);
  if (!cell) return { profile, status: 'invalid' };
  if (saveEpoch !== undefined && (profile.saveEpoch ?? null) !== saveEpoch) return { profile, status: 'stale-save' };
  if (arrivalTrip !== undefined && (day.arrivalTrip ?? null) !== arrivalTrip) return { profile, status: 'spot-changed' };
  if (requireCurrentSpot && currentCampaignSpot(profile)?.id !== cellId) return { profile, status: 'spot-changed' };
  if (!hasAreaAccess(profile) && day.readyStarter !== cellId) return { profile, status: 'permit-required' };
  const alreadyOpen = day.opened.includes(cellId);
  const roster = day.rosters[cellId];
  if (!alreadyOpen && campaignDayAnglers(day).some(angler => angler.cellId === cellId)) return { profile, status: 'guest-occupied' };
  if (alreadyOpen && Array.isArray(roster)) return { profile, status: roster.length ? 'hole-current' : 'hole-quiet' };
  if (!alreadyOpen && day.opened.length >= day.allowance) return { profile, status: 'daily-limit' };
  const currentElapsed = Number.isSafeInteger(elapsedMs) && elapsedMs >= 0 ? elapsedMs : profile.elapsedMs;
  const goal = campaignGoal(profile);
  const newRoster = (day.rare?.cellId === cellId && day.rare.roster)
    || (day.questProspect?.cellId === cellId && day.questProspect.roster)
    || createCampaignRoster(cell, currentElapsed, undefined, goal?.speciesId);
  const nextDay = { ...day, opened: alreadyOpen ? day.opened : [...day.opened, cellId],
    rosters: { ...day.rosters, [cellId]: newRoster },
    ...(!alreadyOpen && drilled === true && { manualDrills: (day.manualDrills ?? 0) + 1 }) };
  if (!alreadyOpen && drilled === true) populateAnglers(nextDay, profile.travel?.receipts);
  return {
    profile: {
      ...profile,
      revision: profile.revision + 1,
      ...(!alreadyOpen && drilled === true && { drilledHoles: drillingPractice(profile).holes + 1 }),
      day: nextDay,
    },
    status: alreadyOpen ? 'hole-current' : 'hole-opened',
  };
}

// The fishing day is manually ended, not a calendar-day quota. Serialize
// first-Jig receipts so another tab cannot spend the same remaining slot.
function commitAttempt(profile, { dayId, key, index }, tipLanding = false) {
  const day = profile.day;
  if (!day || day.id !== dayId) return { profile, status: 'stale-day' };
  if (typeof key !== 'string' || !key || !Number.isInteger(index) || index < 0 || index >= 6) return { profile, status: 'invalid' };
  const receipts = day.attempts ?? [];
  if (receipts[index] === key) return { profile, status: 'attempt-current' };
  if (receipts.length !== index) return { profile, status: 'attempt-stale' };
  if (!tipLanding && day.tipUp && day.tipUp.cellId === currentCampaignSpot(profile)?.id) return { profile, status: 'tip-busy' };
  return { profile: { ...profile, revision: profile.revision + 1,
    day: { ...day, attempts: [...receipts, key] } }, status: 'attempt-committed' };
}

function train(profile, { type, id, revision, betweenOutings }) {
  if (profile.revision !== revision) return { profile, status: 'stale' };
  if (!betweenOutings) return { profile, status: 'outing-active' };
  if (type === 'reset-skills') return { profile: { ...profile, revision: profile.revision + 1, skillRanks: {} }, status: 'reset' };
  if (!Object.hasOwn(campaignSkills, id)) return { profile, status: 'invalid' };
  const skillRanks = campaignSkillRanks(profile);
  if (skillRanks[id] >= campaignSkillCap) return { profile, status: 'capped' };
  if (!campaignProgress(profile).points) return { profile, status: 'unaffordable' };
  skillRanks[id]++;
  return { profile: { ...profile, revision: profile.revision + 1, skillRanks }, status: 'learned' };
}

function trainAngler(profile, { type, id, revision, betweenOutings }) {
  if (profile.revision !== revision) return { profile, status: 'stale' };
  if (!betweenOutings) return { profile, status: 'outing-active' };
  const ranks = anglerSkillRanks(profile);
  const reset = type === 'reset-angler';
  if (reset) {
    for (const skill of Object.keys(ranks)) ranks[skill] = 0;
  } else {
    if (!Object.hasOwn(anglerSkillLimits, id)) return { profile, status: 'invalid' };
    if (ranks[id] >= anglerSkillLimits[id]) return { profile, status: 'capped' };
    if (!anglerProgress(profile).points) return { profile, status: 'unaffordable' };
    ranks[id]++;
  }
  return {
    profile: { ...profile, revision: profile.revision + 1, angler: { ...profile.angler, ranks } },
    status: reset ? 'reset' : 'learned',
  };
}

// The tip-up uses the current hole. The saved flag and fish survive reloads.
export function changeTipUp(profile, { type, dayId, cellId, id, bait, elapsedMs, index, saveEpoch }) {
  const { day } = profile;
  const reject = status => ({ profile, status });
  if (!day || day.id !== dayId) return reject('stale-day');
  if ((saveEpoch ?? null) !== (profile.saveEpoch ?? null)) return reject('stale-save');
  if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0 || typeof id !== 'string' || !id) return reject('invalid');
  if (currentCampaignSpot(profile)?.id !== cellId || !day.opened.includes(cellId)) return reject('spot-changed');
  const tip = day.tipUp;
  const next = { ...profile, revision: profile.revision + 1, day: { ...day },
    elapsedMs: Math.max(elapsedMs, profile.elapsedMs) };
  if (type === 'clear-tip') {
    if (tip?.id !== id) return reject('tip-changed');
    delete next.day.tipUp;
    return { profile: next, status: 'tip-cleared' };
  }
  const used = day.attempts?.length ?? 0;
  if (index !== used || used >= 6) return reject('attempt-stale');
  if (type === 'set-tip') {
    if (tip) return reject('tip-busy');
    if (bait !== (hotDogEquipped(profile) ? 'hotdog' : 'sucker')) return reject('invalid');
    const roll = Math.random();
    const speciesId = roll < .12 ? 'muskie' : 'pike';
    next.day.tipUp = { id, cellId, bait, speciesId, sizeRoll: Math.random(), flagAt: elapsedMs + 12000 };
    return { profile: next, status: 'tip-set' };
  }
  if (type !== 'land-tip' || tip?.id !== id) return reject('tip-changed');
  if (elapsedMs < tip.flagAt) return reject('tip-waiting');
  const target = lakes['mille-lacs'].fish.find(fish => fish.id === tip.speciesId);
  const fishKey = 'tip-' + id;
  const key = fishKey + ':' + index;
  const receipt = commitAttempt(next, { dayId, index, key }, true);
  if (receipt.status !== 'attempt-committed') return reject(receipt.status);
  const saved = receipt.profile;
  delete saved.day.tipUp;
  // Supply the tip-up specimen to the usual location/quest checks. award
  // removes this exact key, leaving the jigging roster unchanged. One IDB
  // transaction publishes the receipt, the catch and the cleared flag.
  const spot = tip.cellId;
  saved.day.rosters = { ...day.rosters, [spot]: [...day.rosters[spot], { key: fishKey, speciesId: target.id }] };
  const specimen = campaignSpecimen(target, tip);
  const result = award(saved, { key, outcome: 'landed', dayId, cellId: spot, fishKey, speciesId: target.id,
    catch: { ...specimen, speciesId: target.id, name: target.name, rarity: target.rarity, fishKey,
      points: target.points + (specimen.grade === 'Record' ? 60 : specimen.grade === 'Trophy' ? 20 : 0),
      lure: tip.bait === 'hotdog' ? 'hotdog' : 'minnow', tipBait: tip.bait,
      hook: { id: 'tip-up', name: 'Tip-up' }, line: { id: 'hand-line', name: 'Hand line' } } });
  return result.status === 'awarded' ? { ...result, key } : reject(result.status);
}

export function applyProfile(command) {
  const update = () => readProfile(profile => {
    if (['set-tip', 'clear-tip', 'land-tip'].includes(command?.type)) return changeTipUp(profile, command);
    if (['learn-angler', 'reset-angler'].includes(command?.type)) return trainAngler(profile, command);
    if (['learn', 'reset-skills'].includes(command?.type)) return train(profile, command);
    if (command?.type === 'commit-attempt') return commitAttempt(profile, command);
    if (command?.type === 'clock') return saveClock(profile, command);
    if (command?.type === 'complete-travel') return completeTravel(profile, command);
    if (command?.type === 'claim-travel-favor') return claimTravelFavor(profile, command);
    if (command?.type === 'personal-shelter') return applyTentAction(profile, command, undefined, {
      personal: true,
      shelterForProfile: saved => {
        const camp = campState(saved);
        return camp.shelterId !== 'open-ice' && camp.ownedShelters.includes(camp.shelterId)
          && campShelters.some(item => item.id === camp.shelterId) ? camp.shelterId : null;
      },
      spotForProfile: saved => currentCampaignSpot(saved),
    });
    if (command?.type === 'tent-choice') return applyTentAction(profile, command, saved => {
      const lead = dailyRareLead(saved);
      return lead.cellId ? lead : null;
    });
    if (['buy-vehicle', 'equip-vehicle'].includes(command?.type)) return changeVehicle(profile, command);
    if (['buy-shelter', 'equip-shelter', 'buy-decor', 'place-decor', 'remove-decor'].includes(command?.type)) return applyCampChange(profile, command);
    if (['begin-day', 'begin-starter-day', 'next-day', 'open-hole', 'end-day', 'pack-gear'].includes(command?.type)) return updateDay(profile, command);
    if (command?.type === 'study') return study(profile, command.speciesId);
    if (command?.type === 'award') {
      if ((profile.saveEpoch ?? null) !== (command.saveEpoch ?? null)) return { profile, status: 'stale-save' };
      return award(profile, command);
    }
    if (command?.type === 'start-over') {
      if (profile.revision !== command.revision) return { profile, status: 'stale' };
      return { profile: { ...collectionProfile(), revision: profile.revision + 1, saveEpoch: createSaveId() }, status: 'restarted' };
    }
    if (command?.type === 'enable-cheats') {
      if (profile.cheats?.enabled) return { profile, status: 'cheats-enabled' };
      if (profile.revision !== command.revision) return { profile, status: 'stale' };
      return { profile: { ...profile, revision: profile.revision + 1, cheats: { enabled: true } }, status: 'cheats-enabled' };
    }
    if (['cheat-option', 'unlock-gear'].includes(command?.type)) {
      if (!profile.cheats?.enabled || profile.saveEpoch !== command.saveEpoch) return { profile, status: 'stale' };
      if (command.type === 'unlock-gear') {
        const owned = [...new Set([...profile.owned, ...shopItems.map(item => item.id)])];
        return { profile: { ...profile, revision: profile.revision + 1, owned }, status: 'gear-unlocked' };
      }
      if (!cheatOptions.includes(command.id) || typeof command.enabled !== 'boolean') return { profile, status: 'invalid' };
      return { profile: { ...profile, revision: profile.revision + 1,
        cheats: { ...profile.cheats, [command.id]: command.enabled } }, status: 'cheats-updated' };
    }
    if (['collect-fish', 'collect-catch', 'collect-quest'].includes(command?.type)) return claimLakeReward(profile, command);
    if (['buy', 'equip', 'unequip'].includes(command?.type)) return changeTackle(profile, command);
    return { profile, status: 'invalid' };
  });
  if (command?.type === 'end-day') return withLandingLock(update);
  if (command?.type === 'start-over') return withLandingLock(async () => {
    const result = await update();
    if (result.status === 'restarted') {
      // The confirmed reset discards old journals, including unreadable ones.
      try {
        for (let index = localStorage.length - 1; index >= 0; index--) {
          const key = localStorage.key(index);
          if (key?.startsWith(landingJournalPrefix)) localStorage.removeItem(key);
        }
      } catch { /* The new save epoch still prevents old valid journals from paying out. */ }
    }
    return result;
  });
  return update();
}
