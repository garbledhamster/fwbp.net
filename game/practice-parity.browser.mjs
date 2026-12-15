import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';

const screenshots = process.env.FISHING_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, tray, action, press, tick, findFish, waitForBite, openGame, errors } =
      await practicePage(browser, { mobile, viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 } });
    const before = await page.evaluate(async () => {
      const { loadProfile } = await import('./game/profile.mjs');
      const starter = await loadProfile();
      const testProfile = { ...starter, revision: 7, coins: 63,
        owned: [...starter.owned, 'stronger-line', 'finesse-hook', 'waxworm-bait', 'live-minnow'],
        equipped: { ...starter.equipped, line: 'stronger-line' },
        caughtSpecies: ['perch'], collectionAwards: { 'old-practice': 'perch' },
      };
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('fwbp-campaign', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction('profile', 'readwrite');
          transaction.objectStore('profile').put(testProfile, 'campaign');
          transaction.oncomplete = () => { request.result.close(); resolve(); };
          transaction.onerror = () => reject(transaction.error);
        };
      });
      return loadProfile();
    });
    const readProfile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    await page.evaluate(() => {
      window.practiceSaves = [];
      window.addEventListener('fishing:catch-saved', event => window.practiceSaves.push(event.detail.mode));
    });
    await openGame();
    const outings = page.getByRole('dialog', { name: 'Choose an outing' });
    const tutorial = page.getByRole('dialog', { name: 'Tutorial', exact: true });
    const practice = tutorial.getByRole('button', { name: 'Practice', exact: true });
    const picker = page.getByRole('dialog', { name: 'Choose a fish' });
    await press(outings.getByRole('button', { name: 'Tutorial', exact: true }), 'Enter');
    await press(practice, 'Enter');
    await picker.waitFor();
    const fishNames = ['Yellow perch', 'Rock bass', 'Walleye', 'Northern pike', 'Smallmouth bass', 'Muskie'];
    for (const name of fishNames) {
      const fish = picker.getByRole('button', { name, exact: true });
      const box = await fish.boundingBox();
      assert.ok(box && box.height >= 44 && box.y >= 0 && box.y + box.height <= (mobile ? 568 : 900), name);
    }
    assert.ok(await picker.evaluate(el => el.scrollWidth <= el.clientWidth));
    const device = mobile ? 'phone' : 'desktop';
    if (screenshots) await page.screenshot({ path: screenshots + '/picker-' + device + '.png' });
    if (mobile) await press(picker.getByRole('button', { name: 'Back to Tutorial' }), 'Enter');
    else await page.keyboard.press('Escape');
    assert.equal(await practice.evaluate(el => el === document.activeElement), true);
    await press(practice, 'Enter');
    await press(picker.getByRole('button', { name: 'Walleye', exact: true }), 'Enter');
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.deepEqual(await page.locator('.fishing-swimmer').evaluateAll(fish => fish.map(el => el.dataset.species)), ['walleye']);
    assert.equal(await tray.getByRole('button', { name: 'Jig with Waxworm bait' }).isVisible(), true);
    assert.equal(await tray.getByRole('button', { name: 'Live minnow', exact: true }).count(), 0);
    await findFish({ species: 'walleye' });
    await tray.getByRole('button', { name: 'Reel up' }).waitFor();
    await press(tray.getByRole('button', { name: 'Hot dog with upgrade', exact: true }));
    assert.equal(await tray.getByRole('button', { name: 'Hot dog with upgrade', exact: true }).getAttribute('aria-pressed'), 'true');

    await press(tray.getByRole('button', { name: 'Gear', exact: true }), 'Enter');
    const gear = page.getByRole('dialog', { name: 'Gear', exact: true });
    assert.equal(await gear.getByRole('button', { name: 'Stronger line' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await gear.getByRole('button', { name: /pro line|live minnow|pro jig setup/i }).count(), 0);
    assert.equal(await gear.getByRole('button', { name: 'Hot dog upgrade' }).getAttribute('aria-pressed'), 'true');
    assert.match(await tray.locator('[data-lure=hotdog] img').getAttribute('src'), /hotdog\.webp$/);
    await press(gear.getByRole('button', { name: 'Starter line' }), 'Enter');
    await press(gear.getByRole('button', { name: 'Fine-wire jig setup' }), 'Enter');
    await press(gear.getByRole('button', { name: 'Waxworm bait' }), 'Enter');
    assert.equal(await gear.getByRole('button', { name: 'Waxworm bait' }).getAttribute('aria-pressed'), 'false');
    if (screenshots) await page.screenshot({ path: screenshots + '/gear-' + device + '.png' });
    await press(gear.getByRole('button', { name: 'Resume fishing' }), 'Enter');
    await tray.getByRole('button', { name: 'Jig', exact: true }).waitFor();

    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    assert.equal(await action.textContent(), 'Set hook');
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('r');
    const meter = page.getByRole('meter', { name: 'Reel feedback' });
    await meter.waitFor();
    assert.equal(await tray.locator('[data-loosen]').isVisible(), false);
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
    if (screenshots) await page.screenshot({ path: screenshots + '/landed-' + device + '.png' });
    await press(landing.getByRole('button', { name: 'Continue' }), 'Enter');
    await tray.getByText('Walleye landed. Practice only.', { exact: true }).waitFor();
    assert.equal(await tray.locator('.fishing-practice-progress').isVisible(), false);
    assert.deepEqual(await readProfile(), before);
    assert.deepEqual(await page.evaluate(() => window.practiceSaves), []);
    await press(action);
    await page.locator('.fishing-swimmer[data-species="walleye"]').waitFor();
    assert.equal(await tray.getByRole('button', { name: 'Hot dog with upgrade', exact: true }).getAttribute('aria-pressed'), 'true');
    if (!mobile) {
      await findFish({ species: 'walleye' });
      await page.keyboard.press('j');
      await waitForBite();
      await tick(3400);
      assert.equal(await action.textContent(), 'Try again');
    }
    await press(tray.getByRole('button', { name: 'Menu' }), 'Enter');
    await press(page.getByRole('dialog', { name: 'Paused' }).getByRole('button', { name: 'Change fish' }), 'Enter');
    await picker.waitFor();
    await press(picker.getByRole('button', { name: 'Muskie', exact: true }), 'Enter');
    await page.locator('.fishing-swimmer[data-species="muskie"]').waitFor();
    assert.deepEqual(await readProfile(), before);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS targeted Practice and saved profile isolation ' + device);
  }
});
