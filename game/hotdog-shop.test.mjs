import test from 'node:test';
import assert from 'node:assert/strict';
import { changeTipUp, campaignGoal, shopAvailability, shopItems, changeTackle, hotDogEquipped } from './profile.mjs';
import { lureTip } from './species-catalog.mjs';

const dog = shopItems.find(item => item.id === 'live-minnow');
const start = { revision: 2, coins: 100, awards: {}, owned: [], equipped: {}, goalCatches: ['a', 'b'],
  elapsedMs: 0, day: { id: 'day', opened: ['A3'], currentSpot: 'A3' } };
const change = (p, type) => changeTackle(p, { type, id: dog.id, revision: p.revision });
const flag = (p, bait) => changeTipUp(p, { type: 'set-tip', dayId: 'day', cellId: 'A3', id: 'flag', bait, index: 0, elapsedMs: 100 });

test('100 coins buys Hot dog once and leaves Minnow until the player equips it', () => {
  assert.equal(shopAvailability(start, dog).status, 'available');
  assert.equal(change({ ...start, coins: 99 }, 'buy').status, 'unaffordable');
  assert.equal(change(start, 'equip').status, 'not-owned');
  assert.equal(flag(start, 'hotdog').status, 'invalid');
  assert.equal(flag(start, 'sucker').status, 'tip-set');
  const bought = change(start, 'buy');
  assert.equal(bought.status, 'bought');
  const saved = structuredClone(bought.profile);
  assert.equal(saved.coins, 0);
  assert.equal(change(saved, 'buy').status, 'already-owned');
  assert.equal(hotDogEquipped(saved), false);
  assert.match(campaignGoal(saved).clue, /minnow/i);
  assert.equal(flag(saved, 'hotdog').status, 'invalid');
  const active = change(saved, 'equip').profile;
  assert.equal(hotDogEquipped(active), true);
  assert.equal(shopAvailability(active, dog).status, 'equipped');
  assert.equal(active.coins, 0);
  assert.match(campaignGoal(active).clue, /hot dog/i);
  assert.equal(flag(active, 'hotdog').status, 'tip-set');
  assert.equal(flag(active, 'sucker').status, 'invalid');
  assert.equal(change(active, 'equip').status, 'already-equipped');
  assert.equal(changeTackle(active, { type: 'equip', id: dog.id, revision: saved.revision }).status, 'stale');
  assert.equal(hotDogEquipped(change(active, 'unequip').profile), false);
  assert.equal(lureTip('walleye').lure, 'minnow');
  assert.equal(lureTip('walleye', true).lure, 'hotdog');
});

test('v101 owners keep Hot dog equipped and older flags still land after a bait change', () => {
  const old = { ...start, owned: [dog.id] };
  assert.equal(hotDogEquipped(old), true);
  assert.equal(change(old, 'buy').status, 'already-owned');
  const armed = flag(old, 'hotdog').profile;
  const switched = change(armed, 'unequip').profile;
  assert.equal(switched.coins, 100);
  assert.equal(switched.day.tipUp.bait, 'hotdog');
  assert.equal(hotDogEquipped(switched), false);
});
