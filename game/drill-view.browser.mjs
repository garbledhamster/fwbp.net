import assert from 'node:assert/strict';
import { join } from 'node:path';
import { withBrowser } from './browser-qa.mjs';

// Exercise the actual arrival panel with a fixed spot, without replaying a
// crossing for every viewport. The full trip is covered in ride-picker.
await withBrowser(async browser => {
  for (const [width, height] of [[1200, 760], [390, 844], [720, 320], [320, 640]]) {
    const page = await browser.newPage({
      viewport: { width, height }, reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.abort());
    await page.clock.install({ time: 100000 });
    await page.clock.pauseAt(101000);
    await page.goto(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(async () => {
      const { runIceTravel } = await import('./game/ice-travel.mjs');
      const { starterAuger } = await import('./game/drilling.mjs');
      void runIceTravel({
        cell: { id: 'A3', x: 72.8, y: 250, habitat: 'Reef', depthFt: 15 },
        modeId: 'walk', atSpot: true, getStopAction: async () => ({ status: 'drill' }),
        openHole: async () => ({ status: 'fish' }), drillOptions: { auger: starterAuger, oneHold: true },
      });
    });
    const trip = page.locator('.ice-travel[open]');
    await trip.locator('[data-stop-action]').click();
    const turn = trip.locator('[data-drill-turn]');
    await turn.focus();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(250);
    const panel = await trip.locator('[data-drill]').boundingBox();
    assert.ok(Math.abs(panel.x + panel.width / 2 - width / 2) < 1, 'console is centered');
    assert.ok(panel.y > height * .4, 'visible space for the auger');
    const buttons = trip.locator('.drill-actions button');
    assert.equal(await buttons.count(), 2);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height);
    }
    const depth = () => trip.locator('[data-drill-depth]').evaluate(el => el.value);
    const capture = async stage => {
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, stage + '-' + width + '.png') });
      }
    };
    await capture('ready');
    await page.keyboard.down('Space');
    await page.clock.runFor(1330);
    await capture('cut');
    await page.keyboard.up('Space');
    const paused = await depth();
    assert.ok(paused > 40 && paused < 65);
    await page.clock.runFor(350);
    assert.equal(await depth(), paused);
    await page.keyboard.down('Space');
    await page.clock.runFor(1160);
    assert.equal(await depth(), 100);
    await capture('through');
    await page.keyboard.up('Space');
    assert.deepEqual(errors, []);
    console.log('Drill view, pause and breakthrough passed at', width, height);
    await page.close();
  }
});
