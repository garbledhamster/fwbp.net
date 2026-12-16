import test from 'node:test';
import assert from 'node:assert/strict';
import { changeTipUp } from './profile.mjs';
import { campaignGoals } from './rules.mjs';
import { lureTip } from './species-catalog.mjs';
const fresh = () => ({ owned: ['live-minnow'], revision: 3, elapsedMs: 100, day: { id: 'day', opened: ['A3'], currentSpot: 'A3', rosters: { A3: [] } } });
const act = (profile, type, extra = {}) => changeTipUp(profile, { type, dayId: 'day', cellId: 'A3', id: 'flag', bait: 'hotdog', index: 0, elapsedMs: 100, ...extra });
test('set a hot dog tip-up in the existing hole without drilling', () => {
  const result = act(fresh(), 'set-tip');
  assert.equal(result.status, 'tip-set');
  assert.equal(result.profile.day.tipUp.cellId, 'A3');
  assert.equal(result.profile.day.tipHole, undefined);
  assert.equal(act(fresh(), 'set-tip', { bait: 'sucker' }).status, 'invalid');
});
test('the Campaign walleye clue recommends an available bait', () => {
  assert.match(campaignGoals.find(goal => goal.speciesId === 'walleye').clue, /minnow/i);
  for (const species of ['walleye', 'smallmouth']) assert.equal(lureTip(species).lure, 'minnow');
});
