import assert from 'node:assert/strict';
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
  t.after(() => page.close());
  await page.goto(target);
  return page;
}
const guide = (page, label) => page.locator('[data-placement="' + label + '"]');
const geometry = (mark) => mark.evaluate(element => ['--x', '--y', '--size'].map(key => element.style.getPropertyValue(key)));
async function add(figure,key) {
  await figure.getByLabel('Artwork to add').selectOption(key);
  await figure.getByRole('button',{name:'Add artwork',exact:true}).click();
}

test('a supported full front holds independently editable artwork and saves separate arrangements', async (t) => {
  const page = await open(t);
  const frontMode = page.getByLabel('Front print area');
  await page.locator('#model').selectOption('71');
  await page.locator('#size').selectOption('L');
  await frontMode.selectOption('large_front', {timeout:3000});
  const front=guide(page,'Front');
  assert.match(await front.locator('figcaption').innerText(),/Full front/);
  await front.getByText('Edit layers',{exact:true}).click();
  for (const key of ['bp','fwbp','walleye-catch']) await add(front,key);
  const marks=front.locator('.guide-area .print');
  assert.equal(await marks.count(),3);
  const original=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  await front.getByRole('button',{name:'Select FWBP, layer 2'}).click();
  const frame=front.locator('.layer-selection');
  assert.equal(await frame.isVisible(),true);
  assert.equal(await frame.evaluate(el=>getComputedStyle(el).maskImage),'none');
  assert.deepEqual(await geometry(frame),await geometry(marks.nth(1)));
  await front.getByRole('button',{name:'Move Front artwork right'}).press('Enter');
  await front.getByRole('button',{name:'Shrink Front artwork'}).press('Enter');
  const moved=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  assert.deepEqual(moved[0],original[0]);
  assert.notDeepEqual(moved[1],original[1]);
  assert.deepEqual(moved[2],original[2]);
  await front.getByRole('button',{name:'Row',exact:true}).click();
  const row=await Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  assert.ok(parseFloat(row[0][0])<parseFloat(row[1][0])&&parseFloat(row[1][0])<parseFloat(row[2][0]));
  assert.ok(row.every(item=>item[1]==='50%'));
  await page.locator('#add').click();
  const first=page.locator('#cart .cart-receipt').first();
  assert.match(await first.innerText(),/Full front/);
  assert.match(await first.innerText(),/BP/);
  assert.match(await first.innerText(),/FWBP/);
  assert.match(await first.innerText(),/Walleye/);
  const receipt=await first.innerText();
  await front.getByRole('button',{name:'Undo',exact:true}).click();
  assert.deepEqual(await Promise.all([0,1,2].map(i=>geometry(marks.nth(i)))),moved);
  await front.getByRole('button',{name:'Column',exact:true}).click();
  await page.locator('#add').click();
  assert.equal(await first.innerText(),receipt);
  assert.equal(await page.locator('#cart .cart-receipt').count(),2);
  await page.locator('#front summary').click();
  await page.locator('#front').getByRole('button',{name:'FWBP',exact:true}).click();
  assert.equal(await marks.count(),3);
  assert.match(await marks.first().getAttribute('aria-label'),/FWBP/);
  await front.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await marks.first().getAttribute('aria-label'),'Black BP');
  await front.getByRole('button',{name:'Select BP, layer 1'}).click();
  await front.getByRole('button',{name:'Remove selected layer'}).click({timeout:3000});
  assert.equal(await marks.count(),2);
  await front.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await marks.count(),3);
  assert.equal(await marks.first().getAttribute('aria-label'),'Black BP');
  await page.reload();
  assert.equal(await page.locator('#cart-count').innerText(),'0');
});

test('mug and approved default hat use the same controls with separate eligible artwork', async (t) => {
  const page=await open(t);
  const product=page.locator('#product-picker');
  await product.selectOption('mug');
  const mug=guide(page,'Mug print');
  await mug.getByText('Edit layers',{exact:true}).click({timeout:3000});
  await add(mug,'walleye-catch');
  assert.equal(await mug.locator('.guide-area .print').count(),2);
  await product.selectOption('hat');
  const hat=guide(page,'Hat front');
  await hat.getByText('Edit layers',{exact:true}).click({timeout:3000});
  assert.equal(await hat.getByLabel('Artwork to add').locator('option[value="walleye-catch"]').count(),0);
  await add(hat,'fwbp');
  assert.equal(await hat.locator('.guide-area .print').count(),2);
  await product.selectOption('mug');
  assert.equal(await mug.locator('.guide-area .print').count(),2);
});

test('unsupported tee sizes expose no full-front option',async(t)=>{
  const page=await open(t);
  await page.locator('#model').selectOption('71');
  await page.locator('#size').selectOption('M');
  assert.equal(await page.getByLabel('Front print area').isVisible(),false);
  await page.locator('#size').selectOption('L');
  assert.equal(await page.getByLabel('Front print area').isVisible(),true);
});

test('touch drag selects the touched layer and preserves the design when a row cannot fit',async(t)=>{
  const page=await open(t);
  const back=guide(page,'Back');
  await back.getByText('Edit layers',{exact:true}).click();
  await add(back,'fwbp');
  await add(back,'walleye-catch');
  const marks=back.locator('.guide-area .print');
  const snapshot=async()=>Promise.all([0,1,2].map(i=>geometry(marks.nth(i))));
  const arrangement=await snapshot();
  await back.getByRole('button',{name:'Row',exact:true}).click();
  assert.match(await back.getByRole('status').innerText(),/too large to fit/);
  assert.deepEqual(await snapshot(),arrangement);

  await marks.nth(1).scrollIntoViewIfNeeded();
  const bounds=await marks.nth(1).boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const start={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x-12,y:start.y+9}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await back.getByRole('button',{name:'Select FWBP, layer 2'}).getAttribute('aria-pressed'),'true');
  const moved=await snapshot();
  assert.notDeepEqual(moved[1],arrangement[1]);
  assert.deepEqual(moved[0],arrangement[0]);
  assert.deepEqual(moved[2],arrangement[2]);
  await back.getByRole('button',{name:'Undo',exact:true}).click();
  assert.deepEqual(await snapshot(),arrangement);
});

