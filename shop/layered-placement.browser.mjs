import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = process.argv[2] ?? fileURLToPath(new URL('./storefront/', import.meta.url));
const base = process.env.TACKLE_SHOP_URL || pathToFileURL(root + '/customizer.html').href;
const target = base.startsWith('http') ? base.replace(/\/$/, '') + '/customizer?design=bp' : base + '?design=bp';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
test.after(() => browser.close());

async function open(t) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(4000);
  t.after(() => page.close());
  await page.goto(target);
  return page;
}
const guide = (page, label) => page.locator('[data-placement="' + label + '"]');
const geometry = (mark) => mark.evaluate(element => ['--x', '--y', '--size'].map(key => element.style.getPropertyValue(key)));
async function product(page, fn) {
  await page.locator('#canvas-product').click();
  await fn();
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
}
async function productChange(page, value) { await product(page, ()=>page.locator('#product-picker').selectOption(value)); }
async function side(page, label) { await page.locator('#canvas-sides').getByRole('button',{name:new RegExp('^'+label)}).click(); }
async function tool(page, name) { await selectAdjustment(page,name[0].toUpperCase() + name.slice(1)); }
async function add(page,key) {
  await page.locator('#canvas-add-art').click();
  const dialog=page.locator('#canvas-art-dialog');
  await dialog.locator('[data-artwork=' + key + ']').click();
  await dialog.getByRole('button',{name:'Add artwork',exact:true}).click();
}

async function pickGrid(page,layout) {
  const picker = page.getByRole('group',{name:'Grid layout'});
  if (!await picker.isVisible()) await page.getByRole('button',{name:'Grid',exact:true}).click();
  await picker.getByRole('button',{name:layout.replace('x',' × '),exact:true}).click();
}

test('a supported full front holds independently editable artwork and saves separate arrangements', async (t) => {
  const page = await open(t);
  await product(page, async()=>{ await page.locator('#model').selectOption('71'); await page.locator('#size').selectOption('L'); });
  await side(page,'Front');
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await pickGrid(page,'1x1');
  const front=guide(page,'Front');
  assert.match(await front.locator('figcaption').innerText(),/Full front/);
  for (const key of ['bp','fwbp','walleye-catch']) await add(page,key);
  const marks=front.locator('.guide-area .print');
  assert.equal(await marks.count(),3);
  const original=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  await page.getByRole('button',{name:'Layers',exact:true}).click();
  await page.locator('#canvas-layer-list').getByRole('button',{name:'Select FWBP, layer 2'}).click();
  const frame=front.locator('.layer-selection');
  assert.equal(await frame.isVisible(),true);
  assert.equal(await frame.evaluate(el=>getComputedStyle(el).maskImage),'none');
  assert.deepEqual(await geometry(frame),await geometry(marks.nth(1)));
  await tool(page,'move');
  await page.getByRole('button',{name:'Move Front artwork right'}).press('Enter');
  await tool(page,'size');
  await page.getByRole('button',{name:'Shrink Front artwork'}).press('Enter');
  const moved=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  assert.deepEqual(moved[0],original[0]);
  assert.notDeepEqual(moved[1],original[1]);
  assert.deepEqual(moved[2],original[2]);
  await tool(page,'align');
  await page.getByRole('button',{name:'Row',exact:true}).click();
  const row=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  assert.ok(parseFloat(row[0][0])<parseFloat(row[1][0])&&parseFloat(row[1][0])<parseFloat(row[2][0]));
  assert.ok(row.every(item=>item[1]==='50%'));
  await page.locator('#add').click();
  const first=page.locator('#cart .cart-receipt').first();
  assert.match(await first.innerText(),/Front/);
  assert.match(await first.innerText(),/BP/);
  assert.match(await first.innerText(),/FWBP/);
  assert.match(await first.innerText(),/Walleye/);
  // Only the asynchronous catalog-photo caption may change after saving.
  const receiptText = () => first.evaluate(el => {
    const copy = el.cloneNode(true);
    const captions = copy.querySelectorAll('.cart-item-photo > figcaption');
    if (captions.length !== 1) throw new Error('Expected exactly one catalog photo caption');
    captions[0].remove();
    return copy.textContent;
  });
  const receipt=await receiptText();
  const savedItem=await page.evaluate(() => structuredClone(state.cart[0]));
  await page.locator('#canvas-undo').click();
  assert.deepEqual(await Promise.all([0,1,2].map(i=>geometry(marks.nth(i)))),moved);
  await page.getByRole('button',{name:'Column',exact:true}).click();
  await page.locator('#add').click();
  assert.equal(await receiptText(),receipt);
  assert.deepEqual(await page.evaluate(() => state.cart[0]),savedItem, 'the first saved product, variant, layer order and geometry remain unchanged');
  assert.equal(await page.locator('#cart .cart-receipt').count(),2);
  await page.locator('#canvas-product').click();
  await page.getByText('Artwork and ink',{exact:true}).click();
  await page.locator('#front summary').click();
  await page.locator('#front').getByRole('button',{name:'FWBP',exact:true}).click();
  await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  assert.equal(await marks.count(),3);
  assert.match(await marks.first().getAttribute('aria-label'),/FWBP/);
  await page.locator('#canvas-undo').click();
  assert.equal(await marks.first().getAttribute('aria-label'),'Black BP');
  await page.getByRole('button',{name:'Layers',exact:true}).click();
  await page.locator('#canvas-layer-list').getByRole('button',{name:'Select BP, layer 3'}).click();
  await tool(page,'move');
  await page.getByRole('button',{name:'Remove selected layer'}).click({timeout:3000});
  assert.equal(await marks.count(),2);
  await page.locator('#canvas-undo').click();
  assert.equal(await marks.count(),3);
  assert.equal(await marks.first().getAttribute('aria-label'),'Black BP');
  await page.reload();
  assert.equal(await page.locator('#cart-count').innerText(),'0');
});

test('mug and approved default hat use the same controls with separate eligible artwork', async (t) => {
  const page=await open(t);
  const product=page.locator('#product-picker');
  await productChange(page,'mug');
  const mug=guide(page,'Mug print');
  await add(page,'walleye-catch');
  assert.equal(await mug.locator('.guide-area .print').count(),2);
  await productChange(page,'hat');
  const hat=guide(page,'Hat front');
  await page.locator('#canvas-add-art').click();
  assert.equal(await page.locator('#canvas-art-dialog').locator('[data-artwork=walleye-catch]').count(),0);
  await page.locator('#canvas-art-dialog [data-close-panel]').click();
  await add(page,'fwbp');
  assert.equal(await hat.locator('.guide-area .print').count(),2);
  await productChange(page,'mug');
  assert.equal(await mug.locator('.guide-area .print').count(),2);
});

test('the full printable front remains available on Bella sizes M and L',async(t)=>{
  const page=await open(t);
  await product(page,async()=>{ await page.locator('#model').selectOption('71'); await page.locator('#size').selectOption('M'); });
  await side(page,'Front');
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await pickGrid(page,'1x1');
  assert.match(await guide(page,'Front').locator('figcaption').innerText(), /Full front · 11.5 × 13.8 in/);
  await product(page,()=>page.locator('#size').selectOption('L'));
  assert.match(await guide(page,'Front').locator('figcaption').innerText(), /Full front · 15 × 18 in/);
});

test('touch drag selects the touched layer and preserves the design when a row cannot fit',async(t)=>{
  const page=await open(t);
  const back=guide(page,'Back');
  await add(page,'fwbp');
  await add(page,'walleye-catch');
  const marks=back.locator('.guide-area .print');
  const snapshot=async()=>Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  const arrangement=await snapshot();
  await tool(page,'align');
  await page.getByRole('button',{name:'Row',exact:true}).click();
  assert.match(await page.locator('#canvas-layer-feedback').innerText(),/too large to fit/);
  assert.deepEqual(await snapshot(),arrangement);

  await marks.nth(1).scrollIntoViewIfNeeded();
  const bounds=await marks.nth(1).boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const start={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x-12,y:start.y+9}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.getByRole('button',{name:'Layers',exact:true}).tap();
  assert.equal(await page.locator('#canvas-layer-list').getByRole('button',{name:'Select FWBP, layer 2'}).getAttribute('aria-pressed'),'true');
  const moved=await snapshot();
  assert.notDeepEqual(moved[1],arrangement[1]);
  assert.deepEqual(moved[0],arrangement[0]);
  assert.deepEqual(moved[2],arrangement[2]);
  await page.locator('#canvas-undo').click();
  assert.deepEqual(await snapshot(),arrangement);
});

