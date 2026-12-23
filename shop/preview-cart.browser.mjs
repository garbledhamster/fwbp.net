import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const candidate = process.env.TACKLE_STOREFRONT
  ?? (!process.env.TACKLE_SHOP_URL ? fileURLToPath(new URL('./storefront/', import.meta.url)) : undefined);
const origin = process.env.TACKLE_SHOP_URL ?? 'https://tackle.test';
const customizer = new URL('/customizer', origin);
const contentTypes = {
  html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
  svg: 'image/svg+xml', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2',
};

async function visit(check, viewport = { width: 390, height: 844 }) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 500 });
    page.setDefaultTimeout(3500);
    if (candidate) {
      // Block external services and all writes before the first navigation.
      await page.route('**/*', route => route.abort());
      await page.route(`${origin}/**`, async route => {
        if (route.request().method() !== 'GET') return route.abort();
        const pathname = new URL(route.request().url()).pathname;
        const file = pathname === '/customizer' ? '/customizer.html' : pathname === '/' ? '/index.html' : pathname;
        const contentType = contentTypes[file.split('.').at(-1)] ?? 'application/octet-stream';
        await route.fulfill({ contentType, body: await readFile(resolve(candidate, '.' + file)) });
      });
    }
    await check(page);
  } finally {
    await browser.close();
  }
}

async function openDesign(page, design) {
  const url = new URL(customizer);
  if (design) url.searchParams.set('design', design);
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  await page.locator('#product-color option').first().waitFor({ state: 'attached' });
}

async function product(page, fn) {
  await page.locator('#canvas-product').click();
  await fn();
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
}
async function chooseArt(page, side, name) {
  if (!await page.locator('.canvas-product-details').first().evaluate(el=>el.open)) await page.getByText('Artwork and ink',{exact:true}).click();
  const menu = page.locator('#' + side);
  await menu.locator('summary').click();
  await menu.getByRole('button', { name, exact: true }).click();
}

function expectedLine(page) {
  return page.evaluate(() => ({
    product: state.product,
    color: state.color,
    size: state.size,
    variantId: catalog[state.model].colors[state.color].sizes[state.size],
    model: state.model,
    mugScale: state.product === 'mug' ? state.mugScale : null,
    prints: positions(state),
  }));
}

const cart = page => page.locator('#preview-cart');
const count = page => page.locator('#cart-count');
const add = page => page.getByRole('button', { name: 'Add to preview cart', exact: true });

test('preview cart identifies its lifetime and keeps its keyboard reading position', async () => {
  await visit(async page => {
    await openDesign(page, 'bp');
    const link = page.getByRole('link', { name: /^Preview cart 0$/ });
    await link.press('Enter');
    const focused = await cart(page).evaluate(element =>
      document.activeElement === element || element.contains(document.activeElement));
    assert.equal(focused, true, 'activating Preview cart moves DOM focus to the receipt');
    assert.match(await cart(page).innerText(), /Ordering is closed/);
    assert.match(await cart(page).innerText(), /Reloading clears (?:the|your) preview cart/i);
    await page.getByRole('button',{name:'Continue editing'}).click();
    assert.equal(await link.evaluate(el=>document.activeElement === el), true, 'closing returns focus to cart link');
    await link.tap();
    assert.equal(await cart(page).evaluate(element =>
      document.activeElement === element || element.contains(document.activeElement)), true);
  });
});

test('Add announces the action and stores independent Walleye, BP and embroidery receipts', async () => {
  await visit(async page => {
    await openDesign(page, 'walleye-catch');
    assert.equal(await count(page).innerText(), '0');
    assert.match(await cart(page).textContent(), /Your cart is empty/);
    await product(page, async()=>{ await page.locator('#product-color').selectOption('Cool Blue'); await page.locator('#size').selectOption('S'); });
    const first = await expectedLine(page);
    assert.equal(first.prints[1].art, 'walleye-catch');
    await add(page).tap();
    const status = page.getByRole('status').filter({ hasText: /added/i });
    assert.match(await status.innerText(), /Walleye Catch/i);
    assert.match(await status.innerText(), /1 item\b/i);
    assert.equal(await count(page).innerText(), '1');

    await product(page, async()=>{ await chooseArt(page, 'back', 'BP'); await page.locator('#product-color').selectOption('White'); await page.locator('#size').selectOption('M'); });
    const second = await expectedLine(page);
    assert.notEqual(first.variantId, second.variantId);
    assert.deepEqual(second.prints.map(({ geometry, ...print }) => print), [
      { label: 'Front', art: '', ink: null }, { label: 'Back', art: 'bp', ink: 'Black' },
    ]);
    await add(page).tap();
    assert.match(await status.innerText(), /BP/i);
    assert.match(await status.innerText(), /2 items\b/i);

    await product(page, async()=>{ await page.locator('#product-picker').selectOption('hat'); await chooseArt(page, 'front', 'BP'); await page.getByRole('combobox', { name: /thread color/i }).selectOption('Gold'); });
    const third = await expectedLine(page);
    assert.deepEqual(third.prints.map(({ geometry, ...print }) => print), [{
      label: 'Hat front', art: 'bp', ink: null, technique: 'Flat embroidery',
      placement: 'embroidery_front', thread: 'Gold', threadNumber: 1951,
    }]);
    await add(page).tap();
    assert.match(await status.innerText(), /3 items\b/i);
    await product(page, ()=>page.locator('#product-picker').selectOption('mug'));
    assert.deepEqual(await page.evaluate(() => state.cart.map(({id,quantity,editor,...line})=>line)), [first, second, third]);
    await page.getByRole('link',{name:/^Preview cart/}).click();
    const receipts = cart(page).getByRole('listitem');
    assert.equal(await receipts.count(), 3);
    for (const details of await receipts.getByText('Placement details',{exact:true}).all()) await details.click();
    const [walleye, bp, hat] = await receipts.allInnerTexts();
    for (const value of ["T-shirt", "Men’s fitted", "Cool Blue", "Back", "Walleye Catch"]) {
      assert.match(walleye.replaceAll("'", "’"), new RegExp(value));
    }
    assert.match(walleye, /\bS\b/);
    assert.match(walleye, /Front\W*None/);
    assert.match(bp, /White/);
    assert.match(bp, /\bM\b/);
    assert.match(bp, /Back\W*BP\W*Black/);
    assert.match(hat, /Hat front/);
    assert.match(hat, /Flat embroidery/i);
    assert.match(hat, /Gold thread/i);

    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await count(page).innerText(), '0');
    assert.match(await cart(page).textContent(), /Your cart is empty/);
    assert.equal(await cart(page).getByRole('listitem').count(), 0);
  });
});


test('each receipt keeps the position and size saved from the guide', async () => {
  await visit(async page => {
    await openDesign(page, 'bp');
    const guide = page.locator('[data-placement="Back"]');
    const geometry = () => page.evaluate(() => positions(state).find(print => print.label === 'Back').geometry);
    await selectAdjustment(page,'Size');
    const shrink = page.getByRole('button', { name: 'Shrink Back artwork', exact: true });
    const moveRight = page.getByRole('button', { name: 'Move Back artwork right', exact: true });
    const moveDown = page.getByRole('button', { name: 'Move Back artwork down', exact: true });
    const reset = page.getByRole('button', { name: 'Reset Back artwork', exact: true });
    assert.equal(await shrink.count(), 1, 'the occupied guide offers keyboard resizing');

    const initial = await geometry();
    await shrink.press('Space');
    assert.equal(await shrink.evaluate(button => button === document.activeElement), true);
    await selectAdjustment(page,'Move');
    await moveRight.press('Space');
    const first = await geometry();
    assert.ok(first.size < initial.size);
    assert.ok(first.x > initial.x);
    await add(page).tap();

    await reset.press('Space');
    assert.deepEqual(await geometry(), initial);
    await moveDown.press('Space');
    const second = await geometry();
    assert.ok(second.y > initial.y);
    await add(page).tap();

    await reset.press('Space');
    await product(page, ()=>page.locator('#product-color').selectOption('Black'));
    await page.getByRole('link',{name:/^Preview cart/}).click();
    const stored = await page.evaluate(() => state.cart.map(item => item.prints.find(print => print.label === 'Back').geometry));
    assert.deepEqual(stored, [first, second]);
    for (const details of await cart(page).getByText('Placement details',{exact:true}).all()) await details.click();
    const receipts = await cart(page).locator('.receipt-geometry').allInnerTexts();
    const percent = value => Math.round(value * 10) / 10 + '%';
    assert.deepEqual(receipts, [first, second].map(({ x, y, size }) =>
      `Center ${percent(x)} from left, ${percent(y)} from top · Size ${percent(size)} of box`));
  });
});

for (const [width, height, design] of [[844, 390, 'Walleye Catch'], [667, 375, 'BP']]) {
  test(`history restores visible cart focus at ${width}x${height}`, async () => {
    await visit(async page => {
      await page.goto(`${origin}/index.html#merch`);
      await page.getByRole('link', { name: design, exact: true }).click();
      await add(page).click();
      const link = page.getByRole('link', { name: /^Preview cart/ });
      await link.focus();
      await page.keyboard.press('Enter');
      assert.equal(await cart(page).evaluate(el => el === document.activeElement), true);
      await page.evaluate(() => {
        window.focusAttempts = [];
        const focus = HTMLElement.prototype.focus;
        HTMLElement.prototype.focus = function (...args) {
          const inert = Boolean(this.closest('[inert]'));
          focus.apply(this, args);
          window.focusAttempts.push({id:this.id, inert, focused:document.activeElement === this});
        };
      });
      await page.goBack();
      await page.locator('#session-shelf[open]').waitFor();
      assert.equal(await page.locator('#session-shelf').evaluate(el => el.open), true);
      await page.evaluate(() => { window.focusAttempts = []; });
      await page.goForward();
      await page.locator('#canvas-cart-dialog[open]').waitFor();
      await page.waitForTimeout(300);
      assert.equal(await page.locator('#canvas-cart-dialog').evaluate(el => el.matches(':modal')), true);
      assert.ok(await page.evaluate(() => window.focusAttempts.some(a => a.id === 'preview-cart' && a.inert && !a.focused)), 'cart focus was attempted while its editor was inert');
      assert.equal(await cart(page).evaluate(el => el.contains(document.activeElement) || el === document.activeElement), true, 'history restores focus inside the cart');
      assert.equal(await page.getByRole('button', {name:'Continue editing'}).evaluate(el => el === document.activeElement && el.matches(':focus-visible')), true, 'the restored control has a visible keyboard focus indicator');
      if (process.env.SHOP_EVIDENCE) await page.screenshot({path:`${process.env.SHOP_EVIDENCE}/cart-${width}.png`});
      const focus = await page.evaluate(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); return { width:r.width, height:r.height, top:r.top, left:r.left }; });
      assert.ok(focus.width > 0 && focus.height > 0 && focus.top < height && focus.left < width);
      await page.keyboard.press('Tab');
      assert.equal(await cart(page).evaluate(el => el.contains(document.activeElement)), true, 'Tab stays within the modal');
      const remove = cart(page).getByRole('button', {name:/Remove /});
      await remove.focus();
      await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate', {state:history.state})));
      assert.equal(await remove.evaluate(el => el === document.activeElement), true, 'restoration preserves existing focused controls');
      assert.equal(await cart(page).locator('.cart-receipt').count(), 1);
      await page.keyboard.press('Escape');
      assert.equal(await link.evaluate(el => el === document.activeElement), true);
    }, { width, height });
  });
}

 test('quantity focus rings remain inside their clipped group', async () => {
  await visit(async page => {
    await openDesign(page, 'bp');
    await add(page).click();
    await page.getByRole('link', {name:/^Preview cart/}).focus();
    await page.keyboard.press('Enter');
    const close = page.getByRole('button', {name:'Continue editing'});
    await close.focus();
    const closeStyle = await close.evaluate(el => { const s=getComputedStyle(el); return [s.outlineColor,s.outlineWidth,s.outlineOffset]; });
    await page.keyboard.press('Tab');
    const plus = cart(page).getByRole('button', {name:/Increase quantity/});
    const minus = cart(page).getByRole('button', {name:/Decrease quantity/});
    assert.equal(await plus.evaluate(el => el === document.activeElement),true);
    await page.keyboard.press('Space');
    assert.equal(await count(page).innerText(),'2');
    const plusStyle = await plus.evaluate(el => {const s=getComputedStyle(el); return [s.outlineColor,s.outlineWidth,s.outlineOffset];});
    if (process.env.SHOP_EVIDENCE) await page.screenshot({path:`${process.env.SHOP_EVIDENCE}/${process.env.SHOP_PHASE}-plus.png`});
    await page.keyboard.press('Shift+Tab');
    assert.equal(await minus.evaluate(el => el === document.activeElement),true);
    const minusStyle = await minus.evaluate(el => {const s=getComputedStyle(el); return [s.outlineColor,s.outlineWidth,s.outlineOffset];});
    if (process.env.SHOP_EVIDENCE) await page.screenshot({path:`${process.env.SHOP_EVIDENCE}/${process.env.SHOP_PHASE}-minus.png`});
    await page.keyboard.press('Space');
    assert.equal(await count(page).innerText(),'1');
    assert.deepEqual(closeStyle,['rgb(8, 120, 233)','3px','2px']);
    assert.deepEqual(plusStyle,['rgb(8, 120, 233)','3px','-3px']);
    assert.deepEqual(minusStyle,plusStyle);
  }, {width:667,height:375});
});
