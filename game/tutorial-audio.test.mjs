import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceLineFight, advanceTutorialBite, apply, publicRun, startTutorial } from './rules.mjs';

test('cue practice holds the hook window and advances the fight only on actions', () => {
  const run = startTutorial(0, 'untimed');
  const bite = apply(run, { action: 'jig', lure: 'jig' }, 100);
  assert.equal(bite.stage, 'bite');
  assert.equal(bite.window.until, Infinity);
  assert.equal(advanceTutorialBite(run, 1_500_000), false);
  const hook = apply(run, { action: 'reel' }, 1_500_000);
  assert.equal(hook.stage, 'fight');
  assert.equal(hook.fight.tight, true);
  assert.equal(advanceLineFight(run, 1_600_000), false);
  const eased = apply(run, { action: 'loosen' }, 1_600_000);
  assert.equal(eased.fight.tight, false);
});

test('timed audio tutorial adds two seconds and returns to Jig after a miss', () => {
  const existing = publicRun(startTutorial(0)).window;
  const run = startTutorial(0, 'timed');
  const bite = apply(run, { action: 'jig', lure: 'jig' }, 100);
  assert.equal(bite.window.from, existing.from);
  assert.equal(bite.window.until, existing.until + 2000);
  assert.equal(advanceTutorialBite(run, 100 + bite.window.until), false);
  assert.equal(advanceTutorialBite(run, 101 + bite.window.until), true);
  assert.equal(publicRun(run).reaction, 'slipped-hook');
  assert.equal(apply(run, { action: 'jig', lure: 'jig' }, 102 + bite.window.until).stage, 'bite');
});
