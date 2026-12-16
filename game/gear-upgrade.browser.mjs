import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, enter, tray, press, errors } = await practicePage(browser, { mobile, campaignLiveButtons: true });
    await page.evaluate(async () => {
      const { loadProfile } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      profile.owned.push('live-minnow', 'octopus-hook');
      profile.equipped.hook = 'octopus-hook';
      profile.coins = 17;
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('fwbp-campaign', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction('profile', 'readwrite');
          transaction.objectStore('profile').put(profile, 'campaign');
          transaction.oncomplete = () => { request.result.close(); resolve(); };
          transaction.onerror = () => reject(transaction.error);
        };
      });
    });
    await enter('Campaign');
    const hotdog = tray.getByRole('button', { name: 'Hot dog', exact: true });
    await hotdog.waitFor();
    assert.equal((await hotdog.textContent()).trim(), 'Hot dog');
    assert.match(await hotdog.locator('img').getAttribute('src'), /hotdog\.webp$/);
    await press(hotdog);
    await press(tray.getByRole('button', { name: 'Gear', exact: true }));
    const gear = page.getByRole('dialog', { name: 'Gear', exact: true });
    assert.match(await gear.locator('[data-gear-active-bait]').textContent(), /Hot dog/);
    assert.match(await gear.locator('.fishing-active-tackle').textContent(), /Octopus hook.*Hot dog.*Hot dog/s);
    assert.doesNotMatch(await gear.textContent(), /Live minnow|Octopus minnow setup/);
    await press(gear.locator('[data-gear-select="live-minnow"]'));
    await press(gear.getByRole('button', { name: 'Use Minnow', exact: true }));
    const equip = gear.getByRole('button', { name: 'Equip Hot dog', exact: true });
    await equip.waitFor();
    assert.equal(await tray.locator('[data-lure="minnow"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await tray.locator('[data-lure="hotdog"]').isHidden(), true);
    await press(equip);
    await gear.getByRole('button', { name: 'Use Minnow', exact: true }).waitFor();
    assert.equal(await tray.locator('[data-lure="hotdog"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await tray.locator('[data-lure="minnow"]').isHidden(), true);
    const saved = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    assert.ok(saved.owned.includes('live-minnow'));
    assert.equal(saved.equipped.hook, 'octopus-hook');
    assert.equal(saved.coins, 17);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
console.log('PASS legacy owned Hot dog and Octopus hook in Campaign desktop and touch');
