import test from 'node:test';
import assert from 'node:assert/strict';
import { changeTipUp, updateDay } from './profile.mjs';
test.before(() => { globalThis.localStorage = { length: 0 }; });

const fresh = () => ({
  revision: 3, coins: 0, owned: ['starter-license'], equipped: {}, awards: {}, collectionAwards: {},
  caughtSpecies: [], elapsedMs: 100, day: { id: 'day', allowance: 2, opened: ['A3'], currentSpot: 'A3',
    rosters: { A3: [{ key: 'rod', speciesId: 'perch', lane: 0, sizeRoll: .3 }] } },
});
const act = (profile, type, extra = {}) => changeTipUp(profile, {
  type, dayId: 'day', cellId: 'A3', id: 'flag', bait: 'hotdog', index: 0, elapsedMs: 100, ...extra,
});
const drilled = () => act(fresh(), 'drill-tip').profile;
const set = (bait = 'hotdog') => act(drilled(), 'set-tip', { bait }).profile;

test('a second hole needs drilling and takes only the two tip-up baits', () => {
  assert.equal(act(fresh(), 'set-tip').status, 'no-tip-hole');
  assert.equal(act(fresh(), 'drill-tip', { cellId: 'B3' }).status, 'spot-changed');
  const p = drilled();
  assert.equal(act(p, 'set-tip', { bait: 'spoon' }).status, 'invalid');
  assert.equal(act(p, 'set-tip').status, 'tip-set');
  assert.equal(act(set(), 'set-tip', { id: 'again' }).status, 'tip-busy');
  assert.equal(act(set(), 'clear-tip', { id: 'old' }).status, 'tip-changed');
  assert.equal(act(set(), 'clear-tip').profile.day.tipUp, undefined);
});

for (const bait of ['hotdog', 'sucker']) test(bait + ' flag survives reload and pays once without spending a rod fish', () => {
  const p = structuredClone(set(bait));
  assert.equal(p.day.attempts, undefined);
  assert.equal(act(p, 'land-tip', { elapsedMs: 12099 }).status, 'tip-waiting');
  const cmd = { elapsedMs: 12100 };
  const result = act(p, 'land-tip', cmd);
  assert.equal(result.status, 'awarded');
  const saved = result.profile;
  assert.equal(saved.day.attempts.length, 1);
  assert.deepEqual(saved.day.rosters, fresh().day.rosters);
  assert.deepEqual(saved.day.catchKeys, Object.keys(saved.awards));
  const fish = saved.landedFish[saved.day.catchKeys[0]];
  assert.equal(fish.tipBait, bait);
  assert.ok((bait === 'hotdog' ? ['pike', 'muskie'] : ['pike', 'muskie', 'walleye']).includes(fish.speciesId));
  assert.equal(saved.day.tipUp, undefined);
  assert.equal(act(saved, 'land-tip', cmd).profile, saved);
  assert.equal(act(p, 'land-tip', { ...cmd, index: 1 }).status, 'attempt-stale');
  assert.equal(act(p, 'land-tip', { ...cmd, dayId: 'other' }).status, 'stale-day');
});

test('setup after a paid jig preserves the rod receipt and rejects a stale tab', () => {
  const p = fresh();
  p.day.attempts = ['rod:0'];
  assert.equal(act(p, 'drill-tip').status, 'attempt-stale');
  const hole = act(p, 'drill-tip', { index: 1 }).profile;
  const armed = act(hole, 'set-tip', { index: 1 }).profile;
  assert.deepEqual(armed.day.attempts, ['rod:0']);
  assert.equal(armed.day.tipUp.bait, 'hotdog');
  const saved = act(armed, 'land-tip', { index: 1, elapsedMs: 12100 }).profile;
  assert.deepEqual(saved.day.attempts, ['rod:0', 'tip-flag:1']);
});

test('a full day cannot be extended by a tip-up or carry its flag forward', () => {
  const p = set();
  p.day.attempts = Array(6).fill('spent');
  assert.equal(act(p, 'land-tip', { elapsedMs: 12100, index: 6 }).status, 'attempt-stale');
  assert.equal(updateDay(p, { type: 'end-day', dayId: 'day' }).profile.day, undefined);
});
