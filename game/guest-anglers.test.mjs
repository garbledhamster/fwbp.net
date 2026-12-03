import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseGuest, guestAlternative } from './guest-anglers.mjs';
import lakeMap from './lake-map-data.mjs';

test('saved-day selection is stable, optional, weighted, and never blocks starter choices', () => {
  assert.equal(chooseGuest('new-player', 'perch', false), null);
  let visitors = 0, noVisit = 0, goalHabitat = 0;
  for (let i = 0; i < 1000; i++) {
    const guest = chooseGuest(`day-${i}`, 'walleye', true);
    assert.deepEqual(guest, chooseGuest(`day-${i}`, 'walleye', true));
    if (!guest) { noVisit++; continue; }
    visitors++;
    const cell = lakeMap.cells.find(item => item.id === guest.cellId);
    assert.notEqual(cell.area, 'starter-shore');
    if (cell.weightBonus.walleye) goalHabitat++;
  }
  assert.ok(visitors > 0 && noVisit > 0);
  assert.equal(goalHabitat, visitors);
});

test('alternative respects permits, exhausted allowance and quiet open holes', () => {
  const day = { guest: { cellId: 'B1', speciesId: 'walleye' }, allowance: 2, opened: [], rosters: {} };
  assert.equal(guestAlternative(day, area => area === 'starter-shore').area, 'starter-shore');
  assert.equal(guestAlternative(day, () => false), null);
  day.opened = ['A3', 'E4'];
  day.rosters = { A3: [], E4: [{ key: 'fish' }] };
  assert.equal(guestAlternative(day, () => true).id, 'E4');
  day.rosters.E4 = [];
  assert.equal(guestAlternative(day, () => true), null);
});
