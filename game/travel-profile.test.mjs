import test from 'node:test';
import assert from 'node:assert/strict';
import * as profile from './profile.mjs';

const base = () => ({ revision: 1, saveEpoch: 'epoch-1', coins: 10,
  owned: ['starter-license'], elapsedMs: 123, travel: { owned: ['walk', 'snowdog'], equipped: 'snowdog', receipts: {} },
  day: { id: 'day-1', allowance: 2, opened: [], rosters: {}, attempts: ['attempt'] } });
const trip = { dayId: 'day-1', cellId: 'A3', tripId: 'trip-1', modeId: 'snowdog', coins: 1, saveEpoch: 'epoch-1' };

test('a valid trip credits once while preserving fishing state', () => {
  assert.equal(typeof profile.completeTravel, 'function');
  const original = base();
  const result = profile.completeTravel(original, trip);
  assert.equal(result.status, 'travel-arrived');
  assert.equal(result.profile.coins, 11);
  assert.deepEqual(result.profile.day, { ...original.day, currentSpot: 'A3', arrivalTrip: 'trip-1' });
  assert.equal(result.profile.elapsedMs, 123);
  const retry = profile.completeTravel(result.profile, trip);
  assert.equal(retry.status, 'travel-arrived');
  assert.equal(retry.profile.coins, 11);
});

test('replayed trip cannot change destination, mode, amount or save epoch', () => {
  const first = profile.completeTravel(base(), trip).profile;
  for (const changed of [{ cellId: 'E4' }, { modeId: 'truck' }, { coins: 0 }, { saveEpoch: 'old' }]) {
    const result = profile.completeTravel(first, { ...trip, ...changed });
    assert.notEqual(result.status, 'travel-arrived');
    assert.equal(result.profile.coins, 11);
  }
});

test('arrival rejects stale day, missing permit, occupied or quiet holes and exhausted allowance', () => {
  const cases = [
    [{ ...base(), day: { ...base().day, id: 'other' } }, 'stale-day'],
    [{ ...base(), owned: [] }, 'permit-required'],
    [{ ...base(), day: { ...base().day, guest: { cellId: 'A3' } } }, 'guest-occupied'],
    [{ ...base(), day: { ...base().day, opened: ['A3'], rosters: { A3: [] } } }, 'hole-quiet'],
    [{ ...base(), day: { ...base().day, opened: ['E4'], allowance: 1 } }, 'daily-limit'],
  ];
  for (const [saved, status] of cases) {
    const result = profile.completeTravel(saved, trip);
    assert.equal(result.status, status);
    assert.equal(result.profile.coins, 10);
  }
});

test('invalid coin counts, unowned modes and invalid trips never credit', () => {
  for (const changed of [{ coins: -1 }, { coins: 1.5 }, { coins: Number.MAX_SAFE_INTEGER },
    { modeId: 'truck' }, { cellId: 'no-cell' }, { tripId: '' }, { saveEpoch: 'other' }]) {
    const result = profile.completeTravel(base(), { ...trip, ...changed });
    assert.notEqual(result.status, 'travel-arrived');
    assert.equal(result.profile.coins, 10);
  }
});

test('legacy profiles can walk without changing fishing state', () => {
  const saved = base();
  delete saved.travel;
  const result = profile.completeTravel(saved, { ...trip, modeId: 'walk', coins: 0 });
  assert.equal(result.status, 'travel-arrived');
  assert.equal(result.profile.coins, saved.coins);
  assert.deepEqual(result.profile.travel.owned, ['walk']);
  assert.deepEqual(result.profile.day, { ...saved.day, currentSpot: 'A3', arrivalTrip: 'trip-1' });
});

test('travel to an existing open hole preserves its fish and allowance', () => {
  const saved = base();
  saved.day = { ...saved.day, opened: ['A3'], allowance: 1, rosters: { A3: [{ key: 'fish-1' }] } };
  const result = profile.completeTravel(saved, trip);
  assert.equal(result.status, 'travel-arrived');
  assert.deepEqual(result.profile.day, { ...saved.day, currentSpot: 'A3', arrivalTrip: 'trip-1' });
});

test('a finder can reach an open quiet hole without drawing new fish', () => {
  const saved = base();
  saved.day = { ...saved.day, opened: ['A3'], allowance: 1, rosters: { A3: [] } };
  const result = profile.completeTravel(saved, { ...trip, modeId: 'walk', coins: 0, scout: true });
  assert.equal(result.status, 'travel-arrived');
  assert.deepEqual(result.profile.day, { ...saved.day, currentSpot: 'A3', arrivalTrip: 'trip-1' });
});

test('legacy days pick their latest same-day arrival or last drilled hole', () => {
  const saved = base();
  saved.day.opened = ['A3'];
  assert.equal(profile.currentCampaignSpot(saved).id, 'A3');
  saved.travel.receipts = {
    first: trip,
    second: { ...trip, cellId: 'E4' },
    earlierDay: { ...trip, dayId: 'earlier', cellId: 'B3' },
  };
  assert.equal(profile.currentCampaignSpot(saved).id, 'E4');
  assert.equal(profile.currentCampaignSpot({ ...saved, day: undefined }), undefined);
});

test('retrying an old arrival keeps the newer current spot', () => {
  const first = profile.completeTravel(base(), trip).profile;
  const second = profile.completeTravel(first, { ...trip, tripId: 'trip-2', modeId: 'walk', cellId: 'E4', coins: 0 }).profile;
  const retry = profile.completeTravel(second, trip);
  assert.equal(retry.status, 'travel-arrived');
  assert.equal(retry.profile.day.currentSpot, 'E4');
  assert.equal(retry.profile.day.arrivalTrip, 'trip-2');
  assert.equal(retry.profile.coins, 11);
});

test('an unacknowledged new trip cannot overwrite a later arrival', () => {
  const first = profile.completeTravel(base(), trip).profile;
  const newer = profile.completeTravel(first, { ...trip, tripId: 'trip-2', cellId: 'E4', coins: 0, originArrival: 'trip-1' }).profile;
  const stale = profile.completeTravel(newer, { ...trip, tripId: 'lost-trip', cellId: 'B3', coins: 0, originArrival: 'trip-1' });
  assert.equal(stale.status, 'spot-changed');
  assert.deepEqual(stale.profile, newer);
  assert.equal(stale.profile.day.arrivalTrip, 'trip-2');
  assert.equal(Object.hasOwn(stale.profile.travel.receipts, 'lost-trip'), false);
});

test('a changed arrival id refuses an in-flight drill even at the same spot', () => {
  const first = profile.completeTravel(base(), trip).profile;
  const returned = profile.completeTravel(first, { ...trip, tripId: 'trip-2', coins: 0, originArrival: 'trip-1' }).profile;
  const stale = profile.updateDay(returned, { type: 'open-hole', dayId: 'day-1', cellId: 'A3', drilled: true,
    requireCurrentSpot: true, saveEpoch: 'epoch-1', arrivalTrip: 'trip-1' });
  assert.equal(stale.status, 'spot-changed');
  assert.deepEqual(stale.profile, returned);
  assert.deepEqual(stale.profile.day.opened, []);
  const fresh = profile.updateDay(returned, { type: 'open-hole', dayId: 'day-1', cellId: 'A3', drilled: true,
    requireCurrentSpot: true, saveEpoch: 'epoch-1', arrivalTrip: 'trip-2' });
  assert.equal(fresh.status, 'hole-opened');
  assert.deepEqual(fresh.profile.day.opened, ['A3']);
});

test('receipt remains safe with special trip IDs and an overflowing wallet is rejected', () => {
  const saved = base();
  const result = profile.completeTravel(saved, { ...trip, tripId: '__proto__' });
  assert.equal(result.status, 'travel-arrived');
  assert.equal(profile.completeTravel(result.profile, { ...trip, tripId: '__proto__' }).profile.coins, 11);
  assert.equal(profile.completeTravel({ ...saved, coins: Number.MAX_SAFE_INTEGER }, trip).status, 'invalid-travel');
});

test('vehicle purchase charges once, requires Snowdog first, and preserves receipts', () => {
  assert.equal(typeof profile.changeVehicle, 'function');
  const saved = { ...base(), coins: 100, travel: { owned: ['walk'], equipped: 'walk', receipts: { previous: { coins: 1 } } } };
  assert.equal(profile.changeVehicle(saved, { type: 'buy-vehicle', vehicleId: 'snowmobile' }).reason, 'snowdog-required');
  const bought = profile.changeVehicle(saved, { type: 'buy-vehicle', vehicleId: 'snowdog' });
  assert.equal(bought.status, 'vehicle-bought');
  assert.equal(bought.profile.coins, 76);
  assert.deepEqual(bought.profile.travel.receipts, saved.travel.receipts);
  const retry = profile.changeVehicle(bought.profile, { type: 'buy-vehicle', vehicleId: 'snowdog' });
  assert.equal(retry.status, 'already-owned');
  assert.equal(retry.profile.coins, 76);
  assert.equal(profile.changeVehicle(bought.profile, { type: 'buy-vehicle', vehicleId: 'snowmobile' }).status, 'vehicle-bought');
});

test('vehicle equip persists a default and rejects unowned modes', () => {
  const saved = base();
  const equipped = profile.changeVehicle(saved, { type: 'equip-vehicle', vehicleId: 'walk' });
  assert.equal(equipped.status, 'vehicle-equipped');
  assert.equal(equipped.profile.travel.equipped, 'walk');
  assert.equal(profile.changeVehicle(equipped.profile, { type: 'equip-vehicle', vehicleId: 'walk' }).status, 'already-equipped');
  assert.equal(profile.changeVehicle(saved, { type: 'equip-vehicle', vehicleId: 'truck' }).status, 'not-owned');
});

test('vehicle purchase rejects insufficient funds and unknown IDs without mutating the wallet', () => {
  const saved = { ...base(), coins: 0, travel: { owned: ['walk'], equipped: 'walk', receipts: {} } };
  assert.equal(profile.changeVehicle(saved, { type: 'buy-vehicle', vehicleId: 'snowdog' }).status, 'unaffordable');
  assert.equal(profile.changeVehicle(saved, { type: 'buy-vehicle', vehicleId: 'bogus' }).status, 'invalid-vehicle');
  assert.equal(saved.coins, 0);
});
