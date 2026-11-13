import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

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

  async function campaignMap() {
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await page.locator('.fishing-map[open]').waitFor();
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
  const atLimit = await profileCommand(page, open('B1'));
  assert.equal(atLimit.status, 'daily-limit');
  assert.deepEqual(atLimit.profile.day, savedDay);
  await press(marked, 'Enter');
  await press(page.locator('[data-map-drill]'), 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  assert.equal(await page.locator('.fishing-drill').isVisible(), false);
  await tick(31000);
  assert.equal(await tray.locator('[data-phase]').getAttribute('data-phase'), 'dusk');
  assert.deepEqual((await profileCommand(page)).day, savedDay, 'a change of light preserves the fishing day and rosters');

  await press(tray.locator('[data-exit]'), 'Enter');
  await press(page.locator('.fishing-pause [data-action="leave"]'), 'Enter');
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
  await page.getByRole('dialog', { name: 'Choose an outing' }).waitFor();
  assert.equal((await profileCommand(page)).day, undefined);

  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  const third = (await profileCommand(page, { type: 'begin-day' })).profile.day;
  await profileCommand(page, open('A3', third.id));
  const beforeEnd = (await profileCommand(page, open('E4', third.id))).profile;
  await press(picker.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  await press(page.locator('[data-map-cell="A3"]'), 'Enter');
  await press(page.locator('[data-map-drill]'), 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  await press(tray.locator('[data-open-map]'), 'Enter');
  await page.locator('.fishing-map[open]').waitFor();
  assert.match(await page.locator('[data-map-allowance]').textContent(), /0 of 2 new holes/);
  // Close the connections after the map has loaded to simulate a stale cached handle.
  await page.evaluate(() => window.campaignConnections.forEach(connection => connection.close()));
  await press(page.locator('[data-map-end]'), 'Enter');
  const saveError = page.locator('.fishing-map[open]').getByText('Couldn’t end the day. Try again.', { exact: true });
  await picker.or(saveError).waitFor();
  assert.ok(await picker.isVisible(), 'End day must recover from a closed save connection');
  await tray.waitFor({ state: 'hidden' });
  const afterEnd = await profileCommand(page);
  assert.equal(afterEnd.day, undefined);
  assert.equal(afterEnd.coins, beforeEnd.coins);
  assert.deepEqual(afterEnd.awards, beforeEnd.awards);

  await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  assert.match(await page.locator('.fishing-map[open] [data-map-allowance]').textContent(), /2 of 2 new holes/);
  await press(page.locator('[data-map-drill]'), 'Enter');
  await press(page.locator('[data-drill-skip]'), 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  await page.clock.fastForward(20 * 60 * 1000);
  assert.match(await tray.locator('.fishing-action').textContent(), /Fish again/);
  await page.waitForFunction(async () => {
    const { loadProfile } = await import('./game/profile.mjs');
    return !(await loadProfile()).day;
  }, undefined, { polling: 25 });
  assert.deepEqual(errors, []);
  await page.close();
});
console.log('Campaign day persists across tabs and reload, ends on leave and expiry, and recovers a closed save connection on End day.');

await withBrowser(async browser => {
  const { page, press, tray, openGame, errors } = await practicePage(browser, { mobile: true });
  const profile = await profileCommand(page);
  assert.equal((await profileCommand(page, { type: 'buy', id: 'starter-license', revision: profile.revision })).status, 'bought');
  const first = (await profileCommand(page, { type: 'begin-day' })).profile.day;
  const open = (day, cellId) => profileCommand(page, { type: 'open-hole', dayId: day.id, cellId });
  await open(first, 'A3');
  const reef = await open(first, 'A2');
  const landed = (day, fish, key) => profileCommand(page, {
    type: 'award', outcome: 'landed', key, dayId: day.id, cellId: 'A2',
    fishKey: fish.key, speciesId: fish.speciesId, catch: { points: 10 },
  });
  for (const [index, fish] of reef.profile.day.rosters.A2.entries()) {
    assert.equal((await landed(first, fish, `before-night:${index}`)).status, 'awarded');
  }
  assert.equal((await open(first, 'A2')).status, 'hole-quiet');
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  const map = page.locator('.fishing-map[open]');
  const spot = id => map.locator(`[data-map-cell="${id}"]`);
  const drill = map.locator('[data-map-drill]');
  const campaign = () => press(picker.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  await openGame();
  await campaign();
  await press(spot('A2'), 'Enter');
  assert.match(await map.locator('[data-map-forecast]').textContent(), /26 °F.*stays open/i);
  await press(map.locator('[data-map-end]'), 'Enter');
  await picker.waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openGame();
  await campaign();
  const second = (await profileCommand(page)).day;
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second.opened, ['A2']);
  assert.equal(second.rosters.A2.length, 3, 'the exhausted hole has fish again');
  assert.equal(await spot('A3').getAttribute('data-hole-frozen'), '');
  assert.match(await spot('A2').getAttribute('aria-label'), /stayed open overnight/i);
  await press(spot('A2'), 'Enter');
  assert.match(await map.locator('[data-map-ice]').textContent(), /stayed open/i);
  if (process.env.FISHING_EVIDENCE_DIR) {
    await map.locator('[data-map-ice]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/overnight-holes-mobile.png` });
  }
  assert.match(await map.locator('[data-map-allowance]').textContent(), /2 of 2 new holes/);
  assert.equal(await drill.textContent(), 'Fish this hole');
  await press(drill, 'Enter');
  await tray.locator('[data-exit]:enabled').waitFor();
  assert.equal(await page.locator('.fishing-drill').isVisible(), false);
  assert.equal((await landed(first, reef.profile.day.rosters.A2[0], 'late:0')).status, 'stale-day');
  assert.equal((await landed(second, second.rosters.A2[0], 'after-night:0')).status, 'awarded');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openGame();
  await campaign();
  assert.equal((await profileCommand(page)).day.rosters.A2.length, 2);
  await press(spot('A3'), 'Enter');
  assert.equal(await drill.textContent(), 'Drill hole');
  assert.match(await map.locator('[data-map-ice]').textContent(), /froze overnight/i);
  assert.equal((await open(second, 'B2')).status, 'hole-opened');
  assert.equal((await open(second, 'E4')).status, 'hole-opened');
  assert.equal((await open(second, 'A3')).status, 'daily-limit');
  await press(map.locator('[data-map-end]'), 'Enter');
  await picker.waitFor();
  await campaign();
  assert.deepEqual((await profileCommand(page)).day.opened, ['B2'], 'the same reef hole freezes on a colder night');
  assert.equal(await spot('A2').getAttribute('data-hole-frozen'), '');
  assert.deepEqual(errors, []);
});
console.log('Overnight temperature and habitat determine which holes stay open, refill, and save a drilling slot.');
