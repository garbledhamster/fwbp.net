import test from 'node:test';
import assert from 'node:assert/strict';
import { createTravelState, steerTravel, advanceTravel, advanceTravelVisual, pullUpTravel, travelDistance } from './ice-travel-engine.mjs';
import { walkPose } from './ice-travel-art.mjs';
import { travelVehicles } from './ice-travel-catalog.mjs';

test('steering stays within three lanes and pause freezes the trip', () => {
  const state = createTravelState({ durationMs: 10000, maxCoins: 2 });
  steerTravel(state, -1); steerTravel(state, -1); steerTravel(state, -1);
  assert.equal(state.lane, 0);
  state.paused = true;
  advanceTravel(state, 5000);
  assert.equal(state.elapsed, 0);
  state.paused = false;
  advanceTravel(state, 1000);
  assert.equal(state.elapsed, 1000);
});

test('all rides ease into left and right turns without changing their game lane', () => {
  for (const { id, turnMs } of travelVehicles) {
    const state = createTravelState({ durationMs: 10000, modeId: id });
    steerTravel(state, -1);
    advanceTravelVisual(state, turnMs / 5, turnMs, false);
    assert.equal(state.lane, 0);
    assert.ok(state.visualLane > 0 && state.visualLane < 1);
    assert.ok(state.visualTurn < -.6);
    const leftPosition = state.visualLane;
    steerTravel(state, 1);
    assert.equal(state.visualLane, leftPosition);
    advanceTravelVisual(state, turnMs / 5, turnMs, false);
    assert.ok(state.visualTurn > 0);
    advanceTravelVisual(state, turnMs / 5, turnMs, false);
    assert.ok(state.visualLane > leftPosition && state.visualLane < 1);
    state.paused = true;
    const paused = { ...state };
    advanceTravelVisual(state, turnMs, turnMs, false);
    assert.deepEqual(state, paused);
    state.paused = false;
    advanceTravelVisual(state, turnMs * 5, turnMs, false);
    assert.equal(state.visualLane, 1);
    assert.equal(state.visualTurn, 0);
    steerTravel(state, 1);
    advanceTravelVisual(state, turnMs / 5, turnMs, true);
    assert.equal(state.visualLane, 2);
    assert.equal(state.visualTurn, 0);
    assert.equal(state.laneVelocity, 0);
  }
});

test('crossings produce no field coins or powered encounter stops', () => {
  for (const modeId of ['walk', 'snowdog', 'snowmobile']) {
    const state = createTravelState({ durationMs: 10000, maxCoins: 10, cellId: 'A3', modeId });
    assert.equal(state.objects.filter(object => object.kind === 'coin').length, 0);
    const visitors = state.objects.filter(object => ['camp', 'hole'].includes(object.kind));
    assert.ok(visitors.filter(object => object.kind === 'camp').length <= 1);
    assert.ok(visitors.filter(object => object.kind === 'hole').length <= 1);
    if (modeId !== 'walk') assert.equal(visitors.length, 0);
  }
});

test('a bump causes a brief recoverable slowdown', () => {
  const state = createTravelState({ durationMs: 10000, maxCoins: 0 });
  state.objects = [{ kind: 'hole', lane: 1, at: 0.1, resolved: false }];
  advanceTravel(state, 1100);
  assert.ok(state.bumpMs > 0);
  const elapsed = state.elapsed;
  advanceTravel(state, 100);
  assert.ok(state.elapsed - elapsed < 100);
  advanceTravel(state, 1000);
  assert.equal(state.bumpMs, 0);
});

test('declining a tent cannot reopen it at the same crossing position', () => {
  const state = createTravelState({ durationMs: 6410, modeId: 'walk', cellId: 'A3' });
  state.objects = [{ kind: 'camp', lane: 1, at: .64, resolved: false }];
  advanceTravel(state, 5000);
  assert.equal(state.encounter.kind, 'camp');
  state.encounter = null;
  advanceTravel(state, 2000);
  assert.equal(state.encounter, null);
  assert.equal(state.arrived, false);
  advanceTravel(state, 500);
  assert.equal(state.arrived, true);
});

test('each spot has a repeatable course with a clear opening', () => {
  const a = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'A3', modeId: 'walk' });
  const again = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'A3', modeId: 'walk' });
  const other = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'D1', modeId: 'walk' });
  assert.deepEqual(a.objects, again.objects);
  assert.notDeepEqual(a.objects, other.objects);
  assert.ok(a.objects.every(object => object.at >= .18));
});

test('only Walk has weak ice, with a rehearsable first patch and room to dodge', () => {
  for (const cellId of ['A3', 'E4']) {
    const walk = createTravelState({ durationMs: 6000, maxCoins: 0, cellId, modeId: 'walk' });
    const drive = createTravelState({ durationMs: 6000, maxCoins: 2, cellId, modeId: 'snowdog' });
    const patches = walk.objects.filter(object => object.kind === 'thin-ice');
    assert.ok(patches.length >= 1);
    assert.equal(patches[0].lane, 1);
    assert.ok(!drive.objects.some(object => object.kind === 'thin-ice'));
    for (const direction of [-1, 1]) {
      const state = createTravelState({ durationMs: 6000, maxCoins: 0, cellId, modeId: 'walk' });
      advanceTravel(state, (patches[0].at - .005) * state.durationMs);
      steerTravel(state, direction);
      advanceTravel(state, 100);
      assert.equal(state.recovery, null);
      assert.equal(state.objects.find(object => object.kind === 'thin-ice').resolved, true);
    }
  }
});

test('fall holds the same trip and recovers once into a clear adjacent lane', () => {
  const state = createTravelState({ durationMs: 10000, maxCoins: 0, cellId: 'E4', modeId: 'walk' });
  const patch = { kind: 'thin-ice', lane: 1, at: .2, resolved: false };
  state.objects = [
    patch,
    { kind: 'hole', lane: 0, at: .21, resolved: false },
    { kind: 'thin-ice', lane: 1, at: .2, resolved: false },
  ];
  advanceTravel(state, 2000);
  assert.equal(state.recovery.safeLane, 2);
  assert.equal(state.elapsed, 2000);
  assert.equal(state.lane, 1);
  steerTravel(state, 1);
  advanceTravel(state, 50000);
  assert.equal(state.elapsed, 2000);
  assert.equal(state.lane, 1);
  for (let i = 0; i < 5; i++) pullUpTravel(state);
  assert.equal(state.recovery.pulls, 5);
  state.paused = true;
  pullUpTravel(state);
  assert.equal(state.recovery.pulls, 5);
  state.paused = false;
  pullUpTravel(state);
  assert.equal(state.lane, 2);
  assert.equal(state.recovery, null);
  assert.equal(state.elapsed, 2000);
  advanceTravel(state, 8000);
  assert.equal(state.arrived, true);
  assert.equal(state.coins, 0);
  assert.ok(state.objects.every(object => object.resolved));
});

test('walk frames use committed travel distance across slow frames, bumps and pause', () => {
  const trip = () => {
    const state = createTravelState({ durationMs: 6000, distance: 17.4, maxCoins: 0 });
    state.objects = [];
    state.bumpMs = 700;
    return state;
  };
  const regular = trip();
  const irregular = trip();
  for (let index = 0; index < 60; index++) advanceTravel(regular, 1000 / 60);
  for (const delta of [100, 40, 60, 100, 25, 75, 100, 200, 300]) advanceTravel(irregular, delta);
  assert.ok(Math.abs(travelDistance(regular) - travelDistance(irregular)) < 1e-8);
  assert.equal(walkPose(travelDistance(regular)).index, walkPose(travelDistance(irregular)).index);
  irregular.paused = true;
  advanceTravel(irregular, 3000);
  assert.ok(Math.abs(travelDistance(regular) - travelDistance(irregular)) < 1e-8);
  const indices = Array.from({ length: 17 }, (_, frame) => walkPose((frame + .5) * 2.9 / 16).index);
  assert.deepEqual(indices, [...Array.from({ length: 16 }, (_, index) => index), 0]);
});

test('a fishing obstacle is one undistorted angler anchored to its collision lane', async () => {
  const { paintIceTravel } = await import('./ice-travel-art.mjs');
  const calls = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({ drawImage: (...args) => calls.push(args), createLinearGradient: () => gradient }, {
    get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => (target[key] = value, true),
  });
  const image = (name, naturalWidth, naturalHeight) => ({ name, complete: true, naturalWidth, naturalHeight });
  const angler = image('angler', 590, 460), hole = image('hole', 590, 460);
  const state = createTravelState({ durationMs: 10000, distance: 30, maxCoins: 0, modeId: 'walk' });
  state.objects = [{ kind: 'hole', lane: 1, at: .1, resolved: false }];
  globalThis.window = { devicePixelRatio: 1 };
  try {
    paintIceTravel(ctx, { clientWidth: 1200, clientHeight: 720 }, { props: { angler, hole } }, state, 'walk', {}, true);
  } finally { delete globalThis.window; }
  assert.equal(calls.filter(call => call[0] === hole).length, 0, 'the angler sprite already contains its fishing hole');
  const [, x, y, width, height] = calls.find(call => call[0] === angler);
  assert.ok(Math.abs(width / height - 590 / 460) < 1e-9, 'the sprite keeps its native proportions');
  assert.ok(Math.abs(x + width * .43 - 600) < 1e-9, 'the angler body is centered on its collision lane');
});
