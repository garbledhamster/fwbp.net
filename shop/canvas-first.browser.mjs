import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origin = process.env.TACKLE_SHOP_URL;
const target = origin ? new URL('/customizer?design=bp', origin).href
  : new URL('?design=bp', pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html', import.meta.url)))).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
test.after(() => browser.close());

async function open(t, viewport) {
  const phone = viewport.width < 600;
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  page.setDefaultTimeout(4000);
  t.after(() => page.close());
  await page.goto(target);
  assert.equal(await page.locator('.canvas-workspace').count(), 1, 'the saved design opens the Canvas First workspace');
  return page;
}

const sides = page => page.getByRole('group', { name: 'Print side' });
const controls = page => page.locator('#canvas-tools');

test('a saved design opens its artwork side and supports editing and resuming a layered receipt', async t => {
  const page = await open(t, { width: 390, height: 844 });
  assert.equal(await sides(page).getByRole('button', { name: /Back/ }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Select BP, layer 1' }).isVisible(), true);
  await sides(page).getByRole('button', { name: /Front/ }).tap();
  await page.getByRole('button', { name: 'Add artwork', exact: true }).tap();
  let library = page.getByRole('dialog', { name: 'Add artwork' });
  await library.getByLabel('Artwork to add').selectOption('fwbp');
  await library.getByRole('button', { name: 'Add artwork', exact: true }).tap();
  await controls(page).getByRole('button', { name: 'Size', exact: true }).tap();
  const range = controls(page).getByRole('slider', { name: /width|size/i });
  assert.equal(await range.isVisible(), true);
  const width = Number(await range.inputValue());
  await range.press('ArrowRight');
  assert.ok(Number(await range.inputValue()) > width);
  await page.getByRole('button', { name: 'Add to preview cart' }).tap();
  const opener = page.getByRole('link', { name: 'Preview cart 1' });
  await opener.tap();
  const cart = page.getByRole('dialog', { name: 'Preview cart' });
  const content = await cart.innerText();
  assert.match(content, /Front[\s\S]+FWBP[\s\S]+Back[\s\S]+BP/);
  await cart.getByRole('button', { name: 'Continue editing' }).tap();
  assert.equal(await sides(page).getByRole('button', { name: /Front/ }).getAttribute('aria-pressed'), 'true');
  assert.equal(await range.isVisible(), true);
  assert.equal(await opener.evaluate(el => document.activeElement === el), true);
  await page.reload();
  assert.equal(await page.locator('#cart-count').innerText(), '0');
});

test('shopper can reach the guide and Add with desktop, phone and small viewport layouts', async t => {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 568], [844, 390]]) {
    const page = await open(t, { width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const box = await page.locator('[data-placement="Back"] .guide-area').boundingBox();
    assert.ok(box?.width > 40 && box.y >= 0 && box.y < height, 'print area starts in the viewport');
    const add = page.getByRole('button', { name: 'Add to preview cart' });
    await add.focus();
    const action = await add.boundingBox();
    assert.ok(action.y >= 0 && action.y + action.height <= height + 1, 'Add is reachable by focus');
  }
});
