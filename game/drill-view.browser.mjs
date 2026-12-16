import assert from 'node:assert/strict';
import { join } from 'node:path';
import { withBrowser } from './browser-qa.mjs';

// Exercise the actual arrival panel with a fixed spot, without replaying a
// crossing for every viewport. The full trip is covered in ride-picker.
await withBrowser(async browser => {
  for (const [width, height, shelter, index = 0] of [
    [644, 943, 'tent'], [1200, 760], [390, 844, 'ice-castle', 1],
    [720, 320, 'tent', 2], [320, 640], [1366, 768, 'ice-castle', 2],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.abort());
    await page.clock.install({ time: 100000 });
    await page.clock.pauseAt(101000);
    await page.goto(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(async ({ shelter, index }) => {
      const { runIceTravel } = await import('./game/ice-travel.mjs');
      const { augers } = await import('./game/drilling.mjs');
      // Record only sprites actually drawn on the crossing canvas.
      window.drillPaint = {};
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        if (this.canvas.closest('.ice-travel') && image.src) {
          const file = image.src.split('/').pop();
          const [x, y, w, h] = args.slice(-4);
          const transform = this.getTransform();
          const point = (x, y) => new DOMPoint(x, y).matrixTransform(transform);
          window.drillPaint[file] = { top: point(x + w / 2, y), bottom: point(x + w / 2, y + h) };
        }
        return draw.call(this, image, ...args);
      };
      window.equippedTool = augers[index].id;
      void runIceTravel({
        cell: { id: 'C4', x: 72.8, y: 250, habitat: 'Deep basin', depthFt: 35 },
        modeId: 'walk', atSpot: true, getStopAction: async () => ({ status: 'drill', pitchedShelter: shelter }),
        openHole: async () => ({ status: 'fish' }), drillOptions: { auger: augers[index], oneHold: true },
      });
    }, { shelter, index });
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
    const geometry = async () => page.evaluate(() => {
      const { drillPaint: paint, equippedTool: id } = window;
      const tool = paint[id + '.webp'];
      const body = paint['drill-' + id + '.webp'];
      const ice = paint['rival-hole.webp'];
      return tool && body && ice && {
        feet: body.bottom.y, bit: tool.bottom.y, axis: tool.top.x, rim: ice.top.x,
        surface: (ice.top.y + ice.bottom.y) / 2,
      };
    });
    await capture('ready');
    const ready = await geometry();
    assert.ok(ready, 'paint the equipped tool, matching pose and textured ice');
    assert.ok(ready.feet < ready.surface && ready.surface < panel.y);
    assert.ok(Math.abs(ready.axis - ready.rim) < 1);
    await page.keyboard.down('Space');
    await page.clock.runFor(1330);
    await capture('cut');
    const cut = await geometry();
    assert.ok(cut.bit > ready.bit && Math.abs(cut.feet - ready.feet) < 1, 'cut deeper with fixed boots');
    await page.keyboard.up('Space');
    const paused = await depth();
    assert.ok(paused > 40 && paused < 65);
    await page.clock.runFor(350);
    assert.equal(await depth(), paused);
    await page.keyboard.down('Space');
    await page.clock.runFor(1160);
    assert.equal(await depth(), 100);
    await capture('through');
    const through = await geometry();
    assert.ok(through.bit > cut.bit && Math.abs(through.feet - ready.feet) < 1);
    assert.ok(Math.abs(through.axis - ready.axis) < 1, 'shaft stays in the same hole');
    await page.keyboard.up('Space');
    assert.deepEqual(errors, []);
    console.log('Drill view, pause and breakthrough passed at', width, height);
    await page.close();
  }
});
