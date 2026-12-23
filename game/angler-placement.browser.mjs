import {appendFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import { practicePage } from './browser-qa.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: process.env.HEADED !== '1', args: ['--mute-audio'] });

const profile = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs');
  return input ? applyProfile(input) : loadProfile();
}, command);

try {
  const viewports = [[320, 640, true], [390, 844, true], [568, 320, true], [720, 320, true], [800, 600, false], [820, 600, false], [1280, 800, false]];
  for (const [width, height, mobile] of viewports.filter(([w]) => !process.env.ANGLER_WIDTH || w === Number(process.env.ANGLER_WIDTH))) {
    const context = await browser.newContext({ hasTouch: mobile, isMobile: mobile, viewport: { width, height } });
    try {
      const { page, openGame, press, errors } = await practicePage(context, {
        mobile, viewport: { width, height },
        autoFinishTravel: false, chooseRide: true,
        configure: page => page.addInitScript(() => {
          const draw = CanvasRenderingContext2D.prototype.drawImage;
          window.drawnRides = new Set();
          CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
            const result = draw.call(this, image, ...args);
            if (this.canvas.closest('.ice-travel') && image.src?.includes('/ride-')) {
              window.drawnRides.add(image.src.split('/').pop());
              window.rideCenter = new DOMPoint(image.naturalWidth / 2, image.naturalHeight / 2).matrixTransform(this.getTransform()).x;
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
        if (id === 'walk') await page.keyboard.press('ArrowRight');
        await page.clock.runFor(2500);
        if (id !== 'walk') {
          const angler = page.locator('.ice-travel[open] [data-interact]').filter({ hasText: 'Talk to angler' });
          for (let frame = 0; frame < 80 && !await angler.isVisible(); frame++) await page.clock.runFor(250);
          await angler.waitFor();
        }
        await page.evaluate(async ({id,mobile})=>{const c=document.querySelector('.ice-travel[open]');const controls=[...c.querySelectorAll('button')].filter(x=>x.offsetParent!==null).map(x=>({text:x.innerText,disabled:x.disabled,inert:x.inert,tabIndex:x.tabIndex,rect:(()=>{let r=x.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()}));window.__rideObs={id,mobile,controls,active:document.activeElement?.outerHTML};},{id,mobile}); if (process.env.FISHING_EVIDENCE_DIR) {
          await appendFile(`${process.env.FISHING_EVIDENCE_DIR}/angler-controls.jsonl`, JSON.stringify(await page.evaluate(() => window.__rideObs)) + '\n');
          await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/angler-${width}x${height}-${id}.png` });
        }
        if (id !== 'walk') {
        const trip = page.locator('.ice-travel[open]');
        const button = trip.locator('[data-interact]');
        await button.waitFor();
        const geom = await trip.evaluate(el => {
          const box = node => { const r = node.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }; };
          return { action: box(el.querySelector('[data-interact]')), hud: box(el.querySelector('.ice-travel-top')), pause: box(el.querySelector('[data-pause]')), left: box(el.querySelector('[data-left]')), right: box(el.querySelector('[data-right]')) };
        });
        for (const control of [geom.action, geom.pause, geom.left, geom.right]) {
          assert.ok(control.width >= 44 && control.height >= 44, JSON.stringify(geom));
        }
        if (id !== 'walk' && (width <= 1000 || height <= 420)) {
          assert.ok(geom.action.top >= geom.hud.bottom && (height > 420 ? geom.action.bottom < height * .5 : geom.action.right < width * .4), `powered encounter clears HUD and foreground: ${JSON.stringify(geom)}`);
          for (const steer of [geom.left, geom.right]) assert.ok(geom.action.bottom <= steer.top || geom.action.top >= steer.bottom || geom.action.right <= steer.left || geom.action.left >= steer.right);
        }
        if (id === 'snowdog') {
          await press(button, 'Enter');
          const panel = trip.locator('[data-encounter]');
          await panel.waitFor();
          assert.ok(await trip.locator('.ice-travel-controls').evaluate(el => el.inert), 'travel controls are inert during encounter');
          assert.ok(await panel.evaluate(el => el.contains(document.activeElement) && document.activeElement.matches('button:not([hidden])')), 'focus enters a visible encounter control');
          await press(panel.locator('[data-encounter-continue]'), 'Enter');
          await panel.waitFor({ state: 'hidden' });
          const beforeX = await page.evaluate(() => window.rideCenter);
          await press(trip.locator('[data-left]'), 'Enter');
          await page.clock.runFor(800);
          const leftX = await page.evaluate(() => window.rideCenter);
          await press(trip.locator('[data-right]'), 'Enter');
          await page.clock.runFor(800);
          const rightX = await page.evaluate(() => window.rideCenter);
          assert.ok(leftX < beforeX - 5 && rightX > leftX + 5, 'steering moves the rendered ride left and right');
        }
        }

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
      console.log(`PASS ${width}x${height} ${mobile ? 'touch' : 'keyboard'} Campaign all six rides, purchases, cancel, departure, crossing assets and reload`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
