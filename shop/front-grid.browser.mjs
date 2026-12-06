import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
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

async function pickGrid(page,layout) {
  const picker = page.getByRole('group',{name:'Grid layout'});
  if (!await picker.isVisible()) await page.getByRole('button',{name:'Grid',exact:true}).click();
  await picker.getByRole('button',{name:layout.replace('x',' × '),exact:true}).click();
}

test('changing the grid resets the active side as one undoable action', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:/^Front,/}).click();
  await page.locator('#canvas-add-art').click();
  const library = page.getByRole('region',{name:'Artwork',exact:true});
  await library.locator('[data-artwork=bp]').click();
  await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  const before = await page.evaluate(() => positions(state));
  assert.ok(before[0].art);
  await pickGrid(page,'3x3');
  assert.deepEqual(await page.evaluate(() => positions(state)),before,'same preset preserves the design');
  await pickGrid(page,'2x2');
  assert.equal(await page.evaluate(() => positions(state)[0].art),'');
  assert.deepEqual(await page.evaluate(() => positions(state)[1]),before[1],'other side is unchanged');
  await page.locator('#canvas-undo').click();
  assert.deepEqual(await page.evaluate(() => positions(state)),before);
  await page.locator('#canvas-redo').click();
  assert.equal(await page.evaluate(() => positions(state)[0].art),'');
});

test('chosen parent cell stays fixed when artwork moves', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:/^Front,/}).click();
  await page.locator('#canvas-add-art').click();
  const library = page.getByRole('region',{name:'Artwork',exact:true});
  await library.locator('[data-artwork=bp]').click();
  await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  await selectAdjustment(page,'Size');
  await page.getByLabel('Parent cell').selectOption('r1c1');
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.getByLabel('Cell shape').selectOption('circle');
  const geometry = () => page.evaluate(() => renderedLayers(positions(state)[0])[0].geometry);
  assert.equal((await geometry()).parentCell,'r1c1');
  assert.equal(await page.evaluate(() => canvasEditor.getClip(layoutKey(state),'Front',renderedLayers(positions(state)[0])[0].geometry).shape),'circle');
  await selectAdjustment(page,'Move');
  await page.getByRole('button',{name:'Move Front artwork right'}).click();
  assert.equal((await geometry()).parentCell,'r1c1');
});

test('reset undo restores a composed front and leaves a styled back intact', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByLabel('Cell background').fill('#2468ac');
  await page.getByRole('button',{name:/^Front,/}).click();
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.getByLabel('Cell background').fill('#a32f48');
  await page.getByLabel('Cell shape').selectOption('diamond');
  await page.locator('#canvas-add-art').click();
  const library = page.getByRole('region',{name:'Artwork',exact:true});
  await library.locator('[data-artwork=bp]').click();
  await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  const snapshot = () => page.evaluate(() => ({prints:positions(state),front:canvasEditor.getFormatting(layoutKey(state),'Front'),back:canvasEditor.getFormatting(layoutKey(state),'Back')}));
  const before = await snapshot();
  await pickGrid(page,'2x2');
  const cleared = await snapshot();
  assert.equal(cleared.prints[0].art,'');
  assert.equal(cleared.front,null);
  assert.deepEqual(cleared.back,before.back);
  await page.locator('#canvas-undo').click();
  assert.deepEqual(await snapshot(),before);
  await page.locator('#canvas-redo').click();
  assert.deepEqual(await snapshot(),cleared);
});

test('remove is reachable from Size and Undo restores the exact layer', async t => {
  const page = await open(t,390);
  const before = await page.evaluate(() => positions(state));
  await selectAdjustment(page,'Size');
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
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button',{name:/^Front,/}).click();
  const cell = page.getByLabel('Grid cell');
  const snapshot = () => page.evaluate(() => renderedLayers(positions(state)[0]));
  for (const [layout,count] of [['2x2',4],['4x4',16],['1x3',3],['1x1',0],['3x3',9]]) {
    await pickGrid(page,layout);
    if (count) assert.equal(await cell.locator('option').count(),count);
    else assert.equal(await cell.isVisible(),false);
  }
  for (const [value,key] of [['0:2','bp'],['0:1','fwbp'],['0:0','walleye-catch']]) {
    await cell.selectOption(value);
    await page.locator('#canvas-add-art').click();
    const library = page.getByRole('region',{name:'Artwork',exact:true});
    await library.locator('[data-artwork=' + key + ']').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  }
  const chest = await snapshot();
  assert.deepEqual(chest.map(layer=>Math.round(layer.geometry.x)),[83,50,17]);
  await cell.selectOption('1:1');
  await selectAdjustment(page,'Align');
  await page.getByRole('button',{name:'Center',exact:true}).click();
  await page.getByRole('button',{name:'Middle',exact:true}).click();
  const aligned = await snapshot();
  assert.deepEqual(aligned.slice(0,2),chest.slice(0,2));
  assert.deepEqual([aligned[2].geometry.x,aligned[2].geometry.y],[50,50]);
  await page.locator('#add').click();
  await pickGrid(page,'1x1');
  assert.deepEqual(await snapshot(),[]);
  assert.deepEqual(await page.evaluate(() => renderedLayers(state.cart[0].prints[0])),
    aligned.map(layer=>({...layer,artworkVersion:1})));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
});

test('Front 1 × 3 reaches the bottom of the print guide and selects each column there', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:/^Front,/}).tap();
  await pickGrid(page,'1x3');
  const guide = page.locator('figure[data-placement="Front"] .guide-area');
  const tiles = guide.locator('.grid-cell-guide');
  assert.deepEqual(await tiles.evaluateAll(els=>els.map(el=>[el.style.top,el.style.height])),
    [['0%','100%'],['0%','100%'],['0%','100%']]);
  const {width,height} = await guide.boundingBox();
  const selector = page.getByLabel('Grid cell');
  for (const column of [0,1,2]) {
    await guide.tap({position:{x:width * (column + .5) / 3,y:height * .9}});
    assert.equal(await selector.inputValue(),'0:' + column);
  }
  await page.getByLabel('Cell background').fill('#267059');
  assert.equal(await guide.locator('.grid-cell-fill').evaluate(el=>el.style.height),'100%');
  await pickGrid(page,'3x3');
  assert.deepEqual((await selector.locator('option').allTextContents()).slice(0,3),
    ['Right chest','Center chest','Left chest']);
});

test('touch picks a grid cell and preserves layered artwork across sides and an incompatible swap', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button',{name:/^Front,/}).tap();
  await pickGrid(page,'4x4');
  const grid = page.locator('[data-placement=Front] .guide-area');
  const cell = page.getByLabel('Grid cell');
  const snapshot = () => page.evaluate(() => positions(state));
  for (const [row,column,key] of [[0,0,'bp'],[1,1,'fwbp'],[2,2,'bp'],[3,3,'fwbp']]) {
    const screen = await grid.boundingBox();
    await grid.tap({position:{x:screen.width*(column+.5)/4,y:screen.height*(row+.5)/4}});
    assert.equal(await cell.inputValue(),row + ':' + column);
    await page.locator('#canvas-add-art').tap();
    const library = page.getByRole('region',{name:'Artwork',exact:true});
    assert.equal(await library.locator('input[type=file], input[type=url]').count(),0);
    await library.locator('[data-artwork=' + key + ']').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).tap();
  }
  await selectAdjustment(page,'Align');
  await page.getByRole('button',{name:'Top',exact:true}).click();
  const front = await snapshot();
  assert.equal(front[0].layers.length,4);
  await page.getByRole('button',{name:/^Back,/}).tap();
  assert.equal(await cell.isVisible(),false);
  await page.getByRole('button',{name:/^Front,/}).tap();
  assert.equal(await cell.inputValue(),'3:3');
  await page.locator('#canvas-product').tap();
  await page.getByText('Artwork and ink',{exact:true}).tap();
  await page.getByRole('button',{name:'Swap front and back'}).tap();
  assert.match(await page.locator('#picker-status').innerText(),/artwork swapped/);
  assert.equal(await page.evaluate(() => positions(state).reduce((n,print)=>n + renderedLayers(print).length,0)),
    front.reduce((n,print)=>n + (print.layers?.length ?? (print.art ? 1 : 0)),0));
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
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button',{name:/^Front,/}).click();
  await pickGrid(page,'4x4');
  for (const [cell,key] of [['1:1','bp'],['1:1','fwbp'],['0:0','walleye-catch']]) {
    await page.getByLabel('Grid cell').selectOption(cell);
    await page.locator('#canvas-add-art').click();
    const library = page.getByRole('region',{name:'Artwork',exact:true});
    await library.locator('[data-artwork=' + key + ']').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
    await selectAdjustment(page,'Size');
    await page.getByRole('button',{name:'Shrink Front artwork'}).click();
    await page.getByRole('button',{name:'Grid',exact:true}).click();
  }
  const artwork = () => page.evaluate(() => renderedLayers(positions(state)[0]));
  const before = await artwork();
  await page.getByLabel('Grid cell').selectOption('1:1');
  await selectAdjustment(page,'Align');
  for (const [layout,axis] of [['Row','y'],['Column','x']]) {
    await page.getByRole('button',{name:layout,exact:true}).click();
    const updated = await artwork();
    assert.deepEqual(updated[2],before[2]);
    assert.equal(updated[0].geometry[axis],37.5);
    assert.equal(updated[1].geometry[axis],37.5);
  }
});

test('the same adjustable grid works on every catalog print area', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  const select = page.locator('#canvas-grid');
  const cell = page.getByLabel('Grid cell');
  const art = page.getByRole('region',{name:'Artwork',exact:true});
  for (const key of ['tee','sweatshirt','mug','hat','beanie','tumbler','bottle','longsleeve','hoodie','sticker']) {
    await page.locator('#canvas-product').click();
    await page.locator('#product-picker').selectOption(key);
    if (key==='sticker') await page.locator('#size').selectOption({label:'15″×3.75″'});
    await page.locator('#canvas-product-dialog [data-close-dialog]').click();
    assert.ok(await select.isVisible(),key + ' exposes the grid');
    for (const [layout,count] of [['1x3',3],['2x2',4],['3x3',9],['4x4',16]]) {
      await pickGrid(page,layout);
      assert.equal(await cell.locator('option').count(),count);
    }
    await cell.selectOption('3:3');
    await page.locator('#canvas-add-art').click();
    await art.locator('[data-artwork=' + 'fwbp' + ']').click();
    await art.getByRole('button',{name:'Add artwork',exact:true}).click();
    const area=page.locator('figure[data-placement]:visible .guide-area');
    const added=area.locator('.print').last();
    const box=await area.boundingBox(), mark=await added.boundingBox();
    assert.ok(mark.x >= box.x + box.width * .75 - 1);
    assert.ok(mark.y >= box.y + box.height * .75 - 1);
    await selectAdjustment(page,'Align');
    await page.getByRole('button',{name:'Right',exact:true}).click();
    await page.getByRole('button',{name:'Bottom',exact:true}).click();
    const aligned=await added.boundingBox(), alignedArea=await area.boundingBox();
    assert.ok(Math.abs(aligned.x+aligned.width-(alignedArea.x+alignedArea.width))<2,key+' places at right edge');
    assert.ok(Math.abs(aligned.y+aligned.height-(alignedArea.y+alignedArea.height))<2,key+' places at bottom edge');
    await pickGrid(page,'1x1');
    assert.equal(await area.locator('.print').count(),0,key+' clears artwork on grid change');
  }
});

test('six design ideas per item preview, load as editable artwork, and restore the existing draft', async t => {
  const page = await open(t,390);
  const ideas = page.getByRole('dialog',{name:'Design ideas'});
  const snapshot = () => page.evaluate(() => JSON.parse(JSON.stringify(positions(state))));
  for (const key of ['tee','sweatshirt','mug','hat','beanie','tumbler','bottle','longsleeve','hoodie','sticker']) {
    await page.locator('#canvas-product').click();
    await page.locator('#product-picker').selectOption(key);
    await page.locator('#canvas-product-dialog [data-close-dialog]').click();
    const before=await snapshot();
    const picked=[];
    for (let index=0;index<6;index++) {
      await page.getByRole('button',{name:'Design ideas'}).click();
      const options=ideas.getByRole('button',{name:/^Use /});
      assert.equal(await options.count(),6);
      assert.equal(await ideas.locator('.design-idea-preview').count(),6);
      await options.nth(index).click();
      await ideas.waitFor({state:'hidden'});
      const design=await snapshot();
      assert.ok(design.some(print=>print.art));
      picked.push(JSON.stringify(design));
      assert.ok(await page.getByRole('button',{name:'Remove selected layer'}).isVisible());
      if (index===0) {
        await page.getByRole('button',{name:'Remove selected layer'}).click();
        assert.notDeepEqual(await snapshot(),design);
        await page.getByRole('button',{name:'Design ideas'}).click();
        await ideas.getByRole('button',{name:'Restore previous design'}).click();
        await ideas.waitFor({state:'hidden'});
        assert.deepEqual(await snapshot(),before);
      }
    }
    assert.equal(new Set(picked).size,6,key+' has six distinct layouts');
  }
});

test('row bleed clips artwork to its own cell and can be reversed without moving the layer', async t => {
  const page = await open(t,1000);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await pickGrid(page,'2x2');
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.locator('#canvas-add-art').click();
  const library = page.getByRole('region',{name:'Artwork',exact:true});
  await library.locator('[data-artwork=bp]').click();
  await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  await selectAdjustment(page,'Align');
  await page.getByRole('button',{name:'Center',exact:true}).click();
  await page.getByRole('button',{name:'Middle',exact:true}).click();
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork width'}).press('PageUp');
  for (let i = 0; i < 6; i++) await page.getByRole('slider',{name:'Artwork width'}).press('PageUp');
  const geometry = () => page.evaluate(() => renderedLayers(positions(state).find(print=>print.label==='Back'))[0].geometry);
  const before = await geometry();
  assert.ok(before.x + before.size / 2 > 50);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  const bleed = page.getByRole('checkbox',{name:'Allow artwork to bleed'});
  assert.equal(await bleed.isChecked(),true);
  await bleed.uncheck();
  const mark = page.locator('[data-placement="Back"] .guide-area .print').first();
  const originalClip = await mark.evaluate(el=>getComputedStyle(el).clipPath);
  assert.match(originalClip,/^inset\(/);
  await page.getByLabel('Grid cell').selectOption('1:0');
  assert.equal(await bleed.isChecked(),true);
  assert.match(await mark.evaluate(el=>getComputedStyle(el).clipPath),/^inset\(/);
  await page.getByLabel('Grid cell').selectOption('0:1');
  assert.equal(await bleed.isChecked(),false);
  await bleed.check();
  assert.notEqual(await mark.evaluate(el=>getComputedStyle(el).clipPath),originalClip,'only the outer print area clips after enabling bleed');
  assert.deepEqual(await geometry(),before);
});

test('cell fills and gutters stay on their grid and are saved in the preview receipt', async t => {
  const page = await open(t,390);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await pickGrid(page,'2x2');
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.getByRole('slider',{name:'Cell gap'}).fill('20');
  await page.getByLabel('Cell background').fill('#267059');
  await page.getByLabel('Grid cell').selectOption('0:1');
  await page.getByLabel('Cell background').fill('#e2af60');
  const fills = page.locator('[data-placement="Back"] .grid-cell-fill');
  assert.deepEqual(await fills.evaluateAll(els=>els.map(el=>[el.style.left,el.style.width,el.style.backgroundColor])),[
    ['0%','45%','rgb(38, 112, 89)'],['55%','45%','rgb(226, 175, 96)']
  ]);
  await page.locator('#add').click();
  await page.getByRole('button',{name:'Clear background'}).tap();
  assert.equal(await fills.count(),1);
  await pickGrid(page,'1x1');
  assert.equal(await fills.count(),0,'the grid switch clears fills');
  await page.locator('#canvas-undo').click();
  assert.equal(await fills.count(),1);
  assert.equal(await page.getByRole('slider',{name:'Cell gap'}).inputValue(),'20');
  await page.locator('.cart-toggle').tap();
  const receipt = page.locator('.cart-receipt');
  await receipt.getByText('Placement details',{exact:true}).click();
  assert.match(await receipt.innerText(),/20% cell gap/);
  assert.match(await receipt.innerText(),/Row 1, column 2.*#E2AF60/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
});

test('a printed background can stand alone and embroidery keeps grid spacing without color fills', async t => {
  const page = await open(t,390);
  await page.locator('#canvas-product').tap();
  await page.locator('#product-picker').selectOption('mug');
  await page.getByRole('dialog',{name:'Product'}).getByRole('button',{name:'Done'}).tap();
  await page.getByRole('button',{name:'Layers',exact:true}).tap();
  while (await page.getByRole('button',{name:'Remove selected layer'}).isEnabled()) {
    await page.getByRole('button',{name:'Remove selected layer'}).tap();
  }
  assert.equal(await page.locator('#add').isDisabled(),true);
  await page.getByRole('button',{name:'Grid',exact:true}).tap();
  await page.getByLabel('Cell background').fill('#204557');
  assert.equal(await page.locator('#add').isEnabled(),true);
  await page.locator('#canvas-product').tap();
  await page.locator('#product-picker').selectOption('hat');
  await page.getByRole('dialog',{name:'Product'}).getByRole('button',{name:'Done'}).tap();
  await pickGrid(page,'2x2');
  assert.equal(await page.getByRole('slider',{name:'Cell gap'}).isVisible(),true);
  assert.equal(await page.getByLabel('Cell background').isVisible(),false);
  assert.equal(await page.getByText(/embroidery proof/i,{exact:false}).first().isVisible(),true);
  const hat = page.locator('figure[data-placement="Hat front"]');
  const guides = hat.locator('.guide-area');
  assert.equal(await hat.locator('.guide-scene').getAttribute('data-dark-product'),'');
  const beforeZoom = await guides.boundingBox();
  const zoom = page.getByRole('button',{name:'Zoom print area'});
  await zoom.tap();
  assert.equal(await zoom.getAttribute('aria-pressed'),'true');
  assert.ok((await guides.boundingBox()).width > beforeZoom.width * 1.8);
  await zoom.tap();
  assert.ok(Math.abs((await guides.boundingBox()).width - beforeZoom.width) < 1);
});


test('the phone can edit a cell and still see the print area and Add', async t => {
  const page = await open(t,320);
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.setViewportSize({width:320,height:568});
  await pickGrid(page,'2x2');
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.getByLabel('Cell background').fill('#296873');
  const guide = await page.locator('figure[data-placement="Back"] .guide-area').boundingBox();
  const add = await page.locator('#add').boundingBox();
  assert.ok(guide.y >= 0 && guide.y + guide.height < add.y);
  assert.ok(guide.width >= 65,"the short viewport still leaves room to work on the shirt");
  assert.ok(add.y + add.height <= 568,'Add stays inside the viewport as the edit panel scrolls');
  assert.equal(await page.evaluate(()=>window.scrollY),0);
});

test('Grid and Layers switch while artwork and pinned actions stay reachable', async t => {
  const page = await open(t,390);
  const grid = page.getByRole('button',{name:'Grid',exact:true});
  const layers = page.getByRole('button',{name:'Layers',exact:true});
  const frame = page.locator('figure[data-placement="Back"] .guide-area');
  const add = page.locator('#add');
  const start = await add.boundingBox();
  const art = await page.evaluate(()=>renderedLayers(positions(state)[1]));
  await grid.press('Enter');
  assert.equal(await grid.getAttribute('aria-expanded'),'true');
  assert.equal(await page.getByRole('group',{name:'Grid layout'}).getByRole('button').count(),5);
  await pickGrid(page,'2x2');
  assert.equal(await page.getByRole('slider',{name:'Cell gap'}).isVisible(),true);
  await page.locator('#canvas-undo').click();
  await layers.press('Enter');
  assert.equal(await layers.getAttribute('aria-expanded'),'true');
  assert.equal(await page.getByRole('button',{name:'Select BP, layer 1'}).isVisible(),true);
  await page.getByRole('button',{name:'Close Layers'}).press('Escape');
  assert.equal(await layers.evaluate(el=>el===document.activeElement),true);
  assert.equal(await layers.getAttribute('aria-expanded'),'false');
  assert.ok((await frame.boundingBox()).width > 65);
  assert.deepEqual(await add.boundingBox(),start);
  assert.deepEqual(await page.evaluate(()=>renderedLayers(positions(state)[1])),art);
});

test('a three-column idea uses three oversize avatars without bleed and restores the previous grid design', async t => {
  const page = await open(t,390);
  const gridView = page.getByRole('button',{name:'Grid',exact:true});
  await gridView.click();
  await pickGrid(page,'2x2');
  await page.getByLabel('Grid cell').selectOption('0:0');
  await page.getByLabel('Cell background').fill('#296873');
  const dialog = page.getByRole('dialog',{name:'Design ideas'});
  const ideas = page.getByRole('button',{name:'Design ideas'});
  await ideas.click();
  const idea = dialog.getByRole('button',{name:'Use Three Bryans'});
  assert.equal(await idea.locator('.print').evaluateAll(marks=>marks.filter(mark=>mark.style.clipPath).length),3);
  await idea.click();
  await gridView.click();
  assert.equal(await page.locator('#canvas-grid [aria-pressed=true]').getAttribute('data-grid'),'1x3');
  assert.equal(await page.getByRole('slider',{name:'Cell gap'}).inputValue(),'12');
  assert.equal(await page.getByRole('checkbox',{name:'Allow artwork to bleed'}).isChecked(),false);
  const panel = page.locator('figure[data-placement="Back"] .guide-area');
  assert.equal(await panel.locator('.print').evaluateAll(marks=>new Set(marks.map(mark=>mark.dataset.art)).size),3);
  assert.equal(await panel.locator('.print').evaluateAll(marks=>marks.filter(mark=>mark.style.clipPath).length),3);
  await ideas.click();
  await dialog.getByRole('button',{name:'Restore previous design'}).click();
  await gridView.click();
  assert.equal(await page.locator('#canvas-grid [aria-pressed=true]').getAttribute('data-grid'),'2x2');
  assert.equal(await panel.locator('.grid-cell-fill').evaluate(el=>el.style.backgroundColor),'rgb(41, 104, 115)');
});

test('Fill cell sizes every layer in the selected artwork’s own cell and keeps the rest intact', async t => {
  const page = await open(t,320);
  await page.getByRole('button',{name:/^Front,/}).click();
  await pickGrid(page,'3x3');
  const cell = page.getByLabel('Grid cell');
  await page.getByRole('slider',{name:'Cell gap'}).fill('20');
  for (const [value,key] of [['0:0','bp'],['0:1','fwbp'],['0:1','fwbp-classic']]) {
    await cell.selectOption(value);
    await page.getByRole('button',{name:'Add Artwork',exact:true}).click();
    const library = page.getByRole('region',{name:'Artwork',exact:true});
    await library.locator('[data-artwork=' + key + ']').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  }
  await cell.selectOption('2:2');
  await selectAdjustment(page,'Size');
  const sizes = page.getByRole('combobox',{name:'Fill cell'});
  await sizes.waitFor();
  assert.deepEqual(await sizes.locator('option:not(:disabled)').allTextContents(),['Full','¾','½','¼']);
  const snapshot = () => page.evaluate(() => renderedLayers(positions(state)[0]));
  const before = await snapshot();
  for (const [fraction,width] of [['0.75',20],['0.5',13.333],['0.25',6.667],['1',26.667]]) {
    await sizes.selectOption(fraction);
    const [outside,...inside] = await snapshot();
    assert.deepEqual(outside,before[0]);
    assert.ok(inside.every(layer => Math.abs(layer.geometry.size - width) < .004), `${fraction} fills the gapped cell`);
    assert.ok(inside.every(layer => layer.geometry.x > 36 && layer.geometry.x < 64));
  }
  await page.locator('#canvas-undo').press('Enter');
  const restored = await snapshot();
  assert.ok(restored.slice(1).every(layer => Math.abs(layer.geometry.size - 6.667) < .004));
  await page.locator('#add').click();
  assert.deepEqual(await page.evaluate(() => renderedLayers(state.cart[0].prints[0])),
    restored.map(layer=>({...layer,artworkVersion:1})));
});
