import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ headless: true });
const fixture = new URL('drill-test', process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/').href;
try {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion });
    const page = await context.newPage();
    await page.route(fixture, route => route.fulfill({ contentType: 'text/html', body: '<link rel="stylesheet" href="./game/drilling.css"><body></body>' }));
    await page.goto(fixture);
    await page.evaluate(async () => {
      const { createDrillingDialog } = await import('./game/drilling-dialog.mjs');
      const { starterAuger } = await import('./game/drilling.mjs');
      window.finished = [];
      window.drill = createDrillingDialog({ onFinish: manual => window.finished.push(manual), onBack: () => window.drill.dialog.close() });
      document.body.append(window.drill.dialog);
      window.openDrill = id => window.drill.open({ id, habitat: 'Reef', depthFt: 15 }, starterAuger, null, { oneHold: true });
      window.openDrill('A3');
    });
    const button = page.locator('[data-drill-turn]');
    const progress = page.locator('[data-drill-depth]');
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    const client = await context.newCDPSession(page);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(700);
    assert.ok(await progress.evaluate(el => el.value) > 5, 'touch hold advances cut');
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const paused = await progress.evaluate(el => el.value);
    await page.waitForTimeout(250);
    assert.equal(await progress.evaluate(el => el.value), paused, 'release pauses');
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(2100);
    assert.equal(await page.locator('.drill-stage').getAttribute('data-cut'), 'manual');
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => window.finished), [true]);
    await page.evaluate(() => { window.drill.dialog.close(); window.openDrill('E4'); });
    await button.focus();
    await page.keyboard.down('Space');
    await page.waitForTimeout(2600);
    await page.keyboard.up('Space');
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => window.finished), [true, true]);
    await context.close();
  }
  console.log('PASS: touch pause/resume and keyboard hold open first and second holes, with and without reduced motion');
} finally { await browser.close(); }
