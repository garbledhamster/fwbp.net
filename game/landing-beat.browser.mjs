import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const q = await practicePage(browser, { mobile: true });
  const { page, tray, findFish, waitForBite, tick, press } = q;
  try {
    await q.enter('Campaign');
    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    await page.keyboard.press('r');
    const meter = page.getByRole('meter', { name: 'Reel feedback' });
    await meter.waitFor();
    const hookedArt = await page.locator('.fishing-target').innerHTML();
    await page.evaluate(() => { Math.random = () => .95; });
    const landing = page.getByRole('dialog', { name: 'Fish landed' });
    for (let i = 0; i < 180 && !await landing.isVisible(); i++) {
      await tick(260);
      if (!await meter.isVisible()) {
        await landing.waitFor({ state: 'visible' });
        break;
      }
      await page.keyboard.press('r');
    }
    await landing.waitFor({ state: 'visible' });
    assert.equal(await landing.locator('[data-landing-continue]').evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await landing.locator('[data-landing-continue]').evaluate(el => el === document.activeElement), true,
      'Tab stays in the landing view');
    assert.equal(await landing.getAttribute('data-still'), '');
    assert.equal(await landing.locator('.fishing-landing-fish').innerHTML(), hookedArt, 'the landing reuses the hooked fish art');
    assert.equal(await landing.locator('.fishing-landing-fish').evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.equal(await page.locator('.fishing-catch-popup').isVisible(), false);
    assert.match(await landing.innerText(), /yellow perch.*saved/i);
    const key = await landing.getAttribute('data-fish-key');
    const before = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).landedFish);
    assert.equal(Object.keys(before).length, 1);
    assert.ok(key);
    await page.setViewportSize({ width: 360, height: 700 });
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal(await landing.getAttribute('data-fish-key'), key);
    if (process.env.FISHING_LANDING_SCREENSHOT) await page.screenshot({ path: process.env.FISHING_LANDING_SCREENSHOT });
    await press(landing.locator('[data-landing-continue]'));
    const card = page.locator('.fishing-catch-popup');
    await card.waitFor({ state: 'visible' });
    assert.match(await card.getByRole('heading').innerText(), /yellow perch/i);
    const after = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).landedFish);
    assert.deepEqual(after, before, 'resize and skipping presentation preserve the exact saved fish');
    assert.deepEqual(q.errors, []);
  } finally { await page.close(); }
});
console.log('PASS: phone reduced-motion landing, resize, skip and exact saved specimen');
