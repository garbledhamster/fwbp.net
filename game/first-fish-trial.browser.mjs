import assert from 'node:assert/strict';
import { join } from 'node:path';
import { finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';

const readSave = page => page.evaluate(async () => (await import('./game/profile.mjs?v=first-fish')).loadProfile());

await withBrowser(async browser => {
  for (const route of ['tutorial', 'campaign', 'starter']) {
    const q = await practicePage(browser, { mobile: route === 'starter', viewport: { width: 390, height: 844 } });
    const { page, tray, action, openGame, press, tick } = q;
    const map = page.locator('.fishing-map[open]');
    const shot = async name => {
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `first-fish-${name}.png`) });
      }
    };
    await openGame();
    await page.getByRole('button', { name: 'Compare first fish' }).click();
    const comparison = page.getByRole('dialog', { name: 'Compare first fish' });
    await comparison.waitFor();
    assert.equal(await comparison.locator('[data-first-fish-route]:visible').count(), 3);
    assert.ok(await comparison.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth));
    if (route === 'campaign') await comparison.getByText('One hold', { exact: true }).click();
    if (route === 'starter') await shot('comparison-portrait');
    await press(comparison.locator(`[data-first-fish-route="${route}"]`), 'Enter');
    await page.waitForURL(url => url.searchParams.get('first-fish') === route, { waitUntil: 'domcontentloaded' });
    const trialUrl = page.url();

    async function hook() {
      await q.findFish({ species: 'perch' });
      await page.keyboard.press('j');
      await q.waitForBite();
      await tick(700);
      await page.keyboard.press('r');
      await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    }
    if (route === 'tutorial') {
      await page.locator('[data-exit]:enabled').waitFor({ timeout: 15000 });
      await hook();
      await q.reelToHole({ keyboard: true });
      await action.filter({ hasText: 'Open Campaign map' }).waitFor();
      assert.deepEqual((await readSave(page)).awards, {});
      await press(action, 'Enter');
      await map.locator('.fishing-first-choice:visible').waitFor();
      assert.equal(await map.locator('[data-starter-spot]').count(), 2);
      await press(map.locator('[data-starter-spot="A3"]'), 'Enter');
    }

    if (route === 'starter') {
      await tray.locator('[data-exit]:enabled').waitFor({ timeout: 15000 });
      await action.filter({ hasText: 'Lower lure' }).waitFor();
      const ready = await readSave(page);
      assert.equal(ready.day.currentSpot, 'A3');
      assert.deepEqual(ready.day.opened, ['A3']);
      assert.equal(ready.owned.includes('starter-license'), false);
      assert.equal(Object.keys(ready.travel?.receipts ?? {}).length, 0);
      await shot('starter-ready');
      await press(action, 'Enter');
      await tick(500);
      await action.filter({ hasText: 'Jig · 1 attempt' }).waitFor();
    } else {
      await press(map.locator('[data-map-cell][aria-pressed="true"]'), 'Enter');
      await press(map.locator('[data-map-drill]'), 'Enter');
      const permit = page.getByRole('dialog', { name: 'Mille Lacs permit' });
      await press(permit.getByRole('button', { name: 'Get this permit' }), 'Enter');
      const item = page.locator('[data-item="starter-license"]');
      await press(item.getByRole('button', { name: /^(?:Buy|Claim) Mille Lacs permit$/ }), 'Enter');
      await item.getByText('Owned', { exact: true }).waitFor();
      await press(page.locator('[data-shop-back]'), 'Enter');
      await press(map.locator('[data-map-cell][aria-pressed="true"]'), 'Enter');
      await press(map.locator('[data-map-drill]'), 'Enter');
      const drill = page.locator('.fishing-drill:visible').first();
      if (route === 'tutorial') await finishDrilling(page);
      else {
        const hold = drill.getByRole('button', { name: 'Hold to drill' });
        await hold.focus();
        await shot('auger-hold');
        await page.keyboard.down('Space');
        await tick(2750);
        await page.keyboard.up('Space');
        await tick(550);
        await drill.waitFor({ state: 'hidden' });
        assert.equal((await readSave(page)).drilledHoles, 1);
      }
    }

    await tray.locator('[data-exit]:enabled').waitFor({ timeout: 15000 });
    await hook();
    await q.reelToHole({ keyboard: true, keepLandingOpen: true });
    const caught = page.locator('.fishing-catch-popup[open]');
    const reveal = page.locator('[data-landing-beat][open] [data-landing-continue]');
    await reveal.or(caught).first().waitFor();
    if (await reveal.isVisible()) await press(reveal, 'Enter');
    await caught.waitFor();
    await press(caught.locator('[data-reward-lake]'), 'Enter');
    const lake = page.getByRole('dialog', { name: 'My Lake', exact: true });
    await press(lake.getByRole('button', { name: 'Collect Reward', exact: true }), 'Enter');
    await press(lake.getByRole('button', { name: 'Back to catch', exact: true }), 'Enter');
    await caught.locator('.fishing-catch-reward').filter({ hasText: /^\d+ coins collected$/ }).waitFor();

    const claimed = await readSave(page);
    assert.equal(claimed.goalCatches.length, 1);
    assert.equal(claimed.campaignCatchRewards[claimed.goalCatches[0]].claimed, true);
    await page.goto(new URL('./', trialUrl).href, { waitUntil: 'domcontentloaded', timeout: 15000 });
    const regular = await readSave(page);
    assert.deepEqual(regular.awards, {}, 'the normal Campaign has its own save');
    await page.goto(trialUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    assert.deepEqual((await readSave(page)).campaignCatchRewards, claimed.campaignCatchRewards);
    assert.deepEqual(q.errors, []);
    await page.close();
    console.log(`PASS ${route}: public comparison entry, first perch, settled reward and isolated reload`);
  }
});
