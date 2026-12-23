import assert from 'node:assert/strict';
import { packDayGear, endMapDay, finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';

const profileCommand = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs?v=auger');
  return input ? applyProfile(input) : loadProfile();
}, command);

await withBrowser(async browser => {
  const context = await browser.newContext();
  const qa = await practicePage(context);
  const { page, press, tray } = qa;
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  const skills = page.getByRole('dialog', { name: 'Angler Skills' });
  const line = skills.locator('article').filter({ has: page.getByRole('heading', { name: 'Line control', exact: true }) });
  const map = page.locator('.fishing-map');
  const allowance = map.locator('[data-map-allowance]');
  const marks = map.locator('[data-hole-open]');
  const cell = id => map.locator(`[data-map-cell="${id}"]`);
  const open = map.locator('[data-map-drill]');
  const drill = page.locator('.fishing-drill');

  async function showSkills() {
    await press(picker.getByRole('button', { name: 'Angler Skills', exact: true }), 'Enter');
    await line.waitFor();
  }

  async function showMap() {
    await press(picker.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await map.waitFor();
  }

  async function returnToMap() {
    await press(tray.locator('[data-open-map]'), 'Enter');
    await map.waitFor();
  }

  async function fish(id, newHole) {
    await press(cell(id), 'Enter');
    await press(open, 'Enter');
    if (newHole) {
      await finishDrilling(page);
      await drill.waitFor({ state: 'hidden' });
    } else await map.waitFor({ state: 'hidden' });
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.equal(await drill.isVisible(), false);
    // A known-hole return closes the map while the shared arrival and hole are saving.
    await tray.locator('[data-water]').filter({ hasText: new RegExp(id) }).waitFor();
  }

  await qa.openGame();
  await showSkills();
  assert.equal(await line.getByRole('button', { name: 'Add one rank to Line control' }).isDisabled(), true);
  await qa.closeDialog(skills, skills.locator('[data-skills-close]'));
  const { profile: funded } = await profileCommand(page, { type: 'award', key: 'earlier-outing:0', outcome: 'landed', catch: { points: 35 } });
  await profileCommand(page, { type: 'buy', id: 'starter-license', revision: funded.revision });

  await showMap();
  const first = (await profileCommand(page)).day;
  assert.equal(first.allowance, 2);
  await press(map.locator('[data-map-start]'), 'Enter');
  await press(map.locator('[data-map-main]'), 'Enter');
  await showSkills();
  assert.match(await skills.locator('[data-skill-bank]').textContent(), /1 practice point available/);
  assert.match(await skills.locator('[data-drilling-skill]').textContent(), /0 holes.*3 to the next milestone/s);
  await press(line.getByRole('button', { name: 'Add one rank to Line control' }), 'Enter');
  await line.getByText('Rank 1 / 5').waitFor();
  assert.match(await skills.textContent(), /0 practice points available/);
  assert.deepEqual((await profileCommand(page)).day, first);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
  await qa.openGame();
  await showSkills();
  await line.getByText('Rank 1 / 5').waitFor();
  assert.match(await skills.textContent(), /0 practice points available/);
  await qa.closeDialog(skills, skills.locator('[data-skills-close]'));
  await showMap();
  assert.match(await allowance.textContent(), /2 of 2 new holes/);
  await press(map.locator('[data-map-start]'), 'Enter');
  await press(map.locator('[data-map-main]'), 'Enter');
  // Give the open day the allowance and turn reduction already earned in a legacy save.
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('fwbp-campaign', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('profile', 'readwrite');
        const store = tx.objectStore('profile');
        const saved = store.get('campaign');
        saved.onsuccess = () => {
          const profile = saved.result;
          store.put({ ...profile, skillRanks: { drilling: 20 },
            day: { ...profile.day, allowance: 3, drillReduction: 1 } }, 'campaign');
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
  });
  await showMap();
  assert.match(await allowance.textContent(), /3 of 3 new holes/);
  assert.equal((await profileCommand(page)).day.drillReduction, 1);

  // Visitors may move during a trip, so choose each destination from the current map.
  const preferred = ['A3', 'E4', 'B1', 'C1', 'D4', 'D1', 'A2', 'B2', 'C2', 'D2', 'B3', 'C3', 'D3', 'B4', 'C4', 'C5'];
  const mapOrder = await map.locator('[data-map-cell]').evaluateAll(cells => cells.map(cell => cell.dataset.mapCell));
  async function availableSpots(excluded = []) {
    const occupied = await map.locator('[data-map-cell][data-guest]').evaluateAll(cells => cells.map(cell => cell.dataset.mapCell));
    const available = preferred.filter(id => !occupied.includes(id) && !excluded.includes(id));
    console.log(`Drilling destinations: occupied=${occupied.join(',') || 'none'}; available=${available.join(',')}`);
    return available;
  }
  const [firstHole] = await availableSpots();
  assert.ok(firstHole, 'an unoccupied first destination is available');
  await fish(firstHole, true);
  await returnToMap();
  assert.match(await allowance.textContent(), /2 of 3 new holes/);
  const [secondHole] = await availableSpots([firstHole]);
  assert.ok(secondHole, 'an unoccupied second destination is available');
  await fish(secondHole, true);
  await returnToMap();
  assert.deepEqual(await marks.evaluateAll(cells => cells.map(cell => cell.dataset.mapCell)), [firstHole, secondHole].sort((a, b) => mapOrder.indexOf(a) - mapOrder.indexOf(b)));
  assert.match(await allowance.textContent(), /1 of 3 new holes/);
  const [thirdId, staleId] = await availableSpots([firstHole, secondHole]);
  assert.ok(thirdId && staleId, 'two unoccupied destinations remain for the concurrent trip');

  const trained = (await profileCommand(page)).day;
  assert.deepEqual(trained.attempts ?? [], [], 'drilling and travel consume no fishing attempts');
  const other = await context.newPage();
  await other.goto(page.url(), { waitUntil: 'domcontentloaded' });
  const thirdHole = await profileCommand(other, { type: 'open-hole', dayId: trained.id, cellId: thirdId });
  assert.equal(thirdHole.status, 'hole-opened');
  assert.equal(thirdHole.profile.day.rosters[thirdId].length, 3);
  await other.close();

  assert.equal(await cell(staleId).getAttribute('data-guest'), null, 'the stale target has no visitor');
  await press(cell(staleId), 'Enter');
  assert.equal(await open.isEnabled(), true, 'the stale map still offers a lawful trip');
  assert.match(await map.locator('[data-map-permit]').textContent(), /Owned/);
  // The stale map still permits the trip, but arrival rechecks the shared day.
  // Do not use the auto-arrival helper: this rejected trip needs Back to map.
  await open.focus();
  await page.keyboard.press('Enter');
  const trip = page.locator('.ice-travel[open]');
  await trip.waitFor();
  const blocked = trip.locator('[data-overlay]:not([hidden])');
  for (let elapsed = 0; elapsed < 150000 && !await blocked.isVisible(); elapsed += 250) {
    await page.clock.runFor(250);
    const pull = trip.locator('[data-recovery-pull]:visible');
    if (await pull.count()) await pull.click();
  }
  await blocked.waitFor();
  assert.match(await blocked.locator('[data-title]').textContent(), new RegExp(`${staleId} is unavailable`));
  assert.match(await blocked.textContent(), /No new holes remain today/i, 'the changed allowance blocks the stale trip');
  await press(blocked.getByRole('button', { name: 'Back to map' }), 'Enter');
  await map.waitFor();
  assert.deepEqual(await marks.evaluateAll(cells => cells.map(cell => cell.dataset.mapCell)), [firstHole, secondHole, thirdId].sort((a, b) => mapOrder.indexOf(a) - mapOrder.indexOf(b)));
  assert.match(await allowance.textContent(), /0 of 3 new holes/);
  assert.equal(await open.isDisabled(), true);
  assert.match(await map.locator('[data-map-message]').textContent(), /opened all your new holes for today/);
  await fish(firstHole, false);
  await returnToMap();
  await fish(secondHole, false);
  await returnToMap();
  await fish(thirdId, false);
  const upgraded = (await profileCommand(page)).day;
  assert.ok(upgraded.arrivalTrip && upgraded.arrivalTrip !== thirdHole.profile.day.arrivalTrip,
    'returning to the third hole records a fresh arrival');
  assert.deepEqual(upgraded, { ...thirdHole.profile.day, currentSpot: thirdId, arrivalTrip: upgraded.arrivalTrip },
    'the stale fourth arrival preserves the trained day while revisits update the current spot');

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
  await qa.openGame();
  await showSkills();
  await press(skills.getByRole('button', { name: 'Reset points for free' }), 'Enter');
  await line.getByText('Rank 0 / 5').waitFor();
  assert.match(await skills.textContent(), /1 practice point available/);
  assert.deepEqual((await profileCommand(page)).day, upgraded);
  await qa.closeDialog(skills, skills.locator('[data-skills-close]'));
  await showMap();
  assert.equal(await marks.count(), 3);
  assert.match(await allowance.textContent(), /0 of 3 new holes/);
  await endMapDay(map, press);
  await packDayGear(page, press);
  await press(page.locator('[data-recap-next]'), 'Enter');
  await map.waitFor();
  assert.equal(await marks.count(), 0);
  assert.match(await allowance.textContent(), /3 of 3 new holes/);
  assert.equal((await profileCommand(page)).day.drillReduction, 0);
  assert.deepEqual(qa.errors, []);
});

console.log('PASS: Angler ranks leave the drill budget alone, preserve a legacy open day, and retain earned legacy capacity on the next day');
