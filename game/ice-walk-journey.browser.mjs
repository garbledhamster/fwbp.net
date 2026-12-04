import assert from 'node:assert/strict';
import { join } from 'node:path';
import { finishIceTravel, practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
const baseline = process.env.ICE_WALK_BASELINE === '1';

await withBrowser(async browser => {
  for (const [spot, mobile, reducedMotion] of [['A3', false, false], ['E4', true, false], ['A3', true, true]]) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 };
    const qa = await practicePage(browser, { mobile, viewport });
    const { page } = qa;
    await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    const readProfile = () => page.evaluate(async () => (await import('/game/profile.mjs')).loadProfile());
    const shot = name => evidence && page.screenshot({ timeout: 15000, path: join(evidence,
      `${spot}-${mobile ? 'phone' : 'desktop'}${reducedMotion ? '-reduced' : ''}-${name}.png`) });
    // Drive the real controls without waiting on motion stability in a paused test clock.
    const open = async locator => {
      await locator.waitFor();
      if (mobile) {
        await locator.scrollIntoViewIfNeeded();
        const { x, y, width, height } = await locator.boundingBox();
        await page.touchscreen.tap(x + width / 2, y + height / 2);
      } else {
        await locator.focus();
        await page.keyboard.press('Enter');
      }
    };
    try {
      await page.evaluate(async () => {
        const { applyProfile } = await import('/game/profile.mjs');
        const { profile } = await applyProfile({ type: 'award', key: 'earlier-outing:0', outcome: 'landed', catch: { points: 100 } });
        await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        window.walkFrames = new Set();
        CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
          if (image.src?.endsWith('/walk-cycle.webp') && this.canvas.closest('.ice-travel')) {
            window.walkFrames.add(args[0] / 224 + args[1] / 448 * 4);
          }
          return drawImage.call(this, image, ...args);
        };
      });
      await qa.openGame();
      await qa.press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.locator('.fishing-map[open]');
      await map.waitFor();
      await qa.press(map.locator(`[data-map-cell="${spot}"]`), 'Enter');
      const start = map.locator('[data-map-drill]');
      const before = await readProfile();
      await open(start);
      const crossing = page.getByRole('dialog', { name: 'Crossing the ice' });
      await crossing.waitFor();
      const progress = crossing.getByRole('progressbar', { name: 'Trip progress' });
      const pause = crossing.getByRole('button', { name: 'Pause' });
      const status = crossing.locator('[data-feedback]');
      assert.equal(await crossing.locator('.ice-travel-destination').textContent(), 'To ' + spot);
      if (!baseline) {
        assert.match(await crossing.locator('[data-context]').textContent(), /Weed edge.*Walk/);
        assert.equal(await crossing.locator('[data-counter]').isVisible(), false);
      }

      await page.clock.runFor(1300);
      await shot('walking');
      await page.clock.runFor(spot === 'A3' ? 2200 : 36300);
      await shot('approaching');
      if (baseline) {
        await open(pause);
        await shot('paused');
        continue;
      }

      const steer = async direction => {
        if (mobile) await open(crossing.getByRole('button', { name: 'Steer ' + direction }));
        else await page.keyboard.press(direction === 'left' ? 'ArrowLeft' : 'ArrowRight');
      };
      if (mobile) {
        if (reducedMotion) await status.filter({ hasText: /thin ice ahead/i }).waitFor();
        await steer(reducedMotion ? 'left' : 'right');
        await page.clock.runFor(1050);
        assert.doesNotMatch(await status.textContent(), /the ice broke/i);
        await shot('dodged');
      } else {
        await page.clock.runFor(800);
        await status.filter({ hasText: /the ice broke/i }).waitFor();
        const duringFall = await progress.getAttribute('value');
        assert.equal(duringFall, '32');
        await shot('fell');
        await open(pause);
        await crossing.getByRole('heading', { name: 'Paused' }).waitFor();
        await page.clock.runFor(1600);
        assert.equal(await progress.getAttribute('value'), duringFall);
        await shot('paused');
        await page.keyboard.press('Escape');
        await page.clock.runFor(1200);
        await status.filter({ hasText: /back on solid ice/i }).waitFor();
        await shot('recovered');
      }

      const frames = await page.evaluate(() => [...window.walkFrames].sort((a, b) => a - b));
      assert.deepEqual(frames, reducedMotion ? [] : Array.from({ length: 16 }, (_, index) => index));
      const duration = spot === 'A3' ? 12826 : 120000;
      const transitSoFar = spot === 'A3' ? 5300 : 38750;
      await page.clock.runFor(duration - transitSoFar - 900);
      for (let n = 0; n < 32 && !(await crossing.locator('[data-continue]').isVisible()); n++) {
        await page.clock.runFor(250);
      }
      await crossing.getByRole('heading', { name: 'Arrived at ' + spot }).waitFor();
      await shot('arrived');
      await open(crossing.getByRole('button', { name: 'Continue', exact: true }));
      await finishIceTravel(page);
      const drill = page.locator('.fishing-drill[open]');
      await drill.waitFor();
      await shot('drill');
      const after = await readProfile();
      const receipts = Object.values(after.travel.receipts);
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0].cellId, spot);
      assert.equal(receipts[0].modeId, 'walk');
      assert.equal(receipts[0].coins, 0);
      assert.equal(after.coins, before.coins);
      assert.deepEqual(after.day, before.day);
      assert.deepEqual(qa.errors, []);
      console.log(`${spot}, ${mobile ? 'touch' : 'keyboard'}, ${reducedMotion ? 'reduced' : 'normal'} motion: ${frames.length} poses, same spot, one Walk receipt, unchanged day and wallet`);
    } catch (error) {
      try { await shot('failed'); } catch { /* Keep the assertion or input failure. */ }
      console.error({ spot, mobile, reducedMotion, dialogs: await page.locator('dialog[open]').allTextContents() });
      throw error;
    } finally {
      await page.close();
    }
  }
});
