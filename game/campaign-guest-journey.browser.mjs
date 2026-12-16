import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const profile = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, tray, press, openGame, findFish, tick, reelToHole, waitForBite, closeSavedCatch, errors } =
      await practicePage(browser, { mobile, viewport: mobile ? { width: 320, height: 720 } : undefined });
    const save = await profile(page);
    const questDate = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()));
    const roster = [
      { key: 'C1:0:0', lane: 0, speciesId: 'perch', sizeRoll: .1, colorRoll: 0 },
      { key: 'C1:0:1', lane: 1, speciesId: 'perch', sizeRoll: .3, colorRoll: 0 },
      { key: 'C1:0:2', lane: 2, speciesId: 'perch', sizeRoll: .5, colorRoll: 0 },
    ];
    const fixture = {
      ...save,
      owned: [...save.owned, 'starter-license', 'fish-finder', 'underwater-camera'],
      equipped: { ...save.equipped, sonar: 'fish-finder', camera: 'underwater-camera' },
      drilledHoles: 2,
      dailyQuest: { day: questDate, count: 1, claimed: false },
      day: { id: 'guest-journey', allowance: 1, opened: ['C1'], rosters: { C1: roster }, guest: { cellId: 'B1', speciesId: 'walleye' } },
    };
    await page.evaluate(value => new Promise((resolve, reject) => {
      const open = indexedDB.open('fwbp-campaign', 1);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(value, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      open.onerror = () => reject(open.error);
    }), fixture);
    const capture = async stage => {
      if (process.env.FISHING_EVIDENCE_DIR) {
        const input = mobile ? 'touch' : 'keyboard';
        await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `guest-journey-${input}-${stage}.png`) });
      }
    };
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    const map = page.locator('.fishing-map[open]');
    await map.waitFor();
    const occupied = map.locator('[data-map-cell="B1"]');
    assert.match(await occupied.getAttribute('aria-label'), /visiting angler/);
    await press(occupied, 'Enter');
    const guest = page.locator('.fishing-guest-card[open]');
    await guest.waitFor();
    await capture('visitor');
    await press(guest.getByRole('button', { name: 'Try C1' }), 'Enter');
    await guest.waitFor({ state: 'hidden' });
    assert.equal(await map.locator('[data-map-cell="C1"]').getAttribute('aria-pressed'), 'true');

    await press(map.locator('[data-map-scout]'), 'Enter');
    const scout = page.locator('.scouting-dialog[open]');
    await scout.waitFor();
    await page.clock.resume();
    await scout.locator('[data-scout-ready] canvas').waitFor();
    await scout.locator('[data-scout-summary]').filter({ hasText: /3 fish/ }).waitFor();
    await capture('sonar');
    await press(scout.getByRole('button', { name: 'Underwater camera' }), 'Enter');
    await scout.locator('[data-scout-ready] canvas').waitFor();
    await capture('camera');
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
    assert.deepEqual((await profile(page)).day.rosters.C1, roster);
    assert.equal((await profile(page)).day.attempts?.length ?? 0, 0);
    await press(scout.getByRole('button', { name: 'Fish this hole' }), 'Enter');
    await tray.locator('[data-exit]:enabled').waitFor();
    await findFish({ species: 'perch' });
    const fishingInput = async key => {
      if (!mobile) return page.keyboard.press(key);
      const box = await tray.boundingBox();
      await page.touchscreen.tap(32, box.y * .42);
    };
    await fishingInput('j');
    await waitForBite();
    await tick(700);
    await fishingInput('r');
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    await reelToHole({ keyboard: !mobile });
    await closeSavedCatch();
    await press(tray.locator('.fishing-action'), 'Enter');

    await press(tray.getByRole('button', { name: 'Move hole', exact: true }), 'Enter');
    await map.waitFor();
    await press(map.getByRole('button', { name: 'Claim reward', exact: true }), 'Enter');
    const quest = map.getByRole('region', { name: 'Daily perch' });
    await quest.getByText(/2 of 2 yellow perch/).waitFor();
    await press(quest.getByRole('button', { name: 'Collect 15 coins' }), 'Enter');
    await quest.getByText('15 coins collected', { exact: true }).waitFor();
    await capture('receipt');
    const after = await profile(page);
    assert.equal(after.coins, 15);
    assert.equal(after.day.rosters.C1.length, 2);
    assert.equal(after.day.attempts.length, 1);
    assert.deepEqual(after.day.guest, fixture.day.guest);
    const rollback = await page.evaluate(async () => (await import('/v76/game/profile.mjs')).loadProfile());
    assert.equal(rollback.coins, after.coins);
    assert.deepEqual(rollback.landedFish, after.landedFish);
    assert.deepEqual(rollback.day, after.day);
    assert.deepEqual(rollback.equipped, after.equipped);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
console.log('PASS: visiting-angler choice, camera and sonar, real Campaign catch, one attempt and one daily receipt via keyboard and touch');
