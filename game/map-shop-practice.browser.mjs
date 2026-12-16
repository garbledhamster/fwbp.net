import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';

const screenshots = process.env.FISHING_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const size = mobile ? 'phone' : 'desktop';
    const { page, tray, press, tick, chooseMode, openGame, findFish, waitForBite, errors } =
      await practicePage(browser, { mobile, viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 } });
    const read = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    await page.evaluate(async () => {
      const { loadProfile } = await import('./game/profile.mjs');
      const starter = await loadProfile();
      const profile = { ...starter, revision: 3, coins: 65, awards: { existing: 40 },
        owned: [...starter.owned, 'starter-license'] };
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('fwbp-campaign', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const write = request.result.transaction('profile', 'readwrite');
          write.objectStore('profile').put(profile, 'campaign');
          write.oncomplete = () => { request.result.close(); resolve(); };
          write.onerror = () => reject(write.error);
        };
      });
    });
    const map = page.getByRole('dialog', { name: 'Campaign · Mille Lacs' });
    const shopButton = map.getByRole('button', { name: 'Tackle shop', exact: true });
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const picker = page.getByRole('dialog', { name: 'Choose a fish' });
    const backMap = shop.getByRole('button', { name: 'Back to map' });
    const readHole = () => map.locator('#map-hole-title').textContent();

    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await shopButton.waitFor();
    const box = await shopButton.boundingBox();
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= (mobile ? 320 : 1440));
    await press(map.locator('[data-map-cell=E4]'), 'Enter');
    const initial = await readHole();
    await press(map.locator('[data-spot-close]'));
    const beforeBrowsing = await read();
    if (screenshots) await page.screenshot({ path: screenshots + '/map-' + size + '.png' });
    await press(shopButton, 'Enter');
    await press(backMap, 'Enter');
    await map.waitFor();
    assert.equal(await readHole(), initial);
    assert.ok(await shopButton.evaluate(el => el === document.activeElement));
    assert.deepEqual(await read(), beforeBrowsing);

    // Open an actual Campaign hole and spend an attempt before shopping.
    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-map-main]'), 'Enter');
    await chooseMode('Campaign', 'A3');
    await page.keyboard.press('ArrowDown');
    await tick(700);
    await tray.getByRole('button', { name: 'Reel up' }).waitFor();
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts.length === 1, null, { polling: 25 });
    await tick(2100);
    await press(tray.getByRole('button', { name: 'Move hole' }), 'Enter');
    await press(page.getByRole('button', { name: 'End attempt', exact: true }), 'Enter');
    await shopButton.waitFor();
    const selected = await readHole();
    assert.match(selected, /^A3/);
    const beforeBuying = await read();
    assert.equal(beforeBuying.day.opened.length, 1);
    assert.equal(beforeBuying.day.attempts.length, 1);
    await press(shopButton, 'Enter');
    await press(shop.locator('[data-shop-select="stronger-line"]'), 'Enter');
    const line = shop.locator('[data-item="stronger-line"]');
    await press(line.getByRole('button', { name: 'Buy Stronger line' }), 'Enter');
    await press(line.getByRole('button', { name: 'Equip Stronger line' }), 'Enter');
    await line.getByText('Equipped for next outing').waitFor();
    const bought = await read();
    assert.deepEqual(bought.day, beforeBuying.day);
    assert.equal(bought.coins, 55);
    await tick(6200);
    assert.deepEqual(await read(), bought, 'the Campaign clock stays paused while shopping');

    await press(shop.getByRole('button', { name: 'Practice', exact: true }), 'Enter');
    await press(picker.getByRole('button', { name: 'Walleye', exact: true }), 'Enter');
    await page.locator('.fishing-swimmer[data-species=walleye]').waitFor();
    const paused = await read();
    assert.deepEqual({ ...paused, elapsedMs: bought.elapsedMs }, bought);
    assert.ok(paused.elapsedMs >= bought.elapsedMs);
    await press(tray.getByRole('button', { name: 'Gear', exact: true }), 'Enter');
    const gear = page.getByRole('dialog', { name: 'Gear', exact: true });
    assert.equal(await gear.getByRole('button', { name: 'Stronger line' }).getAttribute('aria-pressed'), 'true');
    await press(gear.getByRole('button', { name: 'Resume fishing' }), 'Enter');
    await findFish({ species: 'walleye' });
    await press(tray.getByRole('button', { name: 'Minnow', exact: true }));
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('r');
    const meter = page.getByRole('meter', { name: 'Reel feedback' });
    await meter.waitFor();
    await page.evaluate(() => { Math.random = () => .99; });
    for (let n = 0; n < 180 && await meter.isVisible(); n++) {
      await tick(200);
      if (await meter.isVisible()) {
        if (mobile) await page.touchscreen.tap(38, 200);
        else await page.keyboard.press('r');
      }
    }
    const landing = page.locator('.fishing-landing-beat[open]');
    await landing.getByText(/Walleye.*Practice only/).waitFor();
    if (screenshots) await page.screenshot({ path: screenshots + '/practice-catch-' + size + '.png' });
    await press(landing.getByRole('button', { name: 'Continue' }), 'Enter');
    await press(tray.getByRole('button', { name: 'Menu', exact: true }), 'Enter');
    await press(page.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
    await line.getByText('Equipped for next outing').waitFor();
    await press(backMap, 'Enter');
    await map.waitFor();
    assert.equal(await readHole(), selected);
    assert.ok(await shopButton.evaluate(el => el === document.activeElement));
    assert.deepEqual(await read(), paused, 'Practice leaves the purchase, opened hole, attempt and selected day intact');
    await press(map.locator('[data-map-cell][aria-pressed=true]'));
    await press(map.getByRole('button', { name: 'Fish this hole', exact: true }), 'Enter');
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.equal(await tray.getAttribute('data-mode'), 'campaign');
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS map → shop → practice catch → shop → same Campaign hole ' + size);
  }
});
