import test from 'node:test';
import assert from 'node:assert/strict';
import { shopItems, updateDay } from './profile.mjs';

test.before(() => { globalThis.localStorage = { length: 0 }; });

const dayId = 'test-day';
const starter = ['starter-line', 'starter-hook', 'hand-auger'];
const profile = owned => ({
  revision: 1, owned, equipped: {}, coins: 0, awards: {},
  day: { id: dayId, allowance: 2, opened: [], rosters: {} },
});
const endDay = saved => updateDay(saved, { type: 'end-day', dayId });
const change = (saved, action, details) => updateDay(saved, { type: 'pack-gear', dayId, action, ...details });
const place = (saved, itemId, x, y, rotated = false) => change(saved, 'place', { itemId, x, y, rotated });
const nextDay = saved => updateDay(saved, { type: 'next-day', dayId });
const packingFor = saved => saved.gearPacking;

test('ending the day snapshots owned gear and blocks the next day until it is packed', () => {
  const ended = endDay(profile([...starter, 'starter-license', 'line-control'])).profile;
  assert.equal(ended.day, undefined);
  assert.deepEqual(packingFor(ended).items.map(item => item.id), starter);
  assert.equal(nextDay(ended).status, 'packing-pending');
  const partlyPacked = place(ended, 'starter-line', 0, 0).profile;
  assert.equal(endDay(partlyPacked).profile, partlyPacked, 'retrying End Day preserves packing progress');
  assert.equal(change(partlyPacked, 'finish').status, 'packing-incomplete');
  assert.equal(place(partlyPacked, 'starter-hook', 1, 0).status, 'packing-no-fit');
  assert.equal(place(partlyPacked, 'hand-auger', 3, 1).status, 'packing-no-fit');
  assert.equal(place(partlyPacked, 'unknown-gear', 1, 2).status, 'invalid');
  const serialized = JSON.parse(JSON.stringify(partlyPacked));
  const withAuger = place(serialized, 'hand-auger', 3, 0, true).profile;
  const withHook = place(withAuger, 'starter-hook', 2, 0).profile;
  const finished = change(withHook, 'finish');
  assert.equal(finished.status, 'packing-finished');
  assert.deepEqual(finished.profile.packedGear.placements['hand-auger'], { x: 3, y: 0, rotated: true });
  assert.equal(change(finished.profile, 'finish').profile, finished.profile);
  const tomorrow = nextDay(finished.profile).profile;
  assert.notEqual(tomorrow.day.id, dayId);
  assert.equal(tomorrow.dayRecap, undefined);
  assert.deepEqual(tomorrow.packedGear, finished.profile.packedGear);
  assert.equal(change(tomorrow, 'reset').status, 'stale-day');
});

test('every current gear item can fit in one actual Campaign case', () => {
  const full = endDay(profile(shopItems.map(item => item.id))).profile;
  assert.equal(packingFor(full).items.length, 14);
  const layout = [
    ['fish-finder', 0, 0], ['hand-auger', 2, 0], ['cordless-auger', 2, 1],
    ['starter-hook', 5, 0], ['finesse-hook', 5, 1], ['octopus-hook', 5, 2],
    ['brushless-auger', 0, 2], ['starter-line', 3, 2], ['stronger-line', 0, 3],
    ['pro-line', 2, 3], ['underwater-camera', 4, 3], ['pro-hook', 0, 4],
    ['waxworm-bait', 1, 4], ['live-minnow', 2, 4],
  ];
  let saved = full;
  for (const [id, x, y] of layout) {
    const move = place(saved, id, x, y);
    assert.equal(move.status, 'packing-updated', id);
    saved = move.profile;
  }
  assert.equal(change(saved, 'finish').status, 'packing-finished');
});

test('old recaps can start the next day and clearing or taking out gear retains the kit', () => {
  const legacy = { ...profile(starter), day: undefined, dayRecap: { id: dayId, earned: 0, catchKeys: [] } };
  assert.equal(nextDay(legacy).status, 'day-started');
  const ended = endDay(profile(starter)).profile;
  const line = place(ended, 'starter-line', 0, 0).profile;
  const both = place(line, 'starter-hook', 3, 0).profile;
  const removed = change(both, 'remove', { itemId: 'starter-line' }).profile;
  assert.deepEqual(Object.keys(packingFor(removed).placements), ['starter-hook']);
  const cleared = change(removed, 'reset').profile;
  assert.deepEqual(packingFor(cleared).items.map(item => item.id), starter);
  assert.deepEqual(packingFor(cleared).placements, {});
});

test('packing survives an older build advancing and discarding the recap', () => {
  const ended = endDay(profile(starter)).profile;
  const startedPacking = place(ended, 'starter-line', 0, 0).profile;
  const next = { ...startedPacking, day: profile(starter).day };
  next.day.id = 'newer-day';
  delete next.dayRecap;
  assert.deepEqual(packingFor(next).placements['starter-line'], { x: 0, y: 0, rotated: false });
  const withHook = place(next, 'starter-hook', 3, 0).profile;
  const withAuger = place(withHook, 'hand-auger', 0, 1).profile;
  const finished = change(withAuger, 'finish').profile;
  assert.equal(finished.day.id, 'newer-day');
  assert.equal(finished.gearPacking, undefined);
  assert.equal(finished.packedGear.dayId, dayId);
});
