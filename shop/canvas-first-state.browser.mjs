import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.TACKLE_SHOP_URL;
const target = base ? new URL('/customizer?design=bp', base).href : pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html', import.meta.url))).href + '?design=bp';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
test.after(() => browser.close());

async function pickGrid(page,layout) {
  const picker = page.getByRole('group',{name:'Grid layout'});
  if (!await picker.isVisible()) await page.getByRole('button',{name:'Grid',exact:true}).click();
  await picker.getByRole('button',{name:layout.replace('x',' × '),exact:true}).click();
}

test('saved Back, blank Front, narrower size and independent receipts retain editing context', async t => {
  const page = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
  page.setDefaultTimeout(4000);
  t.after(()=>page.close());
  await page.goto(target);
  const side = label => page.locator('#canvas-sides').getByRole('button',{name:new RegExp('^'+label)});
  const snapshot = () => page.evaluate(()=>JSON.parse(JSON.stringify(positions(state))));
  assert.equal(await side('Back').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-placement=Back]').isVisible(),true);
  assert.equal(await page.locator('[data-placement=Front]').isVisible(),false);
  const start = await snapshot();
  await selectAdjustment(page,'Move');
  await page.getByRole('button',{name:'Move Back artwork right'}).click();
  const edited = await snapshot();
  assert.deepEqual(edited[0],start[0]);
  assert.ok(edited[1].geometry.x > start[1].geometry.x);
  await page.locator('#canvas-product').click();
  await page.locator('#model').selectOption('71');
  await page.locator('#size').selectOption('L');
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  await side('Front').click();
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await pickGrid(page,'1x1');
  await page.locator('#canvas-add-art').click();
  const library = page.locator('#canvas-art-dialog');
  await library.locator('[data-artwork=' + 'fwbp' + ']').click();
  await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  await selectAdjustment(page,'Size');
  await page.getByRole('button',{name:'Shrink Front artwork'}).click();
  const first = await page.evaluate(()=>formattedPrints());
  await page.locator('#add').click();
  const guide = page.locator('[data-placement=Front] .guide-area');
  const largeWidth = (await guide.boundingBox()).width;
  await page.locator('#canvas-product').click();
  await page.locator('#size').selectOption('M');
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  await page.locator('#add').click();
  const saved = await page.evaluate(()=>JSON.parse(JSON.stringify(state.cart)));
  assert.deepEqual(saved[0].prints,first);
  assert.equal(saved[1].prints[0].art,'fwbp');
  assert.equal(saved[1].prints[0].placement,undefined);
  assert.deepEqual(saved[1].prints[0].geometry,first[0].geometry);
  assert.ok((await guide.boundingBox()).width < largeWidth,'smaller print area scales the whole composition');
  await page.locator('#canvas-product').click();
  await page.locator('#size').selectOption('L');
  await page.locator('#product-picker').selectOption('mug');
  await page.locator('#product-picker').selectOption('tee');
  assert.equal(await page.locator('#model').inputValue(),'71');
  assert.equal(await page.locator('#size').inputValue(),'L');
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  assert.deepEqual(await page.evaluate(()=>formattedPrints()),first, 'returning to a supported size restores geometry');
  await side('Front').click();
  await selectAdjustment(page,'Size');
  const opener = page.getByRole('link',{name:'Preview cart 2'});
  await opener.click();
  const dialog=page.getByRole('dialog',{name:'Preview cart'});
  assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true);
  const receipts=await dialog.locator('.cart-receipt').allInnerTexts();
  assert.equal(receipts.length,2);
  assert.match(receipts[0],/Front[\s\S]*FWBP[\s\S]*Back[\s\S]*BP/);
  assert.match(receipts[1],/Front[\s\S]*FWBP[\s\S]*Back[\s\S]*BP/);
  await dialog.getByRole('button',{name:'Continue editing'}).click();
  assert.equal(await opener.evaluate(el=>el===document.activeElement),true);
  assert.equal(await side('Front').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-canvas-tool=size]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(state.cart))),saved);
});

test('boundary nudge leaves the last real edit available to Undo', async t => {
  const page=await browser.newPage({viewport:{width:800,height:900}});
  t.after(()=>page.close());
  await page.goto(target);
  await selectAdjustment(page,'Move');
  const right=page.getByRole('button',{name:'Move Back artwork right'});
  const x=()=>page.evaluate(()=>positions(state).find(print=>print.label==='Back').geometry.x);
  for (let i = 0; i < 20; i++) await right.click();
  const onBoundary=await x();
  assert.ok(onBoundary > 100);
  await right.click();
  assert.equal(await x(),onBoundary);
  await page.getByRole('button',{name:'Undo · Back',exact:true}).click();
  assert.ok(await x()<onBoundary,'undo reverses the preceding real movement');
});

test('all catalog products expose independent placement layers and embroidery stays logo-only', async t => {
  const page=await browser.newPage({viewport:{width:800,height:900}});
  t.after(()=>page.close());
  await page.goto(target);
  const picker=page.locator('#product-picker');
  for (const key of ['tee','sweatshirt','mug','hat','beanie','tumbler','bottle','longsleeve','hoodie','sticker']) {
    await page.locator('#canvas-product').click();
    await picker.selectOption(key);
    await page.locator('#canvas-product-dialog [data-close-dialog]').click();
    await page.locator('#canvas-add-art').click();
    const library=page.getByRole('region',{name:'Artwork',exact:true});
    const artwork=library.getByRole('group',{name:'Available artwork'});
    assert.equal(await artwork.locator('[data-artwork=bp]').count(),1);
    assert.equal(await artwork.locator('[data-artwork=walleye-catch]').count(),Number(!['hat','beanie'].includes(key)));
    await artwork.locator('[data-artwork=fwbp]').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
    const layers = page.getByRole('button',{name:'Layers',exact:true});
    if (await layers.getAttribute('aria-expanded') === 'false') await layers.click();
    const list=page.locator('#canvas-layer-list');
    assert.equal(await list.getByRole('button',{name:/Select FWBP, layer/}).isVisible(),true,key + ' added an editable layer');
    const guide=page.locator('#figures figure:visible .guide-area');
    assert.equal(await guide.locator('.print').count(),await list.locator('button').count(),key + ' shows every layer on the active print guide');
  }
});
