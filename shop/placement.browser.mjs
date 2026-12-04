import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

const root = process.argv[2] ?? fileURLToPath(new URL('./storefront/', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const link = pathToFileURL(root + '/customizer.html').href;
  await page.goto(link + '?design=bp');
  const guide = label => page.locator('[data-placement="' + label + '"]');
  const back = guide('Back');
  const mark = back.locator('.guide-area .print');
  const backInk = page.locator('#back + .ink-field select');
  const productColor = page.locator('#product-color');
  await page.locator('#canvas-product').click();
  await page.getByText('Artwork and ink',{exact:true}).click();
  for (const shirt of ['Cool Blue', 'Black', 'White']) {
    await productColor.selectOption(shirt);
    const backing = back.locator('.guide-area');
    const background = () => backing.evaluate(area => getComputedStyle(area).backgroundColor);
    for (const ink of ['White', 'Cream', 'Black']) {
      await backInk.selectOption(ink);
      assert.equal(await mark.getAttribute('aria-label'), ink + ' BP');
      assert.equal(await background(), 'rgba(0, 0, 0, 0)', shirt + ' shirt / ' + ink + ' ink');
    }
  }
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  await mark.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => positions(state)[1].geometry);
  assert.deepEqual(before, { x: 50, y: 50, size: 70 });
  const marks = await mark.boundingBox();
  const area = await back.locator('.guide-area').boundingBox();
  const start = { x: marks.x + marks.width / 2, y: marks.y + marks.height / 2 };
  const end = { x: area.x + area.width - 1, y: area.y + area.height - 1 };
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  for (let step = 1; step < 7; step++) await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: start.x + (end.x - start.x) * step / 6, y: start.y + (end.y - start.y) * step / 6 }],
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const after = await page.evaluate(() => positions(state)[1].geometry);
  assert.ok(after.x > 95 && after.y > 95);
  assert.equal(after.size,70);
  const moved = await mark.boundingBox();
  assert.ok(moved.x + moved.width > area.x + area.width);
  assert.ok(moved.y + moved.height > area.y + area.height);
  assert.equal(await back.getByText('Cropped to print area',{exact:true}).isVisible(),true);
  assert.ok(Math.abs(moved.width / moved.height - 1) < .02);
  await selectAdjustment(page,'Size');
  await page.getByRole('button', { name: 'Enlarge Back artwork' }).press('Space');
  const enlarged = {...after,size:75};
  assert.deepEqual(await page.evaluate(() => positions(state)[1].geometry), enlarged);
  await page.locator('#canvas-product').click();
  await page.locator('#swap').click();
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  assert.deepEqual(await page.evaluate(() => positions(state)[0].geometry), enlarged);

  await page.locator('#canvas-product').click();
  for (const selection of ['Black', 'Cool Blue', 'White']) {
    await productColor.selectOption(selection);
    const result = await page.evaluate(() => {
      const color = catalog[state.model].colors[state.color];
      const expected = document.createElement('div');
      expected.style.backgroundColor = color.hex;
      return {
        colors: [...document.querySelectorAll('.garment-guide')].map(figure => getComputedStyle(figure).backgroundColor),
        expected: expected.style.backgroundColor, image: document.querySelector('#product-photo img').getAttribute('src'),
        known: color.sizeImages?.[state.size] ?? color.image,
      };
    });
    assert.deepEqual(result.colors, [result.expected, result.expected]);
    assert.equal(result.image, result.known);
  }
  await page.locator('#product-picker').selectOption('mug');
  await page.locator('#mug-scale').selectOption('Small');
  assert.equal(await page.evaluate(() => positions(state)[0].geometry.size), 25.3);
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  await selectAdjustment(page,'Move');
  await page.getByRole('button', { name: 'Move Mug print artwork down' }).tap();
  assert.equal(await page.evaluate(() => positions(state)[0].geometry.y), 55);
  assert.equal(await page.locator('#product-photo .print').count(), 0, 'catalog photo remains separate from the editable wrap');
  await page.locator('#canvas-product').click();
  await page.locator('#product-picker').selectOption('tee');
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  assert.deepEqual(await page.evaluate(() => positions(state)[0].geometry), enlarged);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  console.log('Touch drag, print-edge clipping, keyboard resize, swap, variant colors, mug and 320px passed.');
} finally {
  await browser.close();
}
