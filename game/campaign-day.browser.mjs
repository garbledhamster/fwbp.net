import assert from 'node:assert/strict';
import { finishDrilling, packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

const profileCommand = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs');
  return input ? applyProfile(input) : loadProfile();
}, command);

await withBrowser(async browser => {
  const context = await browser.newContext();
  const { page, press, tray, openGame, tick, errors } = await practicePage(context, {
    configure: page => page.addInitScript(() => {
      window.campaignConnections = [];
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        const request = open.call(this, name, ...args);
        if (name === 'fwbp-campaign') {
          request.addEventListener('success', () => window.campaignConnections.push(request.result), { once: true });
        }
        return request;
      };
    }),
  });
  const oldSave = {
    version: 1, revision: 1, coins: 25, owned: ['starter-license', 'starter-line', 'starter-hook'],
    equipped: { line: 'starter-line', hook: 'starter-hook' }, awards: { 'previous-catch': 10 }, elapsedMs: 0,
  };
  await profileCommand(page);
  await page.evaluate(save => new Promise((resolve, reject) => {
    const request = indexedDB.open('fwbp-campaign', 1);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('profile', 'readwrite');
      tx.objectStore('profile').put(save, 'campaign');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }), oldSave);
  const other = await context.newPage();
  await other.goto(page.url(), { waitUntil: 'domcontentloaded' });
  const days = await Promise.all([page, other].map(tab => profileCommand(tab, { type: 'begin-day' })));
  assert.deepEqual(days.map(day => day.status).sort(), ['day-current', 'day-started']);
  const first = days[0].profile.day;
  assert.equal(first.id, days[1].profile.day.id);
  assert.equal(first.allowance, 2);
  assert.deepEqual(first.opened, []);
  assert.deepEqual(first.rosters, {});
  const open = (cellId, dayId = first.id) => ({ type: 'open-hole', dayId, cellId });
  assert.equal((await profileCommand(other, open('Z0'))).status, 'invalid');
  const opens = await Promise.all([page, other].map(tab => profileCommand(tab, open('A3'))));
  assert.deepEqual(opens.map(result => result.status).sort(), ['hole-current', 'hole-opened']);
  assert.deepEqual(opens[0].profile.day, opens[1].profile.day, 'both tabs receive the same roster');
  const firstRoster = opens[0].profile.day.rosters.A3;
  assert.equal(firstRoster.length, 3);
  const secondHole = await profileCommand(other, open('E4'));
  assert.equal(secondHole.status, 'hole-opened');
  const savedDay = secondHole.profile.day;
  assert.deepEqual(savedDay.opened, ['A3', 'E4']);
  assert.deepEqual(savedDay.rosters.A3, firstRoster);
  assert.equal(savedDay.rosters.E4.length, 3);
  await other.close();

  const recap = page.getByRole('dialog', { name: 'Day Recap' });
  const packing = page.getByRole('dialog', { name: 'Pack your gear' });
  async function campaignMap() {
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    const map = page.locator('.fishing-map[open]');
    await map.or(recap).or(packing).waitFor();
    if (await packing.isVisible()) await packStarterGear(page, press);
    if (await recap.isVisible()) await press(recap.locator('[data-recap-next]'), 'Enter');
    await map.waitFor();
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await campaignMap();
  const marked = page.locator('[data-map-cell="A3"]');
  assert.equal(await marked.getAttribute('data-hole-open'), '');
  assert.equal(await marked.textContent(), 'A3');
  assert.match(await marked.getAttribute('aria-label'), /hole open/i);
  assert.match(await page.locator('[data-map-allowance]').textContent(), /0 of 2 new holes/);
  assert.deepEqual((await profileCommand(page)).day, savedDay);
  await page.keyboard.press('ArrowRight');
  const selected = page.locator('[data-map-cell][aria-pressed="true"]');
  assert.equal(await selected.getAttribute('data-spot-access'), 'unlocked');
  assert.match(await page.locator('[data-map-permit]').textContent(), /Mille Lacs permit/);
  const freeCell = await page.evaluate(async () => {
    const { loadProfile, campaignDayAnglers } = await import('./game/profile.mjs');
    const { day } = await loadProfile();
    const occupied = new Set(campaignDayAnglers(day).map(angler => angler.cellId));
    return [...document.querySelectorAll('[data-map-cell][data-spot-access="unlocked"]')]
      .map(cell => cell.dataset.mapCell).find(id => !day.opened.includes(id) && !occupied.has(id));
  });
  assert.ok(freeCell, 'the limit check needs an unlocked, unoccupied spot');
  const atLimit = await profileCommand(page, open(freeCell));
  assert.equal(atLimit.status, 'daily-limit');
  assert.deepEqual(atLimit.profile.day, savedDay);
  await press(marked, 'Enter');
  await press(page.locator('[data-map-drill]'), 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  assert.equal(await page.locator('.fishing-drill').isVisible(), false);
  const afterArrival = (await profileCommand(page)).day;
  assert.equal(afterArrival.currentSpot, 'A3');
  assert.deepEqual(afterArrival.rosters, savedDay.rosters);
  await tick(31000);
  assert.equal(await tray.locator('[data-phase]').getAttribute('data-phase'), 'dusk');
  assert.deepEqual((await profileCommand(page)).day, afterArrival, 'a change of light preserves the fishing day and rosters');

  await press(tray.locator('[data-exit]'), 'Enter');
  await press(page.locator('.fishing-pause [data-action="leave"]'), 'Enter');
  await press(page.locator('.fishing-settings-confirm[open] [data-settings-confirm]'), 'Enter');
  await tray.waitFor({ state: 'hidden' });
  assert.equal((await profileCommand(page)).day, undefined);
  await campaignMap();
  const next = (await profileCommand(page)).day;
  assert.notEqual(next.id, first.id);
  assert.equal(next.allowance, 2);
  assert.deepEqual(next.opened, []);
  assert.deepEqual(next.rosters, {});
  assert.equal(await page.locator('[data-hole-open]').count(), 0);
  assert.match(await page.locator('[data-map-allowance]').textContent(), /2 of 2 new holes/);
  assert.equal((await profileCommand(page, open('A3'))).status, 'stale-day');
  assert.equal((await profileCommand(page, { type: 'end-day', dayId: first.id })).status, 'stale-day');
  assert.deepEqual((await profileCommand(page)).day, next);
  await press(page.locator('[data-map-end]'), 'Enter');
  await packStarterGear(page, press);
  await recap.waitFor();
  assert.equal((await profileCommand(page)).day, undefined);
  await press(recap.locator('[data-recap-next]'), 'Enter');
  await page.locator('.fishing-map[open]').waitFor();
  const third = (await profileCommand(page)).day;
  await profileCommand(page, open('A3', third.id));
  const beforeEnd = (await profileCommand(page, open('E4', third.id))).profile;
  await press(page.locator('[data-map-cell="A3"]'), 'Enter');
  await press(page.locator('[data-map-drill]'), 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  assert.equal(await page.locator('.fishing-drill[open]').count(), 0, 'the previously opened A3 hole needs no new drilling');
  await press(tray.locator('[data-open-map]'), 'Enter');
  await page.locator('.fishing-map[open]').waitFor();
  assert.match(await page.locator('[data-map-allowance]').textContent(), /0 of 2 new holes/);
  // Close the connections after the map has loaded to simulate a stale cached handle.
  await page.evaluate(() => window.campaignConnections.forEach(connection => connection.close()));
  await press(page.locator('[data-map-end]'), 'Enter');
  const saveError = page.locator('.fishing-map[open]').getByText('Couldn’t end the day. Try again.', { exact: true });
  await packing.or(saveError).waitFor();
  assert.ok(await packing.isVisible(), 'End day must recover from a closed save connection');
  await packStarterGear(page, press);
  await tray.waitFor({ state: 'hidden' });
  const afterEnd = await profileCommand(page);
  assert.equal(afterEnd.day, undefined);
  assert.equal(afterEnd.coins, beforeEnd.coins);
  assert.deepEqual(afterEnd.awards, beforeEnd.awards);

  await press(recap.locator('[data-recap-next]'), 'Enter');
  assert.match(await page.locator('.fishing-map[open] [data-map-allowance]').textContent(), /2 of 2 new holes/);
  await press(page.locator('[data-map-cell][aria-pressed="true"]'), 'Enter');
  await press(page.locator('[data-map-drill]'), 'Enter');
  await finishDrilling(page);
  await tray.locator('[data-exit]:enabled').waitFor();
  await page.clock.fastForward(20 * 60 * 1000);
  assert.match(await tray.locator('.fishing-action').textContent(), /Day Recap/);
  await page.waitForFunction(async () => {
    const { loadProfile } = await import('./game/profile.mjs');
    return !(await loadProfile()).day;
  }, undefined, { polling: 25 });
  assert.deepEqual(errors, []);
  await page.close();
});
console.log('Campaign day persists across tabs and reload, ends on leave and expiry, and recovers a closed save connection on End day.');
