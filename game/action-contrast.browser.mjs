import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

// Exercise the real Campaign practice action at both layouts, including the
// later fishing states that reuse its gold background and currentColor icon.
await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const q = await practicePage(browser, {
      mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      configure: page => page.route('**/*', route => {
        const url = new URL(route.request().url());
        const local = new URL(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/');
        if (url.origin === local.origin && route.request().method() === 'GET') return route.continue();
        if (url.hostname === 'counts.fwbp.net') return route.fulfill({ json: { anglers: 24, hotdog: 8 } });
        return route.abort();
      }),
    });
    const { page, action, tray, press, findFish, waitForBite, tick } = q;
    const checkGold = async label => {
      const style = await action.evaluate(el => {
        const css = getComputedStyle(el);
        return { text: el.innerText, color: css.color, background: css.backgroundColor,
          icon: getComputedStyle(el.querySelector('svg')).color, shadow: css.textShadow };
      });
      assert.equal(style.text, label);
      assert.equal(style.color, 'rgb(23, 46, 38)');
      assert.equal(style.icon, style.color);
      assert.equal(style.background, 'rgb(242, 186, 88)');
      assert.equal(style.shadow, 'none');
    };
    try {
      await q.openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.getByRole('dialog', { name: 'Campaign · Mille Lacs' });
      await map.waitFor();
      await press(map.getByRole('button', { name: 'Practice', exact: true }), 'Enter');
      await press(page.getByRole('dialog', { name: 'Choose a fish' }).getByRole('button', { name: 'Yellow perch', exact: true }), 'Enter');
      await page.locator('.fishing-swimmer[data-species=perch]').waitFor();
      await checkGold('Lower lure');
      if (!mobile) {
        await action.hover(); await checkGold('Lower lure');
        await action.focus(); await checkGold('Lower lure');
      }
      // Exercise less common visual states without changing the game state.
      await action.evaluate(el => { el.disabled = true; });
      const disabled = await action.evaluate(el => {
        const css = getComputedStyle(el);
        return { color: css.color, opacity: css.opacity, filter: css.filter };
      });
      assert.deepEqual(disabled, { color: 'rgb(23, 46, 38)', opacity: '1', filter: 'grayscale(0.7)' });
      await action.evaluate(el => { el.disabled = false; el.classList.add('fishing-action-quiet'); });
      const quiet = await action.evaluate(el => {
        const css = getComputedStyle(el);
        return { color: css.color, image: css.backgroundImage };
      });
      assert.equal(quiet.color, 'rgb(255, 248, 222)');
      assert.match(quiet.image, /face-reel/);
      await action.evaluate(el => el.classList.remove('fishing-action-quiet'));
      const loosen = tray.locator('[data-loosen]');
      await loosen.evaluate(el => { el.classList.add('fishing-recommended'); el.hidden = false; });
      const recommended = await loosen.evaluate(el => {
        const css = getComputedStyle(el);
        return { color: css.color, background: css.backgroundColor, shadow: css.textShadow };
      });
      assert.deepEqual(recommended, { color: 'rgb(23, 46, 38)', background: 'rgb(242, 186, 88)', shadow: 'none' });
      await loosen.evaluate(el => { el.classList.remove('fishing-recommended'); el.hidden = true; });
      await findFish({ species: 'perch' });
      await checkGold('Jig lure');
      const box = await tray.boundingBox();
      if (mobile) await page.touchscreen.tap(30, box.y * .42);
      else await page.mouse.click(30, box.y * .42);
      await waitForBite();
      await tick(700);
      await checkGold('Set hook');
      assert.deepEqual(q.errors, []);
    } finally { await page.close(); }
  }
});
