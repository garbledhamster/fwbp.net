import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';
import { chooseGuest } from './guest-anglers.mjs';

const command = (page, input) => page.evaluate(async input => {
  const api = await import('./game/profile.mjs');
  return input ? api.applyProfile(input) : api.loadProfile();
}, input);
async function seed(page) {
  const profile = await command(page);
  profile.owned = [...new Set([...profile.owned, 'starter-license'])];
  profile.drilledHoles = 2;
  profile.day = { id: 'guest-browser-day', allowance: 2, opened: [], rosters: {}, guest: { cellId: 'B1', speciesId: 'walleye' } };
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
  }), profile);
}
await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({ hasTouch: mobile, isMobile: mobile, viewport: mobile ? { width: 320, height: 640 } : { width: 1200, height: 800 } });
    const qa = await practicePage(context, { mobile, viewport: mobile ? { width: 320, height: 640 } : { width: 1200, height: 800 } });
    const { page, openGame, press, errors } = qa;
    await seed(page);
    const before = await command(page);
    const denied = await command(page, { type: 'open-hole', dayId: before.day.id, cellId: 'B1', drilled: true });
    assert.equal(denied.status, 'guest-occupied');
    assert.deepEqual(denied.profile.day, before.day);
    assert.equal(denied.profile.drilledHoles, before.drilledHoles);
    const second = await context.newPage();
    await second.goto(page.url(), { waitUntil: 'domcontentloaded' });
    assert.deepEqual((await command(second)).day, before.day);
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    const map = page.locator('.fishing-map[open]');
    await map.waitFor();
    const occupied = map.locator('[data-map-cell="B1"]');
    assert.match(await occupied.getAttribute('aria-label'), /visiting angler/);
    await occupied.focus();
    await page.screenshot({ path: `/tmp/fwbp-guest-map-${mobile ? 'phone' : 'desktop'}.png` });
    await press(occupied, 'Enter');
    const card = page.locator('.fishing-guest-card[open]');
    await card.waitFor();
    assert.match(await card.textContent(), /B1 is occupied/);
    assert.equal(await card.locator('[data-guest-try]').evaluate(el => document.activeElement === el), true);
    await page.screenshot({ path: `/tmp/fwbp-guest-card-${mobile ? 'phone' : 'desktop'}.png` });
    await press(card.locator('[data-guest-try]'), 'Enter');
    await card.waitFor({ state: 'hidden' });
    assert.notEqual(await map.locator('[data-map-cell][aria-pressed="true"]').getAttribute('data-map-cell'), 'B1');
    assert.deepEqual((await command(page)).day, before.day);
    if (!mobile) {
      await press(map.locator('[data-map-end]'), 'Enter');
      await packStarterGear(page, press);
      await page.locator('.fishing-day-recap[open]').waitFor();
      const ids = Array.from({ length: 20 }, (_, n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
      const id = ids.find(candidate => chooseGuest(candidate, 'perch', true));
      await Promise.all([page, second].map(tab => tab.evaluate(id => { crypto.randomUUID = () => id; }, id)));
      const next = { type: 'next-day', dayId: before.day.id };
      const results = await Promise.all([page, second].map(tab => command(tab, next)));
      assert.deepEqual(results.map(x => x.status).sort(), ['day-current', 'day-started']);
      assert.ok(results.every(x => x.profile.day.id === id));
      assert.deepEqual(results[0].profile.day.guest, chooseGuest(id, 'perch', true));
      assert.deepEqual(results[1].profile.day, results[0].profile.day);
    }
    await second.close();
    assert.deepEqual(errors, []);
    await context.close();
  }
});
