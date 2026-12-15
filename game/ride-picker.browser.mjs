import assert from 'node:assert/strict';
import { practicePage } from './browser-qa.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: process.env.HEADED !== '1', args: ['--mute-audio'] });

const profile = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs');
  return input ? applyProfile(input) : loadProfile();
}, command);

try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({ hasTouch: mobile, isMobile: mobile, viewport: mobile ? { width: 320, height: 640 } : { width: 1280, height: 800 } });
    try {
      const { page, openGame, press, errors } = await practicePage(context, {
        mobile, viewport: mobile ? { width: 320, height: 640 } : { width: 1280, height: 800 },
        autoFinishTravel: false,
        configure: page => page.addInitScript(() => {
          const draw = CanvasRenderingContext2D.prototype.drawImage;
          window.drawnRides = new Set();
          CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
            const result = draw.call(this, image, ...args);
            if (this.canvas.closest('.ice-travel') && image.src?.includes('/ride-')) {
              window.drawnRides.add(image.src.split('/').pop());
            }
            return result;
          };
        }),
      });
      await profile(page, { type: 'award', key: 'picker-fixture:0', outcome: 'landed', catch: { points: 1000 } });
      const before = await profile(page);
      await profile(page, { type: 'buy', id: 'starter-license', revision: before.revision });
      await profile(page, { type: 'begin-day' });
      await openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.locator('.fishing-map[open]');
      await map.waitFor();
      const explore = map.locator('[data-explore-map]:visible');
      if (await explore.count()) await press(explore, 'Enter');
      const cards = map.locator('[data-ride]');
      assert.equal(await cards.count(), 6);
      await page.waitForFunction(() => [...document.querySelectorAll('[data-ride] img')].every(el => el.complete && el.naturalWidth > 0));
      const ride = id => map.locator(`[data-ride="${id}"]`);
      await press(ride('car'), 'Enter');
      await press(map.locator('[data-travel-purchase]'), 'Enter');
      await map.getByText('Unlock the Snowdog first.').waitFor();
      assert.equal(((await profile(page)).travel?.owned ?? []).includes('car'), false);
      for (const id of ['snowdog', 'car', 'snow-tractor', 'truck']) {
        await press(ride(id), 'Enter');
        assert.equal(await ride(id).getAttribute('aria-pressed'), 'true');
        await press(map.locator('[data-travel-purchase]'), 'Enter');
        await map.getByText('Vehicle purchased.').waitFor();
        assert.ok((await profile(page)).travel.owned.includes(id), `${id} saved`);
      }
      await press(map.locator('[data-travel-equip]'), 'Enter');
      await map.getByText('Default updated.').waitFor();
      assert.equal((await profile(page)).travel.equipped, 'truck');
      await ride('truck').scrollIntoViewIfNeeded();
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/ride-${mobile ? 'mobile' : 'desktop'}.png` });
      }
      const overflow = await map.locator('.ride-picker').evaluate(el => el.scrollWidth > el.clientWidth);
      assert.equal(overflow, false, 'picker fits its container');
      for (const [id, art] of [['car', 'car'], ['snow-tractor', 'tractor'], ['truck', 'truck']]) {
        await press(ride(id), 'Enter');
        await press(map.locator('[data-map-drill]'), 'Enter');
        await page.locator('.ice-travel[open]').waitFor();
        // The simulated game clock and real image decoding advance separately.
        let drawn = [];
        for (let frame = 0; frame < 80 && !drawn.length; frame++) {
          await page.clock.runFor(40);
          drawn = await page.evaluate(() => [...window.drawnRides]);
          if (!drawn.length) await page.waitForTimeout(50);
        }
        assert.ok(drawn.includes(`ride-${art}-straight.webp`), `${id} crossing, drew ${drawn.join(', ')}`);
        await page.reload();
        assert.equal((await profile(page)).travel.equipped, 'truck');
        if (id !== 'truck') {
          await openGame();
          await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
          await map.waitFor();
        }
      }
      const saved = await profile(page);
      for (const id of ['snowdog', 'car', 'snow-tractor', 'truck']) assert.ok(saved.travel.owned.includes(id));
      assert.deepEqual(errors, []);
      console.log(`PASS ${mobile ? 'touch' : 'keyboard'} Campaign purchases, default, car/tractor/truck crossing assets, reload`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
