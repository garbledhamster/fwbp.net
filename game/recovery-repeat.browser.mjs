import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

// Exercise the real Campaign walk, including the short visitor window after recovery.
const cases = [
  ['A3', 320, 720, false, false], ['A3', 320, 720, true, false],
  ['E4', 320, 568, false, false], ['E4', 320, 568, true, false],
  ['A3', 500, 450, true, false], ['A3', 640, 360, true, false],
  ['A3', 1200, 720, true, false], ['A3', 320, 720, true, true],
  ['A3', 568, 320, true, false], ['A3', 400, 320, true, false],
  ['A3', 480, 320, true, false],
];

await withBrowser(async browser => {
  for (const [spot, width, height, reduced, visit] of cases.filter((_, i) => !process.env.RECOVERY_CASE || Number(process.env.RECOVERY_CASE) === i)) {
    const mobile = width < 1000;
    const { page, press, openGame } = await practicePage(browser, {
      viewport: { width, height }, mobile, autoFinishTravel: false, chooseRide: true,
    });
    try {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.evaluate(async () => {
        const m = await import('./game/profile.mjs');
        const p = await m.loadProfile();
        await m.applyProfile({ type: 'buy', id: 'starter-license', revision: p.revision });
      });
      await openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.locator('.fishing-map[open]');
      await map.waitFor();
      await press(map.locator(`[data-map-cell="${spot}"]`), 'Enter');
      await press(map.locator('[data-map-drill]'), 'Enter');
      const picker = map.locator('[data-ride-menu][open]');
      await picker.waitFor();
      assert.equal(await picker.locator('[data-ride="walk"]').getAttribute('aria-pressed'), 'true');
      await press(picker.locator('[data-ride-go]'), 'Enter');
      const trip = page.locator('.ice-travel[open]');
      await trip.waitFor();
      await page.clock.runFor(100);
      await page.clock.resume();
      const pull = trip.locator('[data-recovery-pull]:visible');
      await pull.waitFor({ timeout: 35000 });
      const box = await pull.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, 'Pull up fits on screen');
      const header = await trip.locator('.ice-travel-top').boundingBox();
      const panel = await trip.locator('.ice-travel-recovery').boundingBox();
      assert.ok(header && panel && (header.y + header.height <= panel.y || panel.y + panel.height <= header.y || header.x + header.width <= panel.x || panel.x + panel.width <= header.x), 'recovery panel leaves the trip header visible');
      assert.equal(await trip.locator('.ice-travel-destination').textContent(), `To ${spot}`);
      assert.ok(await trip.locator('progress').isVisible(), 'trip progress remains visible');
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/recovery-${width}x${height}-${reduced}.png` });
      }
      await page.evaluate(previous => {
        window.recoveryWitness = { previous, actions: [] };
        const observe = () => {
          const d = document.querySelector('.ice-travel[open]');
          if (!d) return;
          const recovery = d.querySelector('div[data-recovery]');
          for (const action of d.querySelectorAll('[data-interact], [data-stop-action]')) {
            if (!recovery.hidden || !action.getClientRects().length) continue;
            const r = action.getBoundingClientRect();
            window.recoveryWitness.actions.push({ text: action.textContent, x: r.x, y: r.y, width: r.width, height: r.height });
          }
          requestAnimationFrame(observe);
        };
        requestAnimationFrame(observe);
      }, box);
      const x = box.x + box.width / 2, y = box.y + 2;
      if (visit) {
        for (let n = 0; n < 6; n++) await press(pull, 'Enter');
        await page.waitForFunction(() => { const d = document.querySelector('.ice-travel[open]'); const b = d?.querySelector('[data-interact]'); return d?.querySelector('div[data-recovery]').hidden && b && !b.hidden && b.textContent === 'Visit Marnie'; }, null, { timeout: 10000, polling: 'raf' });
        const target = await trip.locator('[data-interact]').boundingBox();
        assert.ok(target, 'visitor action is visible');
        await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
        await trip.getByText('Tackle shop tent').waitFor();
      } else {
        for (let n = 0; n < 120; n++) {
          if (mobile) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
          const state = await trip.evaluate(d => ({
            recovery: !d.querySelector('div[data-recovery]').hidden,
            count: d.querySelector('[data-recovery-count]').textContent,
            encounter: !d.querySelector('[data-encounter]').hidden,
          }));
          assert.equal(state.encounter, false, 'repeated pulls must not open a visitor');
          if (!state.recovery && (spot === 'E4' || await page.evaluate(() => window.recoveryWitness.actions.length))) {
            assert.match(state.count, /6\s*\/\s*6/);
            break;
          }
          await page.waitForTimeout(30);
        }
      }
      if (spot === 'E4') await trip.locator('[data-stop-action]:visible').waitFor({ timeout: 45000 });
      const witness = await page.evaluate(() => window.recoveryWitness);
      assert.ok(witness.actions.length, 'a post-recovery action appeared');
      for (const action of witness.actions) {
        const a = witness.previous, b = action;
        assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          `Pull up overlaps ${b.text}: ${JSON.stringify({ a, b })}`);
      }
      console.log(`PASS ${spot} ${width}x${height} reduced=${reduced} visit=${visit} action=${witness.actions[0].text}`);
    } finally { await page.close(); }
  }
});
