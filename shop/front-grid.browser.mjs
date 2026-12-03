import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const target = process.env.TACKLE_SHOP_URL
  ? new URL('/customizer?design=bp', process.env.TACKLE_SHOP_URL).href
  : pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html', import.meta.url))).href + '?design=bp';
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
test.after(() => browser.close());

async function open(t, width) {
  const page = await browser.newPage({viewport:{width,height:844},hasTouch:width < 701});
  page.setDefaultTimeout(2200);
  t.after(() => page.close());
  await page.goto(target);
  return page;
}

test('remove is reachable from Size and Undo restores the exact layer', async t => {
  const page = await open(t,390);
  const before = await page.evaluate(() => positions(state));
  const remove = page.getByRole('button',{name:'Remove selected layer'});
  await remove.waitFor();
  assert.equal(await remove.locator('svg').count(),1);
  await remove.press('Enter');
  assert.equal(await page.locator('#canvas-layer-items button').count(),0);
  assert.equal(await page.locator('#canvas-add-art').evaluate(el=>el===document.activeElement),true);
  await page.locator('#canvas-undo').press('Enter');
  assert.deepEqual(await page.evaluate(() => positions(state)),before);
});

test('grid and cells share one print, with insertion and alignment scoped to the selected cell', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:/^Front,/}).click();
  const grid = page.getByLabel('Front grid');
  const cell = page.getByLabel('Grid cell');
  const snapshot = () => page.evaluate(() => renderedLayers(positions(state)[0]));
  await grid.selectOption('3x3');
  for (const [value,key] of [['0:2','bp'],['0:1','fwbp'],['0:0','walleye-catch']]) {
    await cell.selectOption(value);
    await page.locator('#canvas-add-art').click();
    const library = page.getByRole('dialog',{name:'Add artwork'});
    await library.getByLabel('Artwork to add').selectOption(key);
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  }
  const chest = await snapshot();
  assert.deepEqual(chest.map(layer=>Math.round(layer.geometry.x)),[83,50,17]);
  await grid.selectOption('2x2');
  await grid.selectOption('4x4');
  assert.equal(await cell.locator('option').count(),16);
  await grid.selectOption('1x3');
  assert.equal(await cell.locator('option').count(),3);
  await grid.selectOption('1x1');
  assert.equal(await cell.isVisible(),false);
  assert.deepEqual(await snapshot(),chest);
  await grid.selectOption('3x3');
  await cell.selectOption('1:1');
  await page.getByRole('button',{name:'Align',exact:true}).click();
  await page.getByRole('button',{name:'Center',exact:true}).click();
  await page.getByRole('button',{name:'Middle',exact:true}).click();
  const aligned = await snapshot();
  assert.deepEqual(aligned.slice(0,2),chest.slice(0,2));
  assert.deepEqual([aligned[2].geometry.x,aligned[2].geometry.y],[50,50]);
  await page.locator('#add').click();
  await grid.selectOption('1x1');
  assert.deepEqual(await snapshot(),aligned);
  assert.deepEqual(await page.evaluate(() => renderedLayers(state.cart[0].prints[0])),aligned);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
});

test('touch picks a grid cell and preserves layered artwork across sides and an incompatible swap', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:/^Front,/}).tap();
  await page.getByLabel('Front grid').selectOption('4x4');
  const grid = page.locator('[data-placement=Front] .guide-area');
  const cell = page.getByLabel('Grid cell');
  const snapshot = () => page.evaluate(() => positions(state));
  for (const [row,column,key] of [[0,0,'bp'],[1,1,'fwbp'],[2,2,'bp'],[3,3,'fwbp']]) {
    const screen = await grid.boundingBox();
    await grid.tap({position:{x:screen.width*(column+.5)/4,y:screen.height*(row+.5)/4}});
    assert.equal(await cell.inputValue(),row + ':' + column);
    await page.locator('#canvas-add-art').tap();
    const library = page.getByRole('dialog',{name:'Add artwork'});
    assert.equal(await library.locator('input[type=file], input[type=url]').count(),0);
    await library.getByLabel('Artwork to add').selectOption(key);
    await library.getByRole('button',{name:'Add artwork',exact:true}).tap();
  }
  const front = await snapshot();
  assert.equal(front[0].layers.length,4);
  await page.getByRole('button',{name:/^Back,/}).tap();
  assert.equal(await cell.isVisible(),false);
  await page.getByRole('button',{name:/^Front,/}).tap();
  assert.equal(await cell.inputValue(),'3:3');
  await page.locator('#canvas-product').tap();
  await page.getByText('Artwork and ink',{exact:true}).tap();
  await page.getByRole('button',{name:'Swap front and back'}).tap();
  assert.match(await page.locator('#picker-status').innerText(),/artwork stayed in place/);
  assert.deepEqual(await snapshot(),front);
});

test('custom artwork and order requests stay outside the preview', async t => {
  const page = await open(t,900);
  const thirdParty = new URL(target);
  thirdParty.searchParams.set('design','https://example.invalid/unapproved.svg');
  await page.goto(thirdParty.href);
  assert.equal(await page.locator('.guide-area .print').count(),0);
  assert.equal(await page.locator('#add').isDisabled(),true);
  assert.equal(await page.locator('input[type=file], input[type=url], form').count(),0);
  if (!process.env.TACKLE_SHOP_URL) return;
  const attempted = await page.evaluate(async() => {
    try { await fetch('/api/customizations'); return 'sent'; }
    catch (error) { return error.name; }
  });
  assert.equal(attempted,'TypeError','browser CSP blocks customization calls');
  for (const path of ['/api/customizations','/checkout']) {
    assert.equal((await page.request.post(new URL(path,target).href)).status(),404);
  }
  assert.equal((await page.request.post(target)).status(),405);
});

test('row and column arrange the pieces in the active cell only', async t => {
  const page = await open(t,1000);
  await page.getByRole('button',{name:/^Front,/}).click();
  await page.getByLabel('Front grid').selectOption('4x4');
  for (const [cell,key] of [['1:1','bp'],['1:1','fwbp'],['0:0','walleye-catch']]) {
    await page.getByLabel('Grid cell').selectOption(cell);
    await page.locator('#canvas-add-art').click();
    const library = page.getByRole('dialog',{name:'Add artwork'});
    await library.getByLabel('Artwork to add').selectOption(key);
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
    await page.getByRole('button',{name:'Shrink Front artwork'}).click();
  }
  const artwork = () => page.evaluate(() => renderedLayers(positions(state)[0]));
  const before = await artwork();
  await page.getByLabel('Grid cell').selectOption('1:1');
  await page.getByRole('button',{name:'Align',exact:true}).click();
  for (const [layout,axis] of [['Row','y'],['Column','x']]) {
    await page.getByRole('button',{name:layout,exact:true}).click();
    const updated = await artwork();
    assert.deepEqual(updated[2],before[2]);
    assert.equal(updated[0].geometry[axis],37.5);
    assert.equal(updated[1].geometry[axis],37.5);
  }
});
