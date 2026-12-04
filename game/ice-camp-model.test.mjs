import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const moduleUrl = new URL('./ice-camp-model.mjs', import.meta.url);
async function model() {
  assert.ok(existsSync(moduleUrl), 'camp model is available');
  return import(moduleUrl);
}
const base = () => ({ revision: 1, saveEpoch: 'one', coins: 200 });

test('buy and equip a tent once, preserving saved wallet', async () => {
  const { applyCampChange, campState } = await model();
  const saved = base();
  const purchase = applyCampChange(saved, { type: 'buy-shelter', shelterId: 'tent', saveEpoch: 'one' });
  assert.equal(purchase.status, 'shelter-bought');
  assert.equal(purchase.profile.coins, 164);
  assert.equal(applyCampChange(purchase.profile, { type: 'buy-shelter', shelterId: 'tent' }).status, 'already-owned');
  const equipped = applyCampChange(purchase.profile, { type: 'equip-shelter', shelterId: 'tent' });
  assert.equal(equipped.status, 'shelter-equipped');
  assert.equal(campState(equipped.profile).shelterId, 'tent');
});

test('decor stays in its shelter, can move to a compatible slot and survive switching', async () => {
  const { applyCampChange, campState } = await model();
  let saved = base();
  const act = command => { const result = applyCampChange(saved, command); saved = result.profile; return result.status; };
  assert.equal(act({ type: 'buy-shelter', shelterId: 'ice-castle' }), 'shelter-bought');
  assert.equal(act({ type: 'equip-shelter', shelterId: 'ice-castle' }), 'shelter-equipped');
  assert.equal(act({ type: 'buy-decor', itemId: 'thermos' }), 'decor-bought');
  assert.equal(act({ type: 'place-decor', itemId: 'thermos', slotId: 'wall' }), 'incompatible-slot');
  assert.equal(act({ type: 'place-decor', itemId: 'thermos', slotId: 'shelf' }), 'decor-placed');
  assert.equal(act({ type: 'place-decor', itemId: 'thermos', slotId: 'bench' }), 'decor-placed');
  assert.deepEqual(campState(saved).placements['ice-castle'], { bench: 'thermos' });
  assert.equal(act({ type: 'equip-shelter', shelterId: 'open-ice' }), 'shelter-equipped');
  assert.equal(act({ type: 'equip-shelter', shelterId: 'ice-castle' }), 'shelter-equipped');
  assert.deepEqual(campState(saved).placements['ice-castle'], { bench: 'thermos' });
  assert.equal(act({ type: 'remove-decor', slotId: 'bench' }), 'decor-removed');
  assert.deepEqual(campState(saved).placements['ice-castle'], {});
});

test('unowned items, wrong slots, insufficient funds and stale saves do not mutate', async () => {
  const { applyCampChange } = await model();
  const saved = { ...base(), coins: 0 };
  for (const [command, status] of [
    [{ type: 'buy-shelter', shelterId: 'tent' }, 'unaffordable'],
    [{ type: 'equip-shelter', shelterId: 'tent' }, 'not-owned'],
    [{ type: 'place-decor', itemId: 'tv', slotId: 'tv' }, 'not-owned'],
    [{ type: 'buy-decor', itemId: 'tv', saveEpoch: 'old' }, 'stale-save'],
  ]) {
    const result = applyCampChange(saved, command);
    assert.equal(result.status, status);
    assert.equal(result.profile, saved);
  }
});
