import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, start } from './rules.mjs';
import { shopItems } from './profile.mjs';

const finesseHook = { lure: 'jig', windowMs: 200 };
const biteAt = 1300;

function tryHook({ species = .05, lure = 'jig', campaign, delay, practice = false }) {
  const rolls = [species, .2, .5, .4, .1];
  let draw = 0;
  const run = start(1000, () => rolls[draw++ % rolls.length], undefined, { campaign, practice });
  const bite = apply(run, { action: 'jig', lure }, biteAt);
  assert.equal(bite.stage, 'bite');
  const outcome = apply(run, { action: 'reel' }, biteAt + delay);
  return { window: bite.window, stage: outcome.stage };
}

test('the Fine-wire hook grants 200 ms with Jig only', () => {
  assert.deepEqual(tryHook({ campaign: {}, delay: 2300 }), {
    window: { from: 550, until: 2100 }, stage: 'seek',
  });
  assert.deepEqual(tryHook({ campaign: { hook: finesseHook }, delay: 2300 }), {
    window: { from: 550, until: 2300 }, stage: 'fight',
  });
  assert.equal(tryHook({ campaign: { hook: finesseHook }, delay: 2301 }).stage, 'seek');
  assert.deepEqual(tryHook({ species: .55, lure: 'minnow', campaign: { hook: finesseHook }, delay: 2200 }), {
    window: { from: 550, until: 2100 }, stage: 'seek',
  });
});

test('Line Control widens the window with any lure and stacks with the equipped hook', () => {
  assert.deepEqual(tryHook({ species: .55, lure: 'minnow', campaign: { lineControlRank: 1 }, delay: 2450 }), {
    window: { from: 550, until: 2450 }, stage: 'fight',
  });
  const campaign = { hook: finesseHook, lineControlRank: 1 };
  assert.deepEqual(tryHook({ campaign, delay: 2650 }), {
    window: { from: 550, until: 2650 }, stage: 'fight',
  });
  assert.equal(tryHook({ campaign, delay: 2651 }).stage, 'seek');
  assert.equal(tryHook({ campaign, delay: 549 }).stage, 'seek', 'neither upgrade opens the window early');
});

test('Practice uses Campaign hook timing while Ranked retains its own window', () => {
  assert.deepEqual(tryHook({ practice: true, delay: 2101 }), {
    window: { from: 520, until: 2920, buffer: 220 }, stage: 'fight',
  });
  assert.deepEqual(tryHook({ practice: false, delay: 2101 }), {
    window: { from: 550, until: 2100 }, stage: 'seek',
  });
});

test('legacy minnow hook and bait add their timing to Hot dog locally', () => {
  const gear = { hook: { lure: 'minnow', windowMs: 200 }, baits: [{ lure: 'minnow', windowMs: 250 }] };
  assert.deepEqual(tryHook({ species: .55, lure: 'hotdog', campaign: gear, delay: 2550 }), {
    window: { from: 550, until: 2550 }, stage: 'fight',
  });
  assert.deepEqual(tryHook({ species: .55, lure: 'hotdog', campaign: gear, practice: true, delay: 3370 }), {
    window: { from: 520, until: 3370, buffer: 220 }, stage: 'fight',
  });
});


test('legacy purchased bait retains its price, identity and timing in Campaign and Practice', () => {
  const bait = shopItems.find(item => item.id === 'live-minnow');
  assert.equal(bait.name, 'Hot dog upgrade');
  assert.equal(bait.cost, 75);
  assert.equal(bait.level, 10);
  assert.equal(bait.windowMs, 250);
  for (const [practice, limit] of [[false, 2350], [true, 3170]]) {
    assert.equal(tryHook({ species: .55, lure: 'hotdog', campaign: { baits: [bait] }, practice, delay: limit }).stage, 'fight');
    assert.equal(tryHook({ species: .55, lure: 'hotdog', campaign: { baits: [bait] }, practice, delay: limit + 1 }).stage, 'seek');
  }
  assert.equal(tryHook({ species: .55, lure: 'minnow', delay: 2101 }).stage, 'seek', 'Ranked keeps its existing timing');
});
