import test from 'node:test';
import assert from 'node:assert/strict';
import { createTravelState, steerTravel, advanceTravel, advanceTravelVisual, pullUpTravel, travelDistance, nearbyEncounter, openTravelEncounter, recordTravelMarks } from './ice-travel-engine.mjs';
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

test('every mode has optional fixed-side visitors and no field coin pickups', () => {
  for (const { id: modeId } of travelVehicles) {
    const state = createTravelState({ durationMs: 10000, cellId: 'A3', modeId });
    assert.equal(state.objects.filter(object => object.kind === 'coin').length, 0);
    const camp = state.objects.filter(object => object.kind === 'camp');
    const rival = state.objects.filter(object => object.kind === 'hole');
    assert.equal(camp.length, 1);
    assert.equal(rival.length, 1);
    assert.ok(camp[0].lane < 0 && rival[0].lane > 2);
    // The player may pass both without being forced into an encounter.
    state.objects = state.objects.filter(object => object.kind !== 'thin-ice');
    advanceTravel(state, 10000);
    assert.equal(state.encounter, null);
    assert.equal(state.arrived, true);
    assert.equal(state.coins, 0);
  }
});

test('an existing bump timer slows the clock briefly and then recovers', () => {
  const state = createTravelState({ durationMs: 10000 });
  state.objects = [];
  state.bumpMs = 700;
  advanceTravel(state, 100);
  assert.ok(state.elapsed < 100);
  advanceTravel(state, 1000);
  assert.equal(state.bumpMs, 0);
  const elapsed = state.elapsed;
  advanceTravel(state, 100);
  assert.equal(state.elapsed - elapsed, 100);
});

test('a nearby visitor opens only on request and cannot reopen after declining', () => {
  for (const kind of ['camp', 'hole']) {
    const state = createTravelState({ durationMs: 10000, modeId: 'walk', cellId: 'A3' });
    state.objects = [{ kind, lane: kind === 'camp' ? -.48 : 2.48, at: .5, resolved: false }];
    assert.equal(nearbyEncounter(state), undefined);
    openTravelEncounter(state);
    assert.equal(state.encounter, null);
    advanceTravel(state, 3000);
    assert.equal(nearbyEncounter(state).kind, kind);
    assert.equal(state.encounter, null);
    openTravelEncounter(state);
    assert.equal(state.encounter.kind, kind);
    const elapsed = state.elapsed;
    advanceTravel(state, 1000);
    assert.equal(state.elapsed, elapsed);
    state.encounter = null;
    assert.equal(nearbyEncounter(state), undefined);
    openTravelEncounter(state);
    assert.equal(state.encounter, null);
    advanceTravel(state, 7000);
    assert.equal(state.arrived, true);
  }
});

test('each spot has a repeatable course with a clear opening', () => {
  const a = createTravelState({ durationMs: 30000, cellId: 'A3', modeId: 'walk' });
  const again = createTravelState({ durationMs: 30000, cellId: 'A3', modeId: 'walk' });
  assert.deepEqual(a.objects, again.objects);
  assert.ok(a.objects.every(object => object.at >= .18));
  assert.equal(a.objects.filter(object => object.kind === 'thin-ice').length, 2);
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
    { kind: 'thin-ice', lane: 0, at: .21, resolved: false },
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
  assert.ok(patch.resolved);
  assert.equal(state.objects[1].resolved, true);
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

test('travel marks stay fixed in world distance after subsequent movement and turns', () => {
  const state = createTravelState({ durationMs: 10000, distance: 30, modeId: 'walk' });
  state.objects = [];
  advanceTravel(state, 2500);
  recordTravelMarks(state);
  const planted = structuredClone(state.marks);
  steerTravel(state, 1);
  advanceTravel(state, 2000);
  advanceTravelVisual(state, 200, 275, false);
  recordTravelMarks(state);
  assert.deepEqual(state.marks.slice(0, planted.length), planted);
  assert.ok(state.marks.length > planted.length);
  assert.ok(state.marks.every((mark, i, marks) => i === 0 || mark.distance > marks[i - 1].distance));
});

test('the rival has one separate hole near one undistorted sprite', async () => {
  const { paintIceTravel } = await import('./ice-travel-art.mjs');
  const calls = [];
  const gradient = { addColorStop() {} };
  let offset = [0, 0];
  const stack = [];
  const ctx = new Proxy({
    drawImage: (...args) => calls.push({ args, offset: [...offset] }),
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    save: () => stack.push([...offset]), restore: () => { offset = stack.pop(); },
    translate: (x, y) => { offset[0] += x; offset[1] += y; },
  }, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => (target[key] = value, true) });
  const image = (name, naturalWidth, naturalHeight) => ({ name, complete: true, naturalWidth, naturalHeight });
  const rival = image('rival', 590, 460), hole = image('hole', 300, 120);
  const state = createTravelState({ durationMs: 10000, distance: 30, modeId: 'walk' });
  state.objects = [{ kind: 'hole', lane: 2.48, at: .1, resolved: false }];
  globalThis.window = { devicePixelRatio: 1 };
  try {
    paintIceTravel(ctx, { clientWidth: 1200, clientHeight: 720 },
      { rival: [rival, rival, rival, rival], hole, walk: [] }, state, 'walk', {}, true);
  } finally { delete globalThis.window; }
  const rivals = calls.filter(call => call.args[0] === rival);
  const holes = calls.filter(call => call.args[0] === hole);
  assert.equal(rivals.length, 1);
  assert.equal(holes.length, 1);
  const [, x, y, width, height] = rivals[0].args;
  assert.ok(Math.abs(width / height - 590 / 460) < 1e-9);
  const holeCenter = holes[0].offset;
  const rivalFoot = [x + width * .62, y + height];
  assert.ok(Math.hypot(holeCenter[0] - rivalFoot[0], holeCenter[1] - rivalFoot[1]) < width);
});
