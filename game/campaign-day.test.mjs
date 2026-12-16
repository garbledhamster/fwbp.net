import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from './profile.mjs';
const { updateDay, award, dailyQuestLead, dailyRareLead, campaignDayAnglers } = api;
test('campaign day APIs are available', () => assert.equal(typeof api.dailyRareLead, 'function'));

const profile = (allowance = 4) => ({ revision: 1, coins: 0, owned: ['starter-license'], equipped: {}, awards: {}, collectionAwards: {}, caughtSpecies: [], elapsedMs: 0, drilledHoles: 0, day: { id: 'test-day', allowance, opened: [], rosters: {} } });
const open = (p, cellId, drilled = true) => updateDay(p, { type: 'open-hole', dayId: p.day.id, cellId, drilled });

test('a day reserves a stable trophy and keeps it until its saved award', () => {
  let p = profile();
  p = updateDay({ ...p, day: undefined }, { type: 'begin-day' }).profile;
  const rare = p.day.rare;
  assert.ok(rare?.fishKey);
  assert.ok(rare.roster.some(f => f.key === rare.fishKey && f.sizeRoll >= .86));
  const opened = open(p, rare.cellId).profile;
  assert.deepEqual(opened.day.rosters[rare.cellId], rare.roster);
  assert.equal(dailyRareLead(opened).cellId, rare.cellId);
  const command = { key: 'outing:0', outcome: 'landed', mode: 'campaign', speciesId: rare.speciesId, dayId: p.day.id, cellId: rare.cellId, fishKey: rare.fishKey, catch: { points: 10 } };
  const caught = award(opened, command);
  assert.equal(caught.status, 'awarded');
  assert.equal(caught.profile.day.rare.landedKey, command.key);
  assert.equal(award(caught.profile, command).status, 'duplicate-award');
  assert.equal(dailyRareLead(caught.profile).cellId, undefined);
});

test('fresh drilled holes grow stable population within the allowance cap', () => {
  let p = updateDay({ ...profile(), day: undefined, drilledHoles: 12 }, { type: 'begin-day' }).profile;
  const initial = campaignDayAnglers(p.day);
  assert.equal(initial.length, 1);
  const rare = p.day.rare.cellId;
  const cell = ['A3', 'E4', 'B1', 'C1'].find(id => id !== rare && !initial.some(a => a.cellId === id));
  p = open(p, cell).profile;
  assert.equal(p.day.manualDrills, 1);
  assert.equal(campaignDayAnglers(p.day).length, 3);
  assert.ok(campaignDayAnglers(p.day).every(a => a.cellId !== cell && a.cellId !== rare));
  assert.deepEqual(campaignDayAnglers(open(p, cell).profile.day), campaignDayAnglers(p.day));
});

test('quest lead respects actual roster, availability, attempts and Chicago quest completion', () => {
  const p = profile();
  p.day.opened = ['A3']; p.day.rosters.A3 = [{ key: 'f', speciesId: 'perch', lane: 0, sizeRoll: .2 }];
  const now = new Date('2026-12-06T18:00:00Z');
  assert.equal(dailyQuestLead(p, now).cellId, 'A3');
  assert.match(dailyQuestLead(p, now).message, /2 yellow perch.*15 coins.*A3/);
  const one = { ...p, dailyQuest: { day: '2026-12-06', count: 1, claimed: false } };
  assert.match(dailyQuestLead(one, now).message, /1 more yellow perch.*15 coins.*A3/);
  const noSpot = dailyQuestLead({ ...one, day: { ...p.day, attempts: Array(6).fill('x') } }, now);
  assert.match(noSpot.message, /1 more yellow perch.*15 coins/);
  assert.doesNotMatch(noSpot.message, /A3/);
  assert.equal(dailyQuestLead({ ...p, dailyQuest: { day: '2026-12-06', count: 2, claimed: false } }, now).cellId, undefined);
  assert.equal(dailyQuestLead({ ...p, day: { ...p.day, attempts: Array(6).fill('x') } }, now).cellId, undefined);
});

test('new days provide a real perch lead and do not crowd it', () => {
  const p = updateDay({ ...profile(), day: undefined }, { type: 'begin-day' }).profile;
  const lead = dailyQuestLead(p);
  assert.ok(lead.cellId);
  assert.equal(campaignDayAnglers(p.day).some(a => a.cellId === lead.cellId), false);
  const opened = open(p, lead.cellId).profile;
  assert.ok(opened.day.rosters[lead.cellId].some(f => f.speciesId === 'perch'));
});

test('manual drill count excludes assisted openings and cap is based on starting allowance', () => {
  for (const [drilledHoles, expected] of [[0, 1], [16, 4]]) {
    let p = updateDay({ ...profile(), day: undefined, drilledHoles }, { type: 'begin-day' }).profile;
    const nextCell = () => ['B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2', 'B3'].find(id => !p.day.opened.includes(id) && !campaignDayAnglers(p.day).some(a => a.cellId === id) && id !== p.day.rare?.cellId);
    p = open(p, nextCell(), false).profile;
    assert.equal(p.day.manualDrills, 0);
    assert.equal(campaignDayAnglers(p.day).length, 1);
    while (p.day.opened.length < p.day.allowance && (p.day.manualDrills ?? 0) < 2) p = open(p, nextCell()).profile;
    assert.equal(campaignDayAnglers(p.day).length, expected);
  }
});

test('extra anglers block travel and reopening while legacy guest remains represented', () => {
  const p = profile();
  p.day.guest = { cellId: 'B1' }; p.day.anglers = [{ cellId: 'C1' }];
  assert.deepEqual(campaignDayAnglers(p.day).map(a => a.cellId), ['B1', 'C1']);
  assert.equal(open(p, 'C1').status, 'guest-occupied');
  assert.equal(api.completeTravel(p, { dayId: p.day.id, cellId: 'C1', tripId: 'trip', modeId: 'walk', coins: 0 }).status, 'guest-occupied');
});

test('rare opportunity remains after another catch and a missed attempt', () => {
  let p = updateDay({ ...profile(), day: undefined }, { type: 'begin-day' }).profile;
  const rare = p.day.rare;
  p = open(p, rare.cellId).profile;
  const other = p.day.rosters[rare.cellId].find(f => f.key !== rare.fishKey);
  p = award(p, { key: 'outing:0', outcome: 'landed', mode: 'campaign', speciesId: other.speciesId, dayId: p.day.id, cellId: rare.cellId, fishKey: other.key, catch: { points: 10 } }).profile;
  assert.equal(p.day.rare.landedKey, undefined);
  assert.equal(dailyRareLead(p).cellId, rare.cellId);
});
