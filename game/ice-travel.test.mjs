import test from 'node:test';
import assert from 'node:assert/strict';
import { createTravelState, steerTravel, advanceTravel } from './ice-travel-engine.mjs';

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

test('a collected coin counts once and arrival happens at duration', () => {
  const state = createTravelState({ durationMs: 10000, maxCoins: 1 });
  state.objects = [{ kind: 'coin', lane: 1, at: 0.5, resolved: false }];
  advanceTravel(state, 5100);
  assert.equal(state.coins, 1);
  advanceTravel(state, 4900);
  assert.equal(state.coins, 1);
  assert.equal(state.arrived, true);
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

test('each spot has a repeatable course with a clear opening', () => {
  const a = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'A3' });
  const again = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'A3' });
  const other = createTravelState({ durationMs: 10000, maxCoins: 4, cellId: 'D1' });
  assert.deepEqual(a.objects, again.objects);
  assert.notDeepEqual(a.objects, other.objects);
  assert.ok(a.objects.every(object => object.at >= .18));
});
