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

test('a walk chooses one visitor per crossing and keeps it through either encounter path', () => {
  const rotation = [[0, 'rival'], [.249, 'rival'], [.25, 'headset'], [.499, 'headset'],
    [.5, 'grant'], [.749, 'grant'], [.75, 'yendor'], [.999, 'yendor']];
  for (const [roll, angler] of rotation) {
    for (const contact of [false, true]) {
      let calls = 0;
      const state = createTravelState({ durationMs: 10000, cellId: 'A3', modeId: 'walk',
        randomVisitor: () => { calls++; return roll; } });
      const visitor = state.objects.find(object => object.kind === 'hole');
      assert.equal(visitor.angler, angler);
      assert.equal(calls, 1);
      state.objects = [visitor];
      if (contact) {
        state.lane = state.visualLane = 2;
        advanceTravel(state, 6000);
      } else {
        advanceTravel(state, 3600);
        openTravelEncounter(state);
      }
      assert.equal(state.encounter, visitor);
      assert.equal(state.encounter.angler, angler);
      state.encounter = null;
      advanceTravel(state, 1000);
      assert.equal(visitor.angler, angler);
      assert.equal(calls, 1);
    }
  }
  const ride = createTravelState({ durationMs: 10000, modeId: 'car', randomVisitor: () => { throw Error('unexpected roll'); } });
  assert.equal(ride.objects.find(object => object.kind === 'hole').angler, 'rival');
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

test('walking into each visitor opens once while the middle lane passes by', () => {
  for (const [kind, lane, visitorLane] of [['camp', 0, -.78], ['hole', 2, 2.64]]) {
    const makeTrip = () => {
      const state = createTravelState({ durationMs: 10000, modeId: 'walk' });
      state.objects = [{ kind, lane: visitorLane, at: .5, resolved: false }];
      return state;
    };
    const contact = makeTrip();
    contact.lane = contact.visualLane = lane;
    advanceTravel(contact, 8000);
    assert.equal(contact.encounter?.kind, kind);
    assert.equal(contact.elapsed, 5000);
    assert.equal(contact.arrived, false);
    contact.encounter = null;
    advanceTravel(contact, 5000);
    assert.equal(contact.encounter, null);
    assert.equal(contact.arrived, true);

    const pass = makeTrip();
    advanceTravel(pass, 10000);
    assert.equal(pass.encounter, null);
    assert.equal(pass.arrived, true);
  }
});

test('queued recovery pulls hold the trip and finish only after all six animations', () => {
  const state = createTravelState({ durationMs: 10000, cellId: 'A3', modeId: 'walk' });
  state.objects = [{ kind: 'thin-ice', lane: 1, at: .2, resolved: false }];
  advanceTravel(state, 2000);
  for (let i = 0; i < 6; i++) pullUpTravel(state, false);
  assert.equal(state.recovery.pulls, 6);
  advanceTravelVisual(state, 125, 300, false);
  assert.equal(state.recovery.fallMs, 125);
  assert.equal(state.recovery.shownPulls, 0);
  state.paused = true;
  advanceTravelVisual(state, 10000, 300, false);
  assert.equal(state.recovery.fallMs, 125);
  state.paused = false;
  advanceTravelVisual(state, 125, 300, false);
  assert.equal(state.recovery.fallMs, 250);
  advanceTravelVisual(state, 420, 300, false);
  assert.equal(state.recovery.shownPulls, 1);
  assert.equal(state.elapsed, 2000);
  state.paused = true;
  advanceTravelVisual(state, 10000, 300, false);
  assert.equal(state.recovery.shownPulls, 1);
  state.paused = false;
  advanceTravelVisual(state, 1680, 300, false);
  assert.equal(state.recovery.shownPulls, 5);
  advanceTravelVisual(state, 400, 300, false);
  assert.ok(state.visualLane > 0 && state.visualLane < 1);
  assert.equal(state.elapsed, 2000);
  state.paused = true;
  const laneDuringPause = state.visualLane;
  advanceTravelVisual(state, 10000, 300, false);
  assert.equal(state.visualLane, laneDuringPause);
  state.paused = false;
  advanceTravelVisual(state, 400, 300, false);
  assert.equal(state.recovery, null);
  assert.equal(state.elapsed, 2000);
  assert.notEqual(state.lane, 1);
});

test('visitor contact is walk-only and respects earlier weak ice', () => {
  const drive = createTravelState({ durationMs: 10000, modeId: 'snowdog' });
  drive.lane = 0;
  advanceTravel(drive, 10000);
  assert.equal(drive.encounter, null);
  assert.equal(drive.arrived, true);

  const walk = createTravelState({ durationMs: 10000, modeId: 'walk' });
  walk.lane = 0;
  walk.objects = [
    { kind: 'camp', lane: -.78, at: .5, resolved: false },
    { kind: 'thin-ice', lane: 0, at: .4, resolved: false },
  ];
  advanceTravel(walk, 8000);
  assert.equal(walk.elapsed, 4000);
  assert.ok(walk.recovery);
  assert.equal(walk.encounter, null);
  assert.equal(walk.objects[0].resolved, false);
});

test('each spot has a repeatable course with a clear opening', () => {
  const a = createTravelState({ durationMs: 30000, cellId: 'A3', modeId: 'walk', randomVisitor: () => 0 });
  const again = createTravelState({ durationMs: 30000, cellId: 'A3', modeId: 'walk', randomVisitor: () => 1 });
  const layout = objects => objects.map(({ angler, ...object }) => object);
  assert.deepEqual(layout(a.objects), layout(again.objects));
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
      { visitors: { rival: [rival, rival, rival, rival] }, hole, walk: [] }, state, 'walk', {}, true);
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

test('walking body does not jump when the planted foot changes', () => {
  // At the stride boundary the camera stays at the same height; changing the
  // planted foot should not teleport the whole parka on the next frame.
  const spriteTop = distance => {
    const pose = walkPose(distance);
    const horizon = 720 * .36, feet = 720 * .8, size = 216;
    const projectedFoot = horizon + (feet - horizon) * 8 / (8 + pose.plantAhead);
    return projectedFoot - pose.contactY * size / 448;
  };
  for (const boundary of [1.45, 2.9, 4.35]) {
    assert.ok(Math.abs(spriteTop(boundary - 1e-6) - spriteTop(boundary + 1e-6)) < 2);
  }
});

test('visitors fade while passing in reduced motion and stay clear during ice recovery', async () => {
  const { paintIceTravel } = await import('./ice-travel-art.mjs');
  const image = name => ({ name, complete: true, naturalWidth: 300, naturalHeight: 300 });
  const tent = image('tent'), marnie = image('marnie'), rival = image('rival');
  const art = { shelters: { tent }, marnie, visitors: { rival: [rival, rival, rival, rival] }, walk: [] };
  const alphaAt = (kind, ahead, reduced, recovery = null) => {
    const drawn = [];
    const stack = [];
    const gradient = { addColorStop() {} };
    const ctx = new Proxy({ globalAlpha: 1,
      drawImage: sprite => drawn.push([sprite.name, ctx.globalAlpha]),
      createLinearGradient: () => gradient, createRadialGradient: () => gradient,
      save: () => stack.push(ctx.globalAlpha), restore: () => { ctx.globalAlpha = stack.pop(); },
    }, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => (target[key] = value, true) });
    const state = createTravelState({ durationMs: 10000, distance: 30, modeId: 'walk' });
    state.objects = [{ kind, lane: kind === 'camp' ? -.78 : 2.64, at: .5 }];
    state.elapsed = (15 - ahead) / 30 * state.durationMs;
    state.recovery = recovery;
    globalThis.window = { devicePixelRatio: 1 };
    try { paintIceTravel(ctx, { clientWidth: 390, clientHeight: 844 }, art, state, 'walk', {}, reduced); }
    finally { delete globalThis.window; }
    return drawn.find(([name]) => name === (kind === 'camp' ? 'tent' : 'rival'))?.[1] ?? 0;
  };
  for (const kind of ['camp', 'hole']) for (const reduced of [false, true]) {
    const before = alphaAt(kind, .2, reduced);
    const justAfter = alphaAt(kind, -.2, reduced);
    const later = alphaAt(kind, -2, reduced);
    assert.ok(before > justAfter && justAfter > later && later > 0, `${kind} should fade through passing in ${reduced ? 'reduced' : 'normal'} motion: ${before}, ${justAfter}, ${later}`);
    assert.equal(alphaAt(kind, -1, reduced, { lane: 1, safeLane: 0, pulls: 0, shownPulls: 0, fallMs: 0, pullMs: 0 }), 0);
  }
});

test('the walking tow grip stays in the left glove and the sled clears the boots', async () => {
  const { sledRig } = await import('./ice-travel-art.mjs');
  const anchor = { x: 0, y: 0 };
  for (let i = 0; i < 16; i++) {
    const rig = sledRig(anchor, 448, 0, 0, 'cycle', i);
    assert.ok(rig.grip.x + 112 >= 25 && rig.grip.x + 112 <= 39);
    assert.ok(rig.grip.y + 400 >= 233 && rig.grip.y + 400 <= 252);
    assert.ok(rig.x + rig.width < -70, 'tow load must stay outside the walker');
  }
  for (const [frame, turn, x, y] of [[0, 0, 102, 174], [4, -1, 105, 172], [5, 1, 101, 173]]) {
    const rig = sledRig(anchor, 320, turn, 0, frame);
    assert.ok(Math.abs(rig.grip.x + 160 - x) < 3);
    assert.ok(Math.abs(rig.grip.y + 320 * (frame ? .94 : 400 / 448) - y) < 3);
    assert.ok(rig.x + rig.width < -66);
  }
  const parked = sledRig(anchor, 200, 0, 1, 0);
  assert.ok(parked.y > 8, 'parked sled must leave the hole clear');
});
