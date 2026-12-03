import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';
await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, tray, action, press, tick, findFish, waitForBite, enter, errors } = await practicePage(browser, { mobile });
    const before = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    await enter('Practice');
    await findFish({ species: 'perch' });
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await waitForBite();
    await tick(3100);
    assert.equal(await action.textContent(), 'Try again');
    await findFish({ species: 'perch' });
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    assert.equal(await action.textContent(), 'Set hook');
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.mouse.click(38, 200);
    const meter = page.getByRole('meter', {name: 'Reel feedback'});
    await meter.waitFor();
    assert.equal(await tray.locator('[data-loosen]').isVisible(), false);
    await page.screenshot({ path: `/tmp/fwbp-practice-${mobile ? 'phone' : 'desktop'}.png` });
    if (mobile) await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (candidate, ...args) {
        const result = put.call(this, candidate, ...args);
        if (Object.keys(candidate.collectionAwards ?? {}).length) {
          IDBObjectStore.prototype.put = put;
          queueMicrotask(() => this.transaction.abort());
        }
        return result;
      };
    });
    await page.evaluate(() => { Math.random = () => .99; });
    for (let n = 0; n < 160 && await meter.isVisible(); n++) {
      await tick(200);
      if (await meter.isVisible()) {
        if (mobile) await page.touchscreen.tap(38, 200);
        else await page.keyboard.press('r');
      }
    }
    if (mobile) {
      await page.waitForFunction(() => document.querySelector('.fishing-action')?.textContent === 'Save catch');
      const unsaved = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
      assert.deepEqual(unsaved.collectionAwards, before.collectionAwards);
      await page.clock.fastForward(20 * 60 * 1000);
      assert.equal(await action.textContent(), 'Save catch');
      await press(action);
    }
    await page.waitForFunction(() => document.querySelector('.fishing-action')?.textContent === 'Next fish', null, { timeout: 10000 });
    assert.match(await tray.locator('.fishing-practice-progress').textContent(), /10 \/ 20 XP/);
    const after = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    assert.deepEqual(after.day, before.day);
    assert.equal(after.coins, before.coins);
    assert.deepEqual(after.awards, before.awards);
    assert.equal(Object.keys(after.collectionAwards).length, 1);
    if (!mobile) {
      await press(action);
      assert.equal(await action.textContent(), 'Jig lure');
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS Practice parity and save isolation ${mobile ? 'phone touch' : 'desktop keyboard'}`);
  }
});
