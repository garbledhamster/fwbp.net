import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
const baseline = process.env.ICE_WALK_BASELINE === '1';

await withBrowser(async browser => {
  for (const [spot, mobile, reducedMotion] of [
    ['A3', false, false], ['A3', false, true], ['A3', true, false], ['A3', true, true],
    ['E4', false, false], ['E4', false, true], ['E4', true, false], ['E4', true, true],
  ]) {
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
      const depart = map.locator('[data-ride-menu][open] [data-ride-go]');
      if (await depart.isVisible()) await open(depart);
      const crossing = page.getByRole('dialog', { name: 'Crossing the ice' });
      await crossing.waitFor();
      const progress = crossing.getByRole('progressbar', { name: 'Trip progress' });
      const pause = crossing.getByRole('button', { name: 'Pause' });
      const status = crossing.locator('[data-feedback]');
      const pull = crossing.getByRole('button', { name: 'Pull up' });
      const pullCount = crossing.locator('[data-recovery-count]');
      assert.equal(await crossing.locator('.ice-travel-destination').textContent(), 'To ' + spot);
      if (!baseline) {
        assert.match(await crossing.locator('[data-context]').textContent(), /Weed edge.*Walk/);
        assert.equal(await crossing.locator('[data-counter]').isVisible(), false);
      }

      await page.clock.runFor(1300);
      await shot('walking');
      for (let tick = 0; tick < 650 && Number(await progress.getAttribute('value')) < 29; tick++) {
        await page.clock.runFor(100);
      }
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
        for (let tick = 0; tick < 40 && Number(await progress.getAttribute('value')) <= 32 && !await pull.isVisible(); tick++) {
          await page.clock.runFor(100);
        }
        assert.equal(await pull.isVisible(), false, 'steering around thin ice avoids the recovery stop');
        assert.ok(Number(await progress.getAttribute('value')) > 32, 'the trip advanced past the first patch');
        await shot('dodged');
        await steer(reducedMotion ? 'right' : 'left');
      } else {
        for (let tick = 0; tick < 30 && !await pull.isVisible(); tick++) await page.clock.runFor(100);
        await pull.waitFor();
        const duringFall = await progress.getAttribute('value');
        assert.equal(duringFall, '32');
        await shot('fell');
        await open(pause);
        await crossing.getByRole('heading', { name: 'Paused' }).waitFor();
        await page.clock.runFor(1600);
        assert.equal(await progress.getAttribute('value'), duringFall);
        await shot('paused');
        await open(crossing.getByRole('button', { name: 'Resume', exact: true }));
        assert.equal(await pullCount.textContent(), '0 / 6');
        for (let count = 1; count <= 6; count++) {
          await pull.press('Enter');
          if (count < 6) assert.equal(await pullCount.textContent(), `${count} / 6`);
          await page.clock.runFor(count === 6 ? 900 : 500);
        }
        await status.filter({ hasText: /back on solid ice/i }).waitFor();
        await shot('recovered');
      }

      const frames = await page.evaluate(() => [...window.walkFrames].sort((a, b) => a - b));
      assert.deepEqual(frames, reducedMotion ? [] : Array.from({ length: 16 }, (_, index) => index));
      const arrival = crossing.getByRole('button', { name: 'Drill', exact: true });
      const visitor = crossing.locator('[data-encounter-continue]');
      for (let n = 0; n < 150 && !(await arrival.isVisible()); n++) {
        assert.equal(await visitor.isVisible(), false, 'the chosen path passes the visitors without stopping');
        await page.clock.runFor(500);
      }
      await arrival.waitFor();
      await shot('arrived');
      await open(arrival);
      const drill = crossing.getByRole('heading', { name: /drill/i });
      await drill.waitFor();
      await shot('drill');
      const after = await readProfile();
      const receipts = Object.entries(after.travel.receipts);
      assert.equal(receipts.length, 1);
      const [[tripId, receipt]] = receipts;
      assert.equal(receipt.cellId, spot);
      assert.equal(receipt.modeId, 'walk');
      assert.equal(receipt.coins, 0);
      assert.equal(after.coins, before.coins);
      assert.deepEqual(after.day, { ...before.day, currentSpot: spot, arrivalTrip: tripId });
      assert.deepEqual(qa.errors, []);
      console.log(`${spot}, ${mobile ? 'touch' : 'keyboard'}, ${reducedMotion ? 'reduced' : 'normal'} motion: ${frames.length} poses, same spot, one Walk receipt, current spot saved, unchanged wallet`);
    } catch (error) {
      try { await shot('failed'); } catch { /* Keep the assertion or input failure. */ }
      console.error({ spot, mobile, reducedMotion, dialogs: await page.locator('dialog[open]').allTextContents() });
      throw error;
    } finally {
      await page.close();
    }
  }
});
