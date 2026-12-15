import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';

const screenshots = process.env.FISHING_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const size = mobile ? 'phone' : 'desktop';
    const { page, tray, press, openGame, chooseMode, tick, errors } =
      await practicePage(browser, { mobile, viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 } });
    const saved = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    await page.evaluate(async () => {
      const { loadProfile } = await import('./game/profile.mjs');
      const starter = await loadProfile();
      const profile = { ...starter, revision: 3, coins: 65, awards: { existing: 40 } };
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
    await openGame();
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const practice = shop.getByRole('button', { name: 'Practice', exact: true });
    const picker = page.getByRole('dialog', { name: 'Choose a fish' });
    const menu = tray.getByRole('button', { name: 'Menu', exact: true });
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    const line = shop.locator('[data-item="stronger-line"]');
    await press(page.getByRole('button', { name: 'Tackle shop', exact: true }), 'Enter');
    await practice.waitFor();
    const box = await practice.boundingBox();
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= (mobile ? 320 : 1440));
    await press(shop.locator('[data-shop-select="stronger-line"]'), 'Enter');
    await press(line.getByRole('button', { name: 'Buy Stronger line' }), 'Enter');
    await shop.locator('[data-shop-message]').getByText('Stronger line purchased.', { exact: true }).waitFor();
    await press(line.getByRole('button', { name: 'Equip Stronger line' }), 'Enter');
    await line.getByText('Equipped for next outing').waitFor();
    const purchased = await saved();
    assert.equal(purchased.coins, 55);
    assert.equal(purchased.equipped.line, 'stronger-line');
    if (screenshots) await page.screenshot({ path: screenshots + '/shop-' + size + '.png' });
    await press(practice, 'Enter');
    await picker.waitFor();
    if (mobile) await press(picker.getByRole('button', { name: 'Back to shop' }), 'Enter');
    else await page.keyboard.press('Escape');
    assert.ok(await practice.evaluate(el => el === document.activeElement));
    await line.getByText('Equipped for next outing').waitFor();

    await press(practice, 'Enter');
    await press(picker.getByRole('button', { name: 'Walleye', exact: true }), 'Enter');
    await page.locator('.fishing-swimmer[data-species=walleye]').waitFor();
    await press(tray.getByRole('button', { name: 'Gear', exact: true }), 'Enter');
    const gear = page.getByRole('dialog', { name: 'Gear', exact: true });
    assert.equal(await gear.getByRole('button', { name: 'Stronger line' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await gear.getByRole('button', { name: 'Pro line' }).count(), 0);
    await press(gear.getByRole('button', { name: 'Starter line' }), 'Enter');
    await press(gear.getByRole('button', { name: 'Resume fishing' }), 'Enter');
    await press(menu, 'Enter');
    await press(pause.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
    await line.getByText('Equipped for next outing').waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-shop-practice'));
    assert.deepEqual(await saved(), purchased);

    if (!mobile) {
      await press(shop.getByRole('button', { name: 'Back to outings' }), 'Enter');
      await chooseMode('Campaign');
      await page.keyboard.press('ArrowDown');
      await tick(650);
      await tray.getByRole('button', { name: 'Reel up' }).waitFor();
      await page.keyboard.press('j');
      await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts.length === 1, null, { polling: 25 });
      await tick(2200);
      await press(menu, 'Enter');
      await press(pause.getByRole('button', { name: 'Tackle shop' }), 'Enter');
      await press(practice, 'Enter');
      await press(picker.getByRole('button', { name: 'Northern pike', exact: true }), 'Enter');
      const confirm = page.getByRole('dialog', { name: 'End this attempt?' });
      await press(confirm.getByRole('button', { name: 'Keep fishing' }), 'Enter');
      await picker.waitFor();
      await press(picker.getByRole('button', { name: 'Northern pike', exact: true }), 'Enter');
      await press(confirm.getByRole('button', { name: 'End attempt', exact: true }), 'Enter');
      await page.locator('.fishing-swimmer[data-species=pike]').waitFor();
      const during = await saved();
      assert.equal(during.day.attempts.length, 1);
      await press(menu, 'Enter');
      await press(pause.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
      await press(shop.getByRole('button', { name: 'Back to map', exact: true }), 'Enter');
      await page.getByRole('dialog', { name: 'Campaign · Mille Lacs' }).waitFor();
      assert.deepEqual(await saved(), during);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS Practice from Tackle Shop ' + size);
  }
});
