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
        autoFinishTravel: false, chooseRide: true,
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
      const menu = map.locator('[data-spot-menu]');
      const spot = map.locator('[data-map-cell="A3"]');
      assert.equal(await map.locator('[data-map-drill]').isVisible(), false, 'map starts without the trip menu');
      assert.equal(await map.locator('.ride-picker').isVisible(), false);
      await press(spot, 'Enter');
      await menu.waitFor();
      const bounds = await menu.boundingBox();
      const { width, height } = page.viewportSize();
      assert.ok(Math.abs(bounds.x + bounds.width / 2 - width / 2) < 2);
      assert.ok(Math.abs(bounds.y + bounds.height / 2 - height / 2) < 2);
      assert.match(await menu.locator('#map-hole-title').textContent(), /A3/);
      await press(menu.locator('[data-spot-close]'), 'Enter');
      assert.equal(await menu.isVisible(), false);
      assert.equal(await spot.evaluate(el => el === document.activeElement), true);
      await press(spot, 'Enter');
      const depart = map.locator('[data-map-drill]');
      const picker = map.locator('[data-ride-menu]');
      const go = picker.locator('[data-ride-go]');
      assert.equal(await menu.locator('[data-map-water-choice]').isVisible(), true, 'notes start expanded');
      assert.equal(await depart.textContent(), 'Walk to hole');
      assert.equal(await map.locator('.ride-picker').isVisible(), false);
      await press(depart, 'Enter');
      assert.ok(await picker.evaluate(el => el.matches(':modal')));
      assert.equal(await menu.isVisible(), false);
      assert.equal(await page.locator('.ice-travel[open]').count(), 0);
      const cards = map.locator('[data-ride]');
      assert.equal(await cards.count(), 6);
      await page.waitForFunction(() => [...document.querySelectorAll('[data-ride] img')].every(el => el.complete && el.naturalWidth > 0));
      const ride = id => map.locator(`[data-ride="${id}"]`);
      const step = async dir => press(map.locator(`[data-ride-${dir}]`), 'Enter');
      const choose = async id => {
        for (let i = 0; i < 6 && await ride(id).getAttribute('aria-pressed') !== 'true'; i++) await step('next');
        assert.equal(await ride(id).getAttribute('aria-pressed'), 'true');
        const visible = await map.locator('[data-ride]:visible').evaluateAll(cards => cards
          .map(c => ({ top: c.offsetTop, left: c.offsetLeft, lit: getComputedStyle(c).filter === 'none',
            id: c.dataset.ride })).sort((a, b) => a.left - b.left));
        assert.equal(new Set(visible.map(card => card.top)).size, 1, 'vehicles occupy a single row');
        assert.deepEqual(visible.map(card => card.lit), [false, true, false]);
        assert.equal(visible[1].id, id);
        await press(ride(id), 'Enter');
      };
      assert.match(await ride('walk').locator('img').getAttribute('src'), /walk-sled\.webp(?:\?v=[^#]+)?$/);
      await step('prev');
      assert.equal(await ride('walk').getAttribute('aria-pressed'), 'false');
      await step('next');
      assert.equal(await ride('walk').getAttribute('aria-pressed'), 'true');
      await choose('car');
      await press(map.locator('[data-travel-purchase]'), 'Enter');
      await map.getByText('Unlock the Snowdog first.').waitFor();
      assert.equal(((await profile(page)).travel?.owned ?? []).includes('car'), false);
      for (const id of ['snowdog', 'snowmobile', 'car', 'snow-tractor', 'truck']) {
        await choose(id);
        assert.equal(await ride(id).getAttribute('aria-pressed'), 'true');
        await press(map.locator('[data-travel-purchase]'), 'Enter');
        await map.getByText('Vehicle purchased.').waitFor();
        assert.ok((await profile(page)).travel.owned.includes(id), `${id} saved`);
      }
      assert.equal(await go.textContent(), 'Drive to hole');
      if (mobile) await press(picker.locator('[data-ride-back]'));
      else await page.keyboard.press('Escape');
      assert.ok(await depart.evaluate(el => el === document.activeElement));
      assert.equal((await profile(page)).travel.equipped, 'walk');
      await press(depart, 'Enter');
      await choose('snowdog');
      assert.equal(await go.textContent(), 'Ride to hole');
      await choose('truck');
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/ride-${mobile ? 'mobile' : 'desktop'}.png` });
      }
      const overflow = await map.locator('.ride-picker').evaluate(el => el.scrollWidth > el.clientWidth);
      assert.equal(overflow, false, 'picker fits its container');
      for (const [id, art] of [['car', 'car'], ['snow-tractor', 'tractor'], ['truck', 'truck'], ['snowdog', 'snowdog'], ['snowmobile', 'snowmobile'], ['walk', null]]) {
        if (!await picker.isVisible()) {
          await press(spot, 'Enter');
          const last = (await profile(page)).travel.equipped;
          assert.equal(await depart.textContent(), ['snowdog', 'snowmobile'].includes(last) ? 'Ride to hole' : 'Drive to hole');
          await press(depart, 'Enter');
          assert.equal(await ride(last).getAttribute('aria-pressed'), 'true');
        }
        await choose(id);
        await press(go, 'Enter');
        await page.locator('.ice-travel[open]').waitFor();
        // The simulated game clock and real image decoding advance separately.
        let drawn = [];
        for (let frame = 0; art && frame < 80 && !drawn.length; frame++) {
          await page.clock.runFor(40);
          drawn = await page.evaluate(() => [...window.drawnRides]);
          if (!drawn.length) await page.waitForTimeout(50);
        }
        if (art) assert.ok(drawn.includes(`ride-${art}-straight.webp`), `${id} crossing, drew ${drawn.join(', ')}`);
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
        assert.equal((await profile(page)).travel.equipped, id);
        if (id !== 'walk') {
          await openGame();
          await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
          await map.waitFor();
        }
      }
      const saved = await profile(page);
      for (const id of ['snowdog', 'snowmobile', 'car', 'snow-tractor', 'truck']) assert.ok(saved.travel.owned.includes(id));
      assert.deepEqual(errors, []);
      console.log(`PASS ${mobile ? 'touch' : 'keyboard'} Campaign all six rides, purchases, cancel, departure, crossing assets and reload`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
