import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = process.argv[2] ?? fileURLToPath(new URL('./storefront/', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--allow-file-access-from-files'] });
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  await page.route('**/*', route => route.request().url().startsWith('file:') && route.request().method() === 'GET' ? route.continue() : route.abort());
  await page.goto(pathToFileURL(`${root}/index.html`).href);
  const bg = await page.locator('.collection').evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(bg, 'rgb(242, 234, 215)', 'the artwork shelf has the approved light surface');
  assert.equal(await page.locator('.merch-grid .design-card').count(),18);
  assert.equal(await page.locator('.merch-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length),6,'six artwork cards fit across desktop');
  assert.ok(await page.locator('.shop-hero').getByText('Ordering is closed.',{exact:true}).isVisible());
  for (const [width, height] of [[390,844], [1440,900]]) {
    await page.setViewportSize({ width, height });
    await page.goto(pathToFileURL(`${root}/index.html`).href + '#merch');
    const notice = page.locator('#merch').getByText('Ordering is closed.', {exact:true});
    assert.ok(await notice.isVisible());
    if (process.env.SHOP_EVIDENCE) await page.screenshot({path:`${process.env.SHOP_EVIDENCE}/shelf-${width}.png`});
    assert.ok(await notice.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'shelf notice appears in the initial viewport');
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.getByRole('link', { name: 'Tackle', exact: true }).count(), 0);
  assert.equal(await page.locator('#tackle').count(), 0);
  assert.equal(await page.getByRole('button', { name: /preview cart/i }).count(), 0,
    'the gear-only cart is retired from the merch catalog');
  await page.goto(pathToFileURL(`${root}/index.html`).href + '#tackle');
  await page.waitForURL(url => url.hash === '#merch', { timeout: 2500 });
  const cards = await page.locator('.design-card').evaluateAll(els => els.map(el => ({name: el.innerText.trim(), href: el.href})));
  for (const card of cards) {
    await page.goto(pathToFileURL(`${root}/index.html`).href);
    await page.getByRole('link', {name: card.name, exact: true}).click();
    await page.locator('#canvas-sides [data-side=Back][aria-pressed=true]').waitFor();
    assert.equal((await page.locator('#back-choice').innerText()).trim(), card.name, `${card.name} opens selected on the back`);
  }
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({width, height: width === 1440 ? 900 : 844});
    await page.goto(pathToFileURL(`${root}/index.html`).href);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px has no horizontal overflow`);
    assert.equal(await page.locator('.design-art img').evaluateAll(imgs => imgs.every(img => { const a=img.parentElement.getBoundingClientRect(), b=img.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 && b.left >= a.left - 1 && b.right <= a.right + 1; })), true, `${width}px artwork remains inside its frame`);
    const link = page.locator('.design-card').first();
    await link.focus();
    assert.notEqual(await link.evaluate(el => getComputedStyle(el).outlineStyle), 'none', 'keyboard focus is visible');
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto(pathToFileURL(`${root}/index.html`).href);
  await page.evaluate(() => { document.body.style.zoom = '200%'; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '200% zoom has no horizontal overflow');
  await page.route('**/bryan-camera.webp', route => route.abort());
  await page.goto(pathToFileURL(`${root}/index.html`).href);
  const failed = page.getByRole('link', {name:'Underwater Camera'});
  assert.ok(await failed.isVisible(), 'the unavailable image retains its named action');
  assert.ok((await failed.getAttribute('href')).includes('underwater-camera'));
  assert.ok(await failed.getByText('Artwork preview unavailable').isVisible(), 'missing artwork has a visible fallback');
  console.log('Storefront checks passed: 18 design destinations, 1440/768/390/320 layouts, focus and missing image');
} finally { await browser.close(); }
