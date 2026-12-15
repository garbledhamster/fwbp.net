import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

const command = (page, input) => page.evaluate(async input => {
  const api = await import('./game/profile.mjs');
  return input ? api.applyProfile(input) : api.loadProfile();
}, input);
async function seed(page, { permit = true, allowance = 2 } = {}) {
  const profile = await command(page);
  profile.owned = permit ? [...new Set([...profile.owned, 'starter-license'])] : profile.owned.filter(item => item !== 'starter-license');
  profile.drilledHoles = 2;
  profile.day = { id: 'guest-browser-day', allowance, opened: [], rosters: {}, guest: { cellId: 'B1', speciesId: 'walleye' } };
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
    assert.equal(await map.locator('[data-spot-menu]').evaluate(el => el.open), true);
    await press(map.locator('[data-spot-close]'), 'Enter');
    assert.deepEqual((await command(page)).day, before.day);
    if (!mobile) {
      await press(map.locator('[data-map-end]'), 'Enter');
      await packStarterGear(page, press);
      await page.locator('.fishing-day-recap[open]').waitFor();
      const id = '00000000-0000-4000-8000-000000000017';
      await Promise.all([page, second].map(tab => tab.evaluate(id => { crypto.randomUUID = () => id; }, id)));
      const next = { type: 'next-day', dayId: before.day.id };
      const results = await Promise.all([page, second].map(tab => command(tab, next)));
      assert.deepEqual(results.map(x => x.status).sort(), ['day-current', 'day-started']);
      assert.ok(results.every(x => x.profile.day.id === id));
      const [{ cellId }] = results[0].profile.day.anglers;
      assert.equal(results[0].profile.day.anglers.length, 1);
      assert.ok(!['A3', 'E4', results[0].profile.day.rare?.cellId].includes(cellId));
      assert.deepEqual(results[1].profile.day, results[0].profile.day);
    }
    await second.close();
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// A fresh player can act on the suggestion and obtain the free permit.
await withBrowser(async browser => {
  const qa = await practicePage(browser);
  const { page, press, openGame, errors } = qa;
  await seed(page, { permit: false });
  await openGame();
  await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  const map = page.locator('.fishing-map[open]');
  await map.waitFor();
  assert.equal(await map.locator('[data-spot-menu]').evaluate(el => el.open), false);
  await press(map.locator('[data-map-cell="B1"]'), 'Enter');
  const card = page.locator('.fishing-guest-card[open]');
  await card.waitFor();
  assert.match(await card.textContent(), /free Mille Lacs permit/);
  assert.doesNotMatch(await card.textContent(), /No other fishing spot/);
  if (process.env.GUEST_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.GUEST_EVIDENCE_DIR}/fresh-guest.png` });
  const target = (await card.locator('[data-guest-try]').textContent()).trim().replace('Try ', '');
  await press(card.locator('[data-guest-try]'), 'Enter');
  const spot = map.locator('[data-spot-menu][open]');
  await spot.waitFor();
  assert.match(await spot.textContent(), new RegExp(target));
  assert.match(await spot.textContent(), /permit · Free/);
  await page.waitForTimeout(100);
  assert.equal(await spot.locator('h3').evaluate(el => document.activeElement === el), true);
  if (process.env.GUEST_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.GUEST_EVIDENCE_DIR}/permit-spot.png` });
  await press(spot.getByRole('button', { name: 'Check permit' }), 'Enter');
  const permit = page.locator('.fishing-permit[open]');
  await permit.waitFor();
  await press(permit.getByRole('button', { name: 'Get this permit' }), 'Enter');
  const shop = page.getByRole('dialog', { name: 'Tackle shop' });
  await press(shop.locator('[data-item="starter-license"]').getByRole('button', { name: /^(?:Buy|Claim) Mille Lacs permit$/ }), 'Enter');
  await shop.locator('[data-item="starter-license"]').getByText('Owned', { exact: true }).waitFor();
  await qa.closeDialog(shop, shop.locator('[data-shop-back]'));
  await press(map.locator(`[data-map-cell="${target}"]`), 'Enter');
  assert.equal(await map.locator('[data-map-drill]').textContent(), 'Drill hole');
  if (process.env.GUEST_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.GUEST_EVIDENCE_DIR}/owned-spot.png` });
  assert.deepEqual(errors, []);
});

// No remaining hole and no stocked open hole means there is no viable alternative.
await withBrowser(async browser => {
  const qa = await practicePage(browser);
  const { page, press, openGame } = qa;
  await seed(page, { permit: false, allowance: 0 });
  await openGame();
  await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  const map = page.locator('.fishing-map[open]');
  await map.waitFor();
  await press(map.locator('[data-map-cell="B1"]'), 'Enter');
  const card = page.locator('.fishing-guest-card[open]');
  await card.waitFor();
  assert.match(await card.textContent(), /No other fishing spot is available today/);
  assert.equal(await card.locator('[data-guest-try]').isHidden(), true);
});
