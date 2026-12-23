import assert from 'node:assert/strict';
import { finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';
import lakeMap from './lake-map-data.mjs';

const reefIds = lakeMap.cells.filter(cell => cell.area === 'deep-reef').map(cell => cell.id);

// Real IndexedDB writes establish old/current persisted records at the public save boundary.
async function storeProfile(page, saved) {
  await page.evaluate(saved => new Promise((resolve, reject) => {
    const request = indexedDB.open('fwbp-campaign', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('profile');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('profile', 'readwrite');
      transaction.objectStore('profile').put(saved, 'campaign');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  }), saved);
}

function command(page, input) {
  return page.evaluate(async input => {
    const module = await import('./game/profile.mjs');
    return input ? module.applyProfile(input) : module.loadProfile();
  }, input);
}

const legacy = {
  version: 1, revision: 9, coins: 40, elapsedMs: 64000,
  owned: ['starter-line', 'starter-hook', 'starter-license', 'stronger-line', 'finesse-hook', 'deep-reef-license', 'line-control'],
  equipped: { line: 'stronger-line', hook: 'finesse-hook' },
  awards: { 'old-outing:0': 10, 'old-outing:1': 25 },
};

await withBrowser(async browser => {
  const { leave, page, tray, press, openGame, errors } = await practicePage(browser);
  const fresh = await command(page);
  assert.equal(fresh.coins, 0);
  assert.deepEqual(fresh.equipped, { line: 'starter-line', hook: 'starter-hook', auger: 'hand-auger', sonar: null, camera: null });
  assert.equal(fresh.owned.includes('starter-license'), false, 'a fresh player claims the free permit explicitly');
  const claimed = await command(page, { type: 'buy', id: 'starter-license', revision: fresh.revision });
  assert.equal(claimed.status, 'bought');
  assert.equal(claimed.profile.coins, 0);
  assert.equal(claimed.profile.owned.includes('starter-license'), true);
  const duplicateClaim = await command(page, { type: 'buy', id: 'starter-license', revision: claimed.profile.revision });
  assert.equal(duplicateClaim.status, 'already-owned');
  assert.deepEqual(duplicateClaim.profile, claimed.profile);

  const payout = key => ({ type: 'award', key, outcome: 'landed', catch: { points: 10, id: 'perch' } });
  const first = await command(page, payout('new-outing:0'));
  assert.equal(Boolean(first.milestoneReached), false);
  const second = await command(page, payout('new-outing:1'));
  assert.equal(second.milestoneReached, true, 'the second committed Campaign payout crosses the badge in its transaction');
  const repeated = await command(page, payout('new-outing:1'));
  assert.equal(repeated.status, 'duplicate-award');
  assert.equal(Boolean(repeated.milestoneReached), false, 'a retry cannot repeat the badge');
  const third = await command(page, payout('other-outing:0'));
  assert.equal(Boolean(third.milestoneReached), false);
  assert.equal(third.profile.coins, 30, 'the badge grants no extra coins');

  await storeProfile(page, legacy);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const migrated = await command(page);
  for (const field of ['elapsedMs', 'awards']) {
    assert.deepEqual(migrated[field], legacy[field], `migration preserves ${field}`);
  }
  assert.deepEqual(migrated.equipped, { ...legacy.equipped, auger: 'hand-auger', sonar: null, camera: null });
  assert.deepEqual(migrated.owned, [...legacy.owned, 'hand-auger']);
  assert.equal(migrated.coins, legacy.coins + 25);
  const again = await command(page);
  assert.deepEqual(again, migrated, 'repeated reads do not change the migrated record');
  await openGame();
  await press(page.getByRole('dialog', { name: 'Choose an outing' }).getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  const map = page.locator('.fishing-map');
  await map.waitFor();
  const day = (await command(page)).day;
  const occupied = await map.locator('[data-map-cell][data-guest]').evaluateAll(cells => cells.map(cell => cell.dataset.mapCell));
  const reefId = reefIds.find(id => !occupied.includes(id) && !day.opened.includes(id));
  assert.ok(reefId, 'an unopened, unoccupied deep-reef cell is available');
  console.log(`Deep reef: occupied=${occupied.join(',') || 'none'}; selected=${reefId}`);
  await press(map.locator(`[data-map-cell="${reefId}"]`), 'Enter');
  await press(map.locator('[data-map-drill]'), 'Enter');
  await finishDrilling(page);
  await tray.locator('[data-exit]:enabled').waitFor();
  assert.match(await tray.locator('[data-water]').textContent(), new RegExp(reefId));
  assert.ok((await command(page)).day.opened.includes(reefId), 'the free deep-reef cell was opened');
  await leave();

  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS: new/legacy permits, atomic once-only milestone and stale area access');
});
