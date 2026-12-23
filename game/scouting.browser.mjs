import assert from 'node:assert/strict';
import { join } from 'node:path';
import { finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [name, roster, viewport] of [
    ['three', [{ key: 'E4:0:0', lane: 0, speciesId: 'perch', sizeRoll: .1, colorRoll: 0 }, { key: 'E4:0:1', lane: 1, speciesId: 'pike', sizeRoll: .9, colorRoll: 0 }, { key: 'E4:0:2', lane: 2, speciesId: 'walleye', sizeRoll: .5, colorRoll: 0 }], { width: 1200, height: 720 }],
    ['empty', [], { width: 320, height: 720 }],
  ]) {
    const { page, press, errors, selectTackle, closeDialog, openGame } = await practicePage(browser, { viewport, mobile: name === 'empty' });
    const capture = suffix => page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR ?? '/tmp', `scouting-${name}-${suffix}.png`) });
    try {
      const profile = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
      await page.evaluate(({ profile, roster }) => new Promise((resolve, reject) => {
        const open = indexedDB.open('fwbp-campaign', 1);
        open.onsuccess = () => { const db = open.result; const tx = db.transaction('profile', 'readwrite');
          tx.objectStore('profile').put({ ...profile, owned: [...profile.owned, 'starter-license'], coins: 200, awards: { 'fixture:0': 100 },
            travel: { owned: ['walk', 'snowdog', 'truck'], equipped: 'truck', receipts: {} },
            day: { id: 'fixture', allowance: 2, opened: ['E4'], currentSpot: 'E4', rosters: { E4: roster } } }, 'campaign');
          tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
      }), { profile, roster });
      await page.clock.resume();
      await press(page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }), 'Enter');
      await page.locator('.fishing-title').getByRole('button', { name: 'Start Game' }).waitFor({ timeout: 30000 });
      await press(page.locator('.fishing-title').getByRole('button', { name: 'Start Game' }), 'Enter');
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.locator('.fishing-map[open]');
      await press(map.getByRole('button', { name: 'Tackle shop', exact: true }), 'Enter');
      const shop = page.getByRole('dialog', { name: 'Tackle shop' });
      await shop.locator('[data-shop-grid]').waitFor();
      for (const [id, label] of [['fish-finder', 'Fish finder'], ['underwater-camera', 'Underwater camera']]) {
        const item = await selectTackle(id);
        await item.locator('.fishing-item-hero .tackle-art').evaluate(image => image.decode());
        await press(item.getByRole('button', { name: `Buy ${label}` }), 'Enter');
        await press(item.getByRole('button', { name: `Equip ${label}` }), 'Enter');
        await item.getByText('Equipped for your next hole', { exact: true }).waitFor();
        await capture(id);
      }
      const equipped = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
      assert.equal(equipped.equipped.sonar, 'fish-finder');
      assert.equal(equipped.equipped.camera, 'underwater-camera');
      for (const category of ['line', 'hook', 'auger']) assert.equal(equipped.equipped[category], profile.equipped[category]);
      await closeDialog(shop, shop.locator('[data-shop-back]'));
      await map.waitFor();
      if (await map.locator('[data-explore-map]').isVisible()) await press(map.locator('[data-explore-map]'), 'Enter');
      await press(map.locator('[data-map-cell="A3"]'), 'Enter');
      assert.equal(await map.locator('[data-map-scout]').isHidden(), true, 'cannot scan before drilling');
      await press(map.locator('[data-spot-close]'), 'Enter');
      await press(map.locator('[data-map-cell="E4"]'), 'Enter');
      await map.locator('[data-map-cell="E4"][aria-current="location"]').waitFor({ timeout: 3000 });
      assert.match(await map.locator('[data-map-trip-summary]').textContent(), /You’re here/);
      await capture('current');
      await map.locator('[data-map-scout]').click();
      assert.equal(await page.locator('.ice-travel[open]').count(), 0, 'an on-site scan opens directly');
      const dialog = page.locator('.scouting-dialog[open]'); await dialog.waitFor();
      await dialog.locator('[data-scout-ready] canvas').waitFor();
      assert.match(await dialog.locator('[data-scout-summary]').textContent(), roster.length ? /3 fish/ : /No fish/);
      assert.equal(await dialog.locator('[data-scout-fish]').isDisabled(), !roster.length);
      await capture('sonar');
      await press(dialog.locator('[data-tool="camera"]'), 'Enter');
      await dialog.locator('[data-scout-ready] canvas').waitFor();
      await capture('camera');
      await press(dialog.locator('[data-pan="1"]'), 'Enter');
      assert.equal(await dialog.locator('.scouting-screen').getAttribute('data-pan'), '220');
      await press(dialog.locator('[data-scout-map]'), 'Enter');
      await map.waitFor();
      const after = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
      assert.deepEqual(after.day.rosters.E4, roster);
      assert.equal(after.day.attempts?.length ?? 0, 0);
      assert.deepEqual(after.travel.receipts, {}, 'the on-site scan writes no travel receipt');
      if (roster.length) {
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
        await press(map.locator('[data-map-cell="A3"]'), 'Enter');
        assert.equal(await map.locator('[data-map-cell="E4"][aria-current="location"]').count(), 1);
        assert.equal(await map.locator('[data-map-cell="A3"][aria-pressed="true"]').count(), 1);
        assert.match(await map.locator('[data-map-trip-summary]').textContent(), /Walk ·/);
        await capture('current-and-destination');
        const trip = page.getByRole('dialog', { name: 'Crossing the ice' });
        await map.locator('[data-map-drill]').press('Enter');
        await trip.waitFor();
        assert.match(await trip.locator('[data-context]').textContent(), /Walk/);
        await trip.locator('[data-pause]').press('Enter');
        await trip.locator('[data-back]').press('Enter');
        await map.locator('[data-map-cell="E4"][aria-current="location"]').waitFor();
        await press(map.locator('[data-map-cell="A3"]'), 'Enter');
        await press(map.locator('[data-map-drill]'), 'Enter');
        await page.locator('.ice-travel-drill .fishing-drill:visible').waitFor();
        await finishDrilling(page);
        await dialog.waitFor();
        await press(dialog.locator('[data-scout-fish]'), 'Enter');
        await page.locator('[data-wallet]').waitFor();
        const drilled = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
        assert.ok(drilled.day.opened.includes('A3'));
        assert.equal(drilled.day.attempts?.length ?? 0, 0);
        assert.equal(drilled.day.currentSpot, 'A3');
        assert.deepEqual(Object.values(drilled.travel.receipts).map(({ cellId, modeId }) => [cellId, modeId]), [['A3', 'walk']]);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await openGame();
        await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
        await map.locator('[data-map-cell="A3"][aria-current="location"][aria-pressed="true"]').waitFor();
      }
      assert.deepEqual(errors, []);
    } catch (e) { console.log('loader', await page.locator('.fishing-loader').innerText(), 'errors', errors); throw e; } finally { await page.close(); }
  }
});
console.log('PASS: 0/3 fish fixtures scan through equipped finder and camera without spending attempts');
