import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeDrillLimit, advanceDrill, augers, drillPasses, drillPhase, drillPressure, newDrillRound, pressDrill, releaseDrill } from './drilling.mjs';
import { drillingPractice } from './profile.mjs';

test('each upgraded auger has a faster cut without changing the daily capacity', () => {
  const time = (auger, depth) => drillPasses(auger, depth).reduce((sum, pass) => sum + pass.taps * 200 + pass.holdMs, 0);
  for (const depth of [10, 15, 30]) {
    const [hand, cordless, brushless] = augers.map(auger => time(auger, depth));
    assert.ok(hand < activeDrillLimit && hand > cordless && cordless > brushless);
  }
  for (const [drilledHoles, slots] of [[0, 2], [2, 2], [3, 3], [8, 4], [16, 5]]) {
    assert.equal(drillingPractice({ drilledHoles }).allowance, slots);
  }
  assert.equal(drillingPractice({ skillRanks: { drilling: 40 } }).allowance, 4);
});

test('a short or canceled hold cannot clear a pass, and holding through a completed pass cannot score a tap', () => {
  const round = newDrillRound([{ taps: 1, holdMs: 500 }, { taps: 1, holdMs: 500 }]);
  pressDrill(round, 100);
  releaseDrill(round, 200);
  assert.equal(drillPhase(round), 'hold');
  pressDrill(round, 300);
  assert.equal(drillPressure(round, 550), .5);
  releaseDrill(round, 550);
  assert.equal(round.pass, 0);
  pressDrill(round, 600);
  releaseDrill(round, 1100, true);
  assert.equal(round.pass, 0);
  pressDrill(round, 1200);
  advanceDrill(round, 1700);
  assert.equal(round.pass, 1);
  releaseDrill(round, 1850);
  assert.equal(round.taps, 0);
  pressDrill(round, 1900);
  releaseDrill(round, 2000);
  pressDrill(round, 2200);
  advanceDrill(round, 2700);
  assert.equal(round.result, 'manual');
});

test('the round ends at the limit and idle input earns no finish', () => {
  const active = newDrillRound(drillPasses(augers[0], 15));
  pressDrill(active, 100);
  advanceDrill(active, 100 + activeDrillLimit - 1);
  assert.equal(active.result, null);
  advanceDrill(active, 100 + activeDrillLimit);
  assert.equal(active.result, 'assisted');

  const idle = newDrillRound(drillPasses(augers[0], 15));
  pressDrill(idle, 100);
  releaseDrill(idle, 200);
  advanceDrill(idle, 100 + activeDrillLimit);
  assert.equal(idle.result, 'idle');
});

test('one-hold cutting pauses on release and finishes manually after resuming', () => {
  const round = newDrillRound(drillPasses(augers[0], 15), { oneHold: true });
  pressDrill(round, 100);
  advanceDrill(round, 1100);
  assert.ok(drillPressure(round, 1100) > 0);
  releaseDrill(round, 1100);
  const partial = drillPressure(round, 1500);
  assert.ok(partial > 0 && partial < 1);
  pressDrill(round, 1600);
  advanceDrill(round, 4000);
  assert.equal(round.result, 'manual');
});

test('canceled one-hold input does not finish and idle times out without assistance', () => {
  const round = newDrillRound(drillPasses(augers[0], 15), { oneHold: true });
  pressDrill(round, 100);
  releaseDrill(round, 700, true);
  advanceDrill(round, 100 + activeDrillLimit);
  assert.equal(round.result, 'idle');
});
