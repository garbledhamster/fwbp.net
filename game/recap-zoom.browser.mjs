import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height] of [[160,370], [360,160], [1200,800]]) {
    const { page, press, errors, tick } = await practicePage(browser, { viewport: { width, height }, mobile: false });
    await page.evaluate(async () => {
      const { loadProfile } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      const fish = { length: 20.5, age: 4, quality: 2.95, grade: 'Standard',
        hook: { name: 'Standard hooks' }, line: { name: 'Starter line' } };
      const { openDayRecap } = await import('./game/day-recap.mjs');
      openDayRecap({ ...profile, dayRecap: { id: 'mount-check', earned: 135, catchKeys: ['a','b'] },
        bestDayCoins: 135, awards: { a: 17, b: 25 }, catchLocations: { a: { cellId: 'D4' }, b: { cellId: 'A3' } },
        campaignCatchRewards: { a: { speciesId: 'pike', claimed: true, coins: 53 },
          b: { speciesId: 'smallmouth', claimed: false, coins: 82 } },
        landedFish: { a: fish, b: { ...fish, grade: 'Trophy', length: 23 } },
      }, { onExit() {} });
      await document.fonts.ready;
    });
    await tick(1200);
    const dialog = page.getByRole('dialog', { name: 'Day Recap' });
    const art = dialog.locator('[data-recap-art]');
    const claim = dialog.locator('[data-recap-claim]');
    await dialog.waitFor();
    assert.ok(await dialog.evaluate(el => {
      const body = el.querySelector('.recap-body').getBoundingClientRect();
      const footer = el.querySelector('footer').getBoundingClientRect();
      return footer.top >= body.bottom && el.scrollWidth <= el.clientWidth;
    }), 'body and footer do not overlap or overflow horizontally');
    for (const state of ['pike','trophy']) {
      const settled = state === 'pike';
      if (!settled) await press(dialog.locator('[data-recap-catch]').nth(1), 'Enter');
      await art.evaluate(async el => {
        const image = new Image();
        image.src = getComputedStyle(el).backgroundImage.split('"')[1];
        await image.decode();
        await Promise.all([...el.querySelectorAll('image')].map(async node => {
          const fish = new Image();
          fish.src = node.href.baseVal;
          await fish.decode();
        }));
      });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/normalzoom-${state}-${width}.png` });
      assert.equal(await claim.textContent(), settled ? '53 coins collected' : 'Collect 82 coins');
      assert.equal(await claim.isDisabled(), settled);
      assert.match(await art.evaluate(el => getComputedStyle(el).backgroundImage), settled ? /mount-.*png/ : /wooden-mount/);
      assert.match(await dialog.locator('[data-recap-details]').evaluate(el => getComputedStyle(el).backgroundImage), /plaque-/);
      assert.equal(await dialog.locator('[data-recap-cheer]').textContent(), settled ? 'Nice catch!' : 'Trophy catch!');
      const ribbon = await dialog.locator('[data-recap-cheer]').evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const art = el.parentElement.getBoundingClientRect();
        return { right: text.right, safeRight: art.left + art.width * .94 };
      });
      assert.ok(ribbon.right <= ribbon.safeRight, `${width} ${state} label clears the ribbon notch`);
      if (width === 160) {
        const titleBounds = await dialog.locator('[data-recap-fish-name]').evaluate(el => {
          const range = document.createRange(); range.selectNodeContents(el);
          const text = range.getBoundingClientRect(), plate = el.getBoundingClientRect();
          return { left: text.left, right: text.right, safeLeft: plate.left + plate.width * .1, safeRight: plate.right - plate.width * .1 };
        });
        assert.ok(titleBounds.left >= titleBounds.safeLeft && titleBounds.right <= titleBounds.safeRight, JSON.stringify(titleBounds));
      }
      const statBounds = await dialog.locator('[data-recap-details]').evaluate(el => {
        const cells = [...el.querySelectorAll('div')];
        return cells.map(cell => {
          const bounds = cell.getBoundingClientRect();
          const text = [...cell.children].map(child => {
            const range = document.createRange();
            range.selectNodeContents(child);
            const box = range.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
          });
          return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom, text };
        });
      });
      for (const cell of statBounds) {
        for (const text of cell.text) {
          assert.ok(text.left >= cell.left - 1 && text.right <= cell.right + 1 &&
            text.top >= cell.top - 3 && text.bottom <= cell.bottom + 3,
          `${width} ${state}: stat text fits its cell: ${JSON.stringify(statBounds)}`);
        }
        assert.ok(cell.text[0].bottom <= cell.text[1].top + 1, `${width} ${state}: stat label and value do not overlap: ${JSON.stringify(statBounds)}`);
      }
      for (let i = 0; i < statBounds.length; i++) for (let j = i + 1; j < statBounds.length; j++) {
        const a = statBounds[i], b = statBounds[j];
        assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1,
          `${width} ${state}: stat cells do not overlap`);
      }
      // Inspect each item after the same contained scroll a keyboard user triggers.
      for (const item of await dialog.locator('[data-recap-art], [data-recap-details], [data-recap-claim], footer button').all()) {
        await item.scrollIntoViewIfNeeded();
        const box = await item.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= height + 1,
          `${width} ${state} ${await item.getAttribute('class')} visible after scrolling`);
        if (await item.evaluate(el => el.matches('button'))) assert.ok(box.height >= 44);
      }
      if (process.env.SHOTS) {
        await art.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${process.env.SHOTS}/scrolled-${state}-${width}.png` });
      }
      // Sequential focus must bring each actionable footer control into view.
      const footerButtons = await dialog.locator('footer button').all();
      await footerButtons[0].focus();
      for (const button of footerButtons) {
        assert.ok(await button.evaluate(el => el === document.activeElement));
        const box = await button.boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= height + 1);
        await page.keyboard.press('Tab');
      }

    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state:'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS Day Recap', width, height);
  }
});
