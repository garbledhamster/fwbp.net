import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height, choice] of [[1280, 800, 'Equip now'], [360, 740, 'Later'], [720, 320, 'Escape']]) {
    const mobile = width < 800;
    const { page, press, openGame, enter, tray, errors } = await practicePage(browser, { mobile, viewport: { width, height } });
    const read = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const button = (root, name) => root.getByRole('button', { name, exact: true });
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const offer = page.getByRole('dialog', { name: 'Equip Hot dog now?' });
    const shot = async id => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + id + '-' + width + '.png' });
    };
    async function open() {
      await openGame();
      await press(button(page.getByRole('dialog', { name: 'Choose an outing' }), 'Tackle shop'));
      await press(shop.locator('[data-shop-select="live-minnow"]'));
    }
    try {
      await page.evaluate(async () => {
        const { applyProfile } = await import('./game/profile.mjs');
        await applyProfile({ type: 'award', key: 'shop:0', outcome: 'landed', catch: { points: 100 } });
      });
      await open();
      assert.equal((await read()).coins, 100);
      const buy = button(shop, 'Buy Hot dog');
      assert.match(await buy.textContent(), /100 coins/);
      await shot('buy');
      await press(buy);
      await offer.waitFor();
      await offer.locator('img').evaluate(img => img.decode());
      assert.equal((await read()).coins, 0);
      assert.equal((await read()).equipped.bait, null);
      assert.ok(await offer.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
      await shot('offer');
      if (choice === 'Escape') await page.keyboard.press('Escape');
      else await press(button(offer, choice));
      await offer.waitFor({ state: 'hidden' });
      if (choice !== 'Equip now') {
        await button(shop, 'Equip Hot dog').waitFor();
        assert.equal((await read()).equipped.bait, null);
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
        await open();
        assert.equal(await buy.count(), 0);
        await press(button(shop, 'Equip Hot dog'));
      }
      await button(shop, 'Use Minnow').waitFor();
      assert.equal((await read()).equipped.bait, 'live-minnow');
      assert.equal((await read()).coins, 0);
      await shot('equipped');
      if (choice === 'Escape') {
        await press(button(shop, 'Use Minnow'));
        await button(shop, 'Equip Hot dog').waitFor();
      }
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
      await enter('Campaign', 'A3');
      const active = choice === 'Escape' ? 'minnow' : 'hotdog';
      const ids = await tray.locator('[data-lure]:visible').evaluateAll(els => els.map(el => el.dataset.lure));
      assert.deepEqual(ids, ['jig', 'spoon', active]);
      await page.keyboard.press('3');
      assert.equal(await tray.locator('[data-lure="' + active + '"]').getAttribute('aria-pressed'), 'true');
      await shot('bait');
      await press(page.locator('[data-tip-up]'));
      assert.deepEqual(await page.locator('.tip-panel[open] .tip-controls button').allTextContents(), [active === 'minnow' ? 'Sucker minnow' : 'Hot dog']);
      assert.deepEqual(errors, []);
      console.log('PASS', width, height, choice, active, 'purchase, saved choice, third slot and tip-up');
    } finally { await page.close(); }
  }
});
