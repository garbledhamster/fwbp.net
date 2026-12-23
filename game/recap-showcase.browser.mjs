import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height] of [[1015,772], [1440,900], [390,844], [320,568], [720,320], [568,320]]) {
    const { page, press, errors, tick } = await practicePage(browser, { viewport: { width, height }, mobile: width < 800 });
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
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${state}-${width}.png` });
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
        return { left: text.left, right: text.right, safeLeft: art.left + art.width * .42, safeRight: art.left + art.width * .94 };
      });
      assert.ok(ribbon.left >= ribbon.safeLeft && ribbon.right <= ribbon.safeRight, `${width} ${state} label clears the ribbon notch`);
      const issues = await dialog.evaluate(el => {
        const footer = el.querySelector('footer').getBoundingClientRect();
        const failures = [];
        if (el.scrollWidth > el.clientWidth + 1) failures.push('dialog overflow');
        for (const item of el.querySelectorAll('[data-recap-art], [data-recap-details], [data-recap-claim], footer button')) {
          const box = item.getBoundingClientRect();
          if (box.left < 0 || box.right > innerWidth + 1 || box.top < 0 ||
              box.bottom > (item.closest('footer') ? innerHeight : footer.top) + 1 ||
              (item.matches('button') && box.height < 44)) failures.push(item.outerHTML.slice(0,80));
        }
        return failures;
      });
      assert.deepEqual(issues, [], `${width} ${state} ${issues.join(', ')}`);
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state:'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS Day Recap', width, height);
  }
});
