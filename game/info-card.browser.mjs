import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height] of [[1280,800], [360,740], [320,568], [720,320]]) {
    const mobile = width < 800;
    const { page, press, openGame, errors } = await practicePage(browser, { mobile, viewport: { width, height } });
    const map = page.locator('.fishing-map[open]');
    const water = map.locator('.fishing-map-water');
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-' + width + '.png' });
    };
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await water.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const key = map.locator('[data-layer-toggle]');
    await key.scrollIntoViewIfNeeded();
    await shot('map');
    const before = await water.boundingBox();
    await press(key, 'Enter');
    const card = map.locator('#map-layers');
    await shot('key');
    assert.deepEqual(await water.boundingBox(), before, 'opening the key must leave the lake in place');
    const box = await card.boundingBox();
    assert.ok(box.y < before.y + before.height && box.y + box.height > before.y, 'key overlaps map vertically');
    assert.ok(box.x < before.x + before.width && box.x + box.width > before.x, 'key overlaps map horizontally');
    const hole = await map.locator('[data-map-cell][aria-pressed="true"]').boundingBox();
    assert.ok(box.x >= hole.x + hole.width || box.x + box.width <= hole.x ||
      box.y >= hole.y + hole.height || box.y + box.height <= hole.y, 'selected hole stays clear');
    assert.ok(await card.evaluate(el => el.matches(':modal')));
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
    await press(card.locator('[data-map-temperature]'), 'Space');
    await card.locator('[data-temperature-legend]').waitFor();
    await shot('temp');
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'hidden' });
    assert.ok(await key.evaluate(el => el === document.activeElement));
    await press(key);
    assert.ok(await card.locator('[data-map-temperature]').isChecked());
    if (mobile) await page.touchscreen.tap(2,2);
    else await page.mouse.click(2,2);
    await card.waitFor({ state: 'hidden' });
    assert.deepEqual(await water.boundingBox(), before);
    const tips = map.locator('[data-map-help]');
    await press(tips);
    await map.locator('[data-map-layer-tip]').filter({ hasText: /near the bottom/ }).waitFor();
    await shot('tips');
    await press(map.locator('#map-help [data-info-close]'));
    assert.ok(await tips.evaluate(el => el === document.activeElement));
    await press(map.locator('[data-quest-toggle]'));
    const daily = map.locator('#map-quest');
    await shot('daily');
    assert.ok(await daily.evaluate(el => el.matches(':modal')));
    await press(daily.locator('[data-info-close]'));
    await press(map.locator('[data-map-cell="A3"]'), 'Enter');
    const spot = map.locator('[data-spot-menu]');
    const notes = spot.locator('[data-spot-notes]');
    const waterChoice = spot.locator('[data-map-water-choice]');
    assert.ok(await waterChoice.isVisible(), 'Fishing notes start open inside the spot menu');
    await shot('notes');
    await press(notes, 'Enter');
    assert.equal(await waterChoice.isVisible(), false);
    await press(spot.locator('[data-spot-close]'));
    await press(map.locator('[data-map-cell="A3"]'), 'Enter');
    assert.ok(await waterChoice.isVisible(), 'opening the spot again restores notes');
    await press(spot.locator('[data-spot-close]'));
    if (width === 360) {
      await press(key);
      await page.setViewportSize({ width: 740, height: 360 });
      await page.clock.runFor(150);
      assert.ok(await card.evaluate(el => el.matches(':modal') && el.getBoundingClientRect().bottom <= innerHeight));
      assert.ok(await card.locator('[data-map-temperature]').isChecked());
      await press(card.locator('[data-info-close]'));
      assert.ok(await key.evaluate(el => el === document.activeElement));
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS', width, height, 'map, layers, quest, notes, keyboard and dismissal');
  }
});
