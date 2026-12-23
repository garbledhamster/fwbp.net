import assert from 'node:assert/strict';
import { endMapDay, finishDrilling, packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const qa = await practicePage(browser);
  const { page, tray, openGame, press, closeDialog, findFish, waitForBite, tick, reelToHole, errors } = qa;
  const map = page.locator('.fishing-map');
  const spotId = 'A3';
  const spot = map.locator(`[data-map-cell="${spotId}"]`);
  const fishInfo = map.locator('[data-map-fish]');
  const drillButton = map.locator('[data-map-drill]');
  const campaign = page.getByRole('button', { name: 'Campaign', exact: true });
  const save = input => page.evaluate(async input => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    return input ? applyProfile(input) : loadProfile();
  }, input);
  const landing = (key, speciesId) => ({ type: 'award', key, outcome: 'landed', speciesId, catch: { points: 10 } });
  async function openMap() {
    await openGame();
    await press(campaign, 'Enter');
    await map.waitFor();
    await press(spot, 'Enter');
  }

  try {
    const starter = await save();
    assert.equal((await save({ type: 'buy', id: 'starter-license', revision: starter.revision })).status, 'bought');
    const practice = await save({ ...landing('practice:0', 'perch'), mode: 'practice' });
    assert.equal(practice.status, 'awarded');
    assert.deepEqual(practice.profile.caughtSpecies, ['perch']);
    const legacyDay = { id: 'legacy-day', allowance: 1, opened: ['E4'] };
    await page.evaluate(profile => new Promise((resolve, reject) => {
      const open = indexedDB.open('fwbp-campaign', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(profile, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    }), { ...practice.profile, elapsedMs: 35000, day: legacyDay });

    await openMap();
    const migrated = (await save()).day;
    assert.equal(migrated.id, legacyDay.id);
    assert.equal(migrated.allowance, 2);
    assert.deepEqual(migrated.opened, legacyDay.opened);
    assert.deepEqual(migrated.rosters, {});
    assert.match(await map.locator('[data-map-allowance]').textContent(), /1 of 2 new holes/);
    assert.equal(await fishInfo.isHidden(), true);
    assert.equal(await fishInfo.textContent(), '');
    assert.match(await map.locator('[data-map-budget]').textContent(), /6 of 6 attempts/i);
    await map.locator('.spot-notes').getByText(/first jig uses 1 attempt.*search timer.*outing clock changes the light.*pauses on the map/i).waitFor();
    assert.match(await map.locator('[data-map-trip-summary]').textContent(), /Uses 1 new hole/);
    assert.match(await map.locator('[data-map-water-choice]').textContent(), /new hole.*dusk.*light when you drill.*fish/i);
    await press(map.locator('[data-spot-close]'), 'Enter');
    await press(map.locator('[data-map-cell="B1"]'), 'Enter');
    assert.match(await map.locator('[data-map-water-choice]').textContent(), /25 ft.*basin.*same fish odds.*goal.*habitat/i);
    await press(map.locator('[data-spot-close]'), 'Enter');
    await press(map.locator('[data-map-cell="C1"]'), 'Enter');
    assert.match(await map.locator('[data-map-water-choice]').textContent(), /30 ft.*reef.*same fish odds.*goal.*habitat/i);
    await press(map.locator('[data-spot-close]'), 'Enter');
    await press(spot, 'Enter');
    assert.doesNotMatch(await spot.getAttribute('aria-label'), /perch|pike|recognized/i);
    assert.equal(await spot.getAttribute('data-past-catch'), null, 'Practice does not leave a map marker');
    await press(map.locator('[data-spot-close]'), 'Enter');
    await press(map.locator('[data-layer-toggle]'), 'Enter');
    await map.locator('[data-depth-legend]').waitFor();
    await map.getByRole('radio', { name: 'Temperature' }).check();
    await map.locator('[data-temperature-legend]').waitFor();
    assert.equal(await map.locator('[data-depth-legend]').isHidden(), true);
    assert.match(await map.locator('[data-map-info]').textContent(), /36 °F/);
    await press(map.locator('#map-layers [data-info-close]'), 'Enter');
    const askBryan = map.locator('[data-map-help]');
    await press(askBryan, 'Enter');
    const help = page.locator('#map-help');
    await help.locator('[data-map-layer-tip]').filter({ hasText: /near the bottom/i }).waitFor();
    await closeDialog(help, help.locator('[data-info-close]'));
    assert.equal(await askBryan.evaluate(button => button === document.activeElement), true);

    if (!await drillButton.isVisible()) await press(spot, 'Enter');
    await press(drillButton, 'Enter');
    await page.evaluate(() => { Math.random = () => .05; });
    await finishDrilling(page);
    await tray.locator('[data-exit]:enabled').waitFor();
    const opened = (await save()).day;
    const roster = opened.rosters[spotId];
    assert.ok(roster.some(fish => fish.speciesId === 'pike'), 'the fixture also puts an unrecognized fish in this hole');

    await press(tray.locator('[data-open-map]'), 'Enter');
    await map.waitFor();
    assert.match(await map.locator('[data-map-water-choice]').textContent(), /open hole.*remaining fish.*light changes.*not.*new fish/i);
    assert.match(await map.locator('[data-map-trip-summary]').textContent(), /Return free/);
    assert.match(await map.locator('[data-map-allowance]').textContent(), /0 of 2 new holes/);
    assert.match(await fishInfo.textContent(), /Recognized at this hole.*Yellow perch/);
    assert.doesNotMatch(await fishInfo.textContent(), /pike/i);
    if (!await drillButton.isVisible()) await press(spot, 'Enter');
    await press(drillButton, 'Enter');
    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    await page.keyboard.press('r');
    await reelToHole({ keyboard: true });

    const reward = page.locator('.fishing-catch-popup');
    const view = reward.getByRole('button', { name: 'My Lake', exact: true });
    await press(view, 'Enter');
    const lake = page.getByRole('dialog', { name: 'My Lake', exact: true });
    await lake.getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
    assert.match(await lake.locator('[data-catch-spots]').innerText(), /A3.*1 catch/s);
    const reference = lake.locator('[data-source]');
    assert.match(await reference.getAttribute('href'), /dnr\.state\.mn\.us.*yellowperch/);
    assert.equal(await reference.getAttribute('target'), '_blank');
    const caught = await save();
    const [[key, location]] = Object.entries(caught.catchLocations);
    assert.deepEqual(location, { cellId: spotId, speciesId: 'perch' });
    const remaining = caught.day.rosters[spotId];
    assert.equal(remaining.length, roster.length - 1);
    const removed = roster.find(fish => !remaining.some(entry => entry.key === fish.key));
    assert.equal((await save({ ...landing(key, 'perch'), dayId: opened.id, cellId: spotId, fishKey: removed.key })).status,
      'duplicate-award', 'retrying the landed fish keeps its one saved receipt');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await openMap();
    assert.deepEqual((await save()).day, caught.day, 'reload keeps the exact remaining fish and drilling allowance');
    assert.match(await map.locator('[data-map-budget]').textContent(), /5 of 6 attempts/i);
    assert.equal(await spot.getAttribute('data-hole-open'), '');
    assert.equal(await spot.getAttribute('data-past-catch'), '');

    // A different save can exhaust the hole while this map is open.
    for (const [index, fish] of remaining.entries()) {
      const result = await save({ ...landing(`other-outing:${index}`, fish.speciesId), dayId: opened.id, cellId: spotId, fishKey: fish.key });
      assert.equal(result.status, 'awarded');
    }
    if (!await drillButton.isVisible()) await press(spot, 'Enter');
    await press(drillButton, 'Enter');
    await fishInfo.filter({ hasText: /this hole is quiet/i }).waitFor();
    assert.equal(await drillButton.isDisabled(), true);
    assert.deepEqual((await save()).day.rosters[spotId], []);
    if (await drillButton.isVisible()) await press(map.locator('[data-spot-close]'));
    await endMapDay(map, press);
    await packStarterGear(page, press);
    await press(page.locator('[data-recap-next]'), 'Enter');
    await map.waitFor();
    await press(spot, 'Enter');
    assert.notEqual((await save()).day.id, opened.id);
    assert.equal(await spot.getAttribute('data-hole-open'), null);
    assert.equal(await spot.getAttribute('data-past-catch'), '');
    assert.match(await spot.getAttribute('aria-label'), /past catch/);
    assert.equal(await map.locator('[data-map-history]').isVisible(), true);
    assert.equal(await fishInfo.isHidden(), true);
    assert.equal(await drillButton.isEnabled(), true, 'a new day can stock the spot again');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
console.log('PASS: map discovery, catch locations, saved hole stock and next-day markers');
