import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

// Catches broken catch→card→video return, premature credit, lost study state,
// parent-pause release, duplicate payouts and accidental next-outing gear application.
async function connected(browser, viewport, mobile) {
  const { page, tray, action, status, launch, enter, press, closeDialog, tick, findFish, waitForBite, errors } =
    await practicePage(browser, { mobile, viewport, configure: async page => {
      // Verify native navigation while keeping the test independent of playback.
      await page.context().route('https://www.youtube.com/watch?**', route =>
        route.fulfill({ body: '<title>YouTube watch page</title>', contentType: 'text/html' }));
    } });
  const saved = () => page.evaluate(async () =>
    (await import('./game/profile.mjs?v=connected-rpg')).loadProfile());
  const seed = roll => page.evaluate(roll => {
    window.connectedReelRoll = undefined;
    Math.random = () => window.connectedReelRoll ?? roll;
  }, roll);
  const seedRoster = () => page.evaluate(async () => {
    const { applyProfile } = await import('./game/profile.mjs');
    const { createCampaignRoster } = await import('./game/rules.mjs');
    const { default: map } = await import('./game/lake-map-data.mjs');
    const started = await applyProfile({ type: 'begin-day' });
    if (started.status !== 'day-started') throw new Error(`Fixture could not start day: ${started.status}`);
    const cell = map.cells.find(item => item.id === 'A3');
    const values = [.6, .267, .933].flatMap(value => [value, .2, .5, .4, .1]);
    let draw = 0;
    const roster = createCampaignRoster(cell, 0, () => values[draw++ % values.length], 'perch');
    if (roster.filter(fish => fish.speciesId === 'walleye').length < 2) throw new Error('Fixture needs two walleye');
    const profile = structuredClone(started.profile);
    profile.day.questProspect = { cellId: 'A3', roster };
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('fwbp-campaign', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(profile, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  });
  const selected = () => tray.locator('[data-lure][aria-pressed="true"]').getAttribute('data-lure');
  const lake = page.locator('#your-lake');
  const player = page.locator('#player');
  const pause = page.locator('.fishing-pause');
  const reward = page.locator('.fishing-catch-popup');
  const view = reward.getByRole('button', { name: 'My Lake', exact: true });
  const tap = () => mobile ? page.touchscreen.tap(38, 95) : page.mouse.click(38, 95);
  const watchVideo = async (link, dialog) => {
    await onscreen(link);
    assert.equal(await link.getAttribute('target'), '_blank');
    const [tab] = await Promise.all([page.waitForEvent('popup'), press(link, 'Enter')]);
    await tab.waitForLoadState('domcontentloaded');
    assert.equal(tab.url(), 'https://www.youtube.com/watch?v=Elu9m3JcOEM');
    await tab.close();
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await player.locator('iframe').count(), 0, 'the parent contains no embedded player');
  };
  const capture = async name => {
    if (!process.env.FISHING_EVIDENCE_DIR) return;
    await mkdir(process.env.FISHING_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR,
      `connected-${viewport.width}x${viewport.height}-${name}.png`), animations: 'disabled' });
  };
  const onscreen = async control => {
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1 &&
      box.y + box.height <= viewport.height + 1, 'the connected action stays within the viewport');
    if (mobile) assert.ok(box.width >= 44 && box.height >= 44, 'touch action has a 44px target');
  };
  async function land(lure = 'Minnow', fail = false) {
    await press(tray.getByRole('group', { name: 'Lures' }).getByRole('button', { name: lure, exact: true }));
    await findFish({ species: lure === 'Minnow' ? 'walleye' : 'perch' });
    await tap();
    await waitForBite();
    await tick(700);
    await tap();
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    await page.evaluate(() => { window.connectedReelRoll = .99; });
    if (fail) await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const request = put.call(this, value, ...args);
        if (Object.keys(value?.landedFish ?? {}).length) {
          IDBObjectStore.prototype.put = put;
          queueMicrotask(() => this.transaction.abort());
        }
        return request;
      };
    });
    const saveRetry = action.filter({ hasText: 'Save catch' });
    const result = fail ? saveRetry : reward;
    for (let attempts = 0; attempts < 190 && !await result.isVisible(); attempts++) {
      await tick(280);
      if (!await result.isVisible()) await tap();
    }
    await result.waitFor();
  }

  // The empty collection is reached from the site's ordinary player entry.
  await press(page.locator('#fish-guide-toggle'), 'Enter');
  await page.locator('.fish-mode-hint').filter({ hasText: /0 \/ 6/ }).waitFor();
  assert.equal(await page.locator('.fish-target:visible').count(), 0);
  await press(page.locator('#fish-guide-toggle'), 'Enter');
  await seed(.6);
  await seedRoster(); // Test-only saved prospect, generated by the real roster rules.
  await enter('Campaign'); // Real officer → free permit → selected area → outing.
  assert.ok((await saved()).owned.includes('starter-license'));
  assert.ok((await saved()).day.rosters.A3.filter(fish => fish.speciesId === 'walleye').length >= 2, 'the saved hole contains both test fish');
  await land('Minnow', true);
  await action.filter({ hasText: 'Save catch' }).waitFor();
  assert.equal(await view.isVisible(), false, 'a failed save cannot claim a collection entry');
  const unsaved = await saved();
  assert.equal(unsaved.coins, 0);
  assert.deepEqual(unsaved.caughtSpecies, []);
  await press(action);
  const landing = page.locator('[data-landing-beat][open]');
  await landing.or(view).first().waitFor();
  if (await landing.isVisible()) await tick(1500);
  await view.waitFor();
  assert.equal(await action.textContent(), 'Next fish');
  const credited = await saved();
  assert.equal(credited.coins, 0);
  const pendingCoins = credited.fishRewards.walleye.coins;
  assert.ok(pendingCoins > 10, 'discovery reward covers the stronger line');
  assert.deepEqual(credited.caughtSpecies, ['walleye']);
  assert.equal(Object.keys(credited.awards).length, 1);
  const result = await status.textContent();
  assert.equal(await selected(), 'minnow');
  await capture('saved-catch');
  await onscreen(reward.locator('[data-reward-next]'));
  await onscreen(reward.locator('[data-bryan-video]'));
  await onscreen(view);
  await press(view);
  await lake.getByRole('heading', { name: 'Walleye', exact: true }).waitFor();
  await press(lake.getByRole('button', { name: 'Learn this tip', exact: true }));
  await lake.getByRole('button', { name: 'Tip learned', exact: true }).waitFor();
  await press(lake.getByRole('button', { name: 'Collect Reward', exact: true }), 'Enter');
  await lake.locator('[data-lake-wallet]').filter({ hasText: `${pendingCoins} coins` }).waitFor();
  assert.equal(await tray.locator('[data-wallet]').textContent(), `${pendingCoins} coins`);
  await capture('studied-card');
  const watch = lake.locator('[data-bryan-video]');
  await watchVideo(watch, lake);
  await tick(60000);
  await closeDialog(lake, lake.getByRole('button', { name: 'Back to catch', exact: true }));
  await lake.waitFor({ state: 'detached' });
  assert.equal(await view.evaluate(el => el === document.activeElement), true);
  assert.equal(await status.textContent(), result, 'return keeps the same landed result');
  assert.equal(await selected(), 'minnow');
  assert.deepEqual((await saved()).awards, credited.awards);
  assert.equal((await saved()).coins, pendingCoins);
  assert.equal((await saved()).elapsedMs, credited.elapsedMs, 'nested browsing consumes no Campaign time');

  // The catch and the fish card link to the same verified video.
  await watchVideo(reward.locator('[data-bryan-video]'), reward);
  await closeDialog(reward, reward.locator('[data-reward-next]')); // Later fish, same outing and lure; newly studied cue appears.
  await tick(300);
  await findFish({ species: 'walleye' });
  await page.locator('.fishing-studied-cue').filter({ hasText: /Minnow/ }).waitFor();
  assert.equal(await selected(), 'minnow');
  await press(tray.getByRole('button', { name: 'Menu', exact: true }));
  const pauseLake = pause.getByRole('button', { name: 'My Lake', exact: true });
  const timer = await tray.locator('[role=timer]').textContent();
  await press(pauseLake);
  await lake.getByRole('heading', { name: 'My Lake', exact: true }).waitFor();
  await tick(60000);
  await closeDialog(lake, lake.getByRole('button', { name: 'Return to outing', exact: true }));
  await lake.waitFor({ state: 'detached' });
  assert.equal(await pause.isVisible(), true, 'collection leaves the original Pause open');
  assert.equal(await pauseLake.evaluate(el => el === document.activeElement), true);
  await tick(60000);
  assert.equal(await tray.locator('[role=timer]').textContent(), timer, 'parent Pause still owns its hold');
  await press(pause.getByRole('button', { name: 'Tackle shop', exact: true }));
  const shop = page.locator('.fishing-shop');
  await press(shop.locator('[data-shop-select="stronger-line"]'));
  const stronger = shop.locator('[data-item="stronger-line"]');
  await press(stronger.getByRole('button', { name: 'Buy Stronger line', exact: true }));
  await press(stronger.getByRole('button', { name: 'Equip Stronger line', exact: true }));
  await stronger.getByText('Equipped for next outing', { exact: true }).waitFor();
  await shop.getByRole('status').filter({ hasText: 'Stronger line equipped for the next Campaign outing.' }).waitFor();
  await closeDialog(shop, shop.getByRole('button', { name: 'Back to Pause', exact: true }));
  assert.equal(await shop.isVisible(), false);
  assert.equal(await pause.getByRole('button', { name: 'Tackle shop', exact: true }).evaluate(el => el === document.activeElement), true);
  await press(pause.getByRole('button', { name: 'Gear', exact: true }));
  assert.match(await pause.locator('.fishing-loadout').textContent(), /This outing.*Starter line.*Next Campaign outing.*Stronger line/s);
  await capture('next-outing-gear');
  await press(pause.getByRole('button', { name: 'Back to Pause', exact: true }));
  await closeDialog(pause, pause.getByRole('button', { name: 'Resume fishing', exact: true }));
  assert.equal(await selected(), 'minnow');
  await press(tray.getByRole('button', { name: 'Menu', exact: true }));
  await press(pause.getByRole('button', { name: 'End day', exact: true }), 'Enter');
  await press(page.getByRole('dialog', { name: 'End day?' }).locator('[data-settings-confirm]'), 'Enter');
  const packing = page.getByRole('dialog', { name: 'Pack your gear' });
  for (const [item, spot] of [['starter-line', '0,0'], ['starter-hook', '2,0'], ['hand-auger', '0,1'], ['stronger-line', '3,1']]) {
    await press(packing.locator(`[data-packing-item="${item}"]`), 'Enter');
    await press(packing.locator(`[data-packing-cell="${spot}"]`), 'Enter');
    await packing.locator(`.packing-placed[data-packing-item="${item}"]`).waitFor();
  }
  await press(packing.getByRole('button', { name: 'Finish packing' }), 'Enter');
  await page.getByRole('dialog', { name: 'Day Recap' }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  const returning = await saved();
  assert.equal(returning.coins, pendingCoins - 10);
  assert.equal(returning.equipped.line, 'stronger-line');
  assert.deepEqual(returning.studiedSpecies, ['walleye']);
  assert.deepEqual(returning.awards, credited.awards);
  await press(page.locator('#fish-guide-toggle'), 'Enter');
  await page.locator('.fish-mode-hint').filter({ hasText: /1 \/ 6/ }).waitFor();
  const walleye = page.locator('.fish-target[data-fish="walleye"]:visible').first();
  if (mobile) {
    await page.getByRole('link', { name: 'First caught fish' }).tap();
    await walleye.tap();
  } else await press(walleye, 'Enter');
  const siteCard = page.locator('#fish-card');
  await siteCard.getByRole('heading', { name: 'Walleye', exact: true }).waitFor();
  await watchVideo(siteCard.locator('[data-bryan-video]'), siteCard);
  assert.equal(await siteCard.getByRole('heading', { name: 'Walleye', exact: true }).isVisible(), true);
  await closeDialog(siteCard, siteCard.getByRole('button', { name: 'Close fish card', exact: true }));
  await press(page.locator('#fish-guide-toggle'), 'Enter');
  await seed(.05); // Unsupported exact-species video: yellow perch.
  await enter('Campaign');
  await land('Jig');
  await view.waitFor();
  assert.equal(await reward.locator('[data-bryan-video]').count(), 0);
  assert.match(await reward.locator('[data-species-reference]').getAttribute('href'), /dnr\.state\.mn\.us/);
  await press(view);
  await lake.getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
  assert.equal(await lake.locator('[data-bryan-video]').count(), 0);
  assert.equal(await lake.getByRole('link', { name: 'Species reference' }).count(), 1);
  await closeDialog(lake, lake.getByRole('button', { name: 'Back to catch', exact: true }));
  await closeDialog(reward, reward.locator('[data-reward-close]'));
  await press(tray.getByRole('button', { name: 'Menu', exact: true }));
  await press(pause.getByRole('button', { name: 'End game', exact: true }), 'Enter');
  await press(page.getByRole('dialog', { name: 'End game?' }).locator('[data-settings-confirm]'), 'Enter');
  await tray.waitFor({ state: 'hidden' });
  assert.equal(await launch.isVisible(), true);
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  for (const [viewport, mobile] of [
    [{ width: 1200, height: 720 }, false],
    [{ width: 320, height: 720 }, true],
    [{ width: 720, height: 320 }, true],
  ]) {
    await connected(browser, viewport, mobile);
    console.log(`PASS: connected outing ${viewport.width}×${viewport.height}`);
  }
});
