import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { selectAdjustment } from './editor-browser-controls.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
test.after(()=>browser.close());
const target = process.env.TACKLE_SHOP_URL ? new URL('/customizer?design=bp',process.env.TACKLE_SHOP_URL).href
  : pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp';
async function open(t) {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(2400);
  t.after(()=>page.close());
  await page.goto(target);
  return page;
}

test('preview cart reviews a photo, edits an exact design, and manages lines and quantities', async t => {
  const page=await open(t);
  await page.route(/^https?:/, route => route.request().resourceType()==='image'
    ? route.fulfill({path:fileURLToPath(new URL('./storefront/assets/classic-tee.jpg',import.meta.url)),contentType:'image/jpeg'}) : route.abort());
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('66');
  await page.getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button',{name:'2 × 2',exact:true}).click();
  await page.getByLabel('Cell background').fill('#2d5247');
  // Changing presets clears the side; add the artwork that this receipt edits.
  await page.getByRole('button',{name:'Add Artwork',exact:true}).click();
  await page.getByRole('region',{name:'Artwork',exact:true}).getByRole('button',{name:'BP',exact:true}).click();
  await page.getByRole('button',{name:'Add artwork',exact:true}).click();
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('66');
  await page.locator('#add').click();
  const original=await page.evaluate(()=>state.cart[0].prints);
  await page.locator('#canvas-product').click();
  await page.locator('#product-color').selectOption('Black');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.locator('#add').click();
  await page.locator('.cart-toggle').click();
  let first=page.locator('.cart-receipt').first();
  await first.locator('.cart-item-photo img').waitFor({state:'visible'});
  assert.ok(await first.locator('.cart-item-photo img').isVisible());
  assert.deepEqual(await first.locator('.cart-item-actions button').allTextContents(),['−','+','Edit','Remove']);
  await first.getByRole('button',{name:/Increase quantity/}).click();
  assert.equal(await page.locator('#cart-count').textContent(),'3');
  await first.getByRole('button',{name:/Edit design/}).click();
  assert.equal(await page.locator('#product-color').inputValue(),'White');
  assert.deepEqual(await page.evaluate(()=>formattedPrints()),original);
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('40');
  await page.getByRole('button',{name:'Cancel editing cart item'}).click();
  assert.deepEqual(await page.evaluate(()=>state.cart[0].prints),original);
  await first.getByRole('button',{name:/Edit design/}).click();
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('75');
  await page.getByRole('button',{name:'Save to preview cart'}).click();
  assert.equal(await page.evaluate(()=>state.cart[0].prints[1].geometry.opacity),75);
  assert.deepEqual(await page.evaluate(()=>state.cart.map(item=>[item.color,item.quantity])),[['White',2],['Black',1]]);
  await first.getByRole('button',{name:/Remove /}).click();
  assert.equal(await page.locator('#cart-count').textContent(),'1');
  await page.reload();
  assert.equal(await page.locator('#cart-count').textContent(),'0');
});

test('a missing catalog photo shows its unavailable state', async t => {
  const page=await open(t);
  await page.route(/^https?:/, route=>route.abort());
  await page.locator('#add').click();
  await page.locator('.cart-toggle').click();
  const photo=page.locator('.cart-receipt').first().locator('.cart-item-photo');
  await photo.getByText('Catalog photo unavailable').waitFor();
  assert.equal(await photo.locator('img').isVisible(),false);
});

test('editor buttons and Ctrl+Z, Ctrl+Y share reversible artwork history', async t => {
  const page=await open(t);
  const opacity=()=>page.evaluate(()=>positions(state)[1].geometry.opacity);
  await selectAdjustment(page,'Size');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('65');
  assert.equal(await opacity(),65);
  await page.keyboard.press('Control+z');
  assert.equal(await opacity(),undefined);
  await page.keyboard.press('Control+y');
  assert.equal(await opacity(),65);
  await page.locator('#canvas-undo').click();
  await page.locator('#canvas-redo').click();
  assert.equal(await opacity(),65);
  await page.keyboard.press('Control+z');
  await page.getByRole('slider',{name:'Artwork opacity'}).fill('73');
  assert.equal(await page.locator('#canvas-redo').isDisabled(),true);
  await page.locator('#canvas-add-art').click();
  await page.locator('#canvas-art-search').fill('BP');
  await page.keyboard.press('Control+z');
  assert.equal(await opacity(),73);
});

test('Edit offers the supported palette for the selected logo and keeps other layers unchanged', async t => {
  const page=await open(t);
  await selectAdjustment(page,'Size');
  const color=page.getByRole('combobox',{name:'Logo color'});
  await color.selectOption('White');
  assert.equal(await page.evaluate(()=>positions(state)[1].ink),'White');
  await page.locator('#canvas-add-art').click();
  await page.locator('#canvas-art-gallery [data-artwork="walleye-catch"]').click();
  await page.getByRole('button',{name:'Add artwork',exact:true}).click();
  assert.equal(await color.isVisible(),false);
  assert.equal(await page.evaluate(()=>renderedLayers(positions(state)[1])[0].ink),'White');
});

test('product and style options show photos and the catalog swatch can represent all components', async t => {
  const page=await open(t);
  await page.locator('#canvas-product').click();
  const product=page.locator('.product-picker .tackle-choice');
  await product.getByText('Browse products',{exact:true}).click();
  const hat=product.getByRole('button',{name:'Hat',exact:true});
  assert.ok(await hat.locator('img').isVisible());
  await hat.click();
  const firstPhoto=await product.locator('.tackle-choice-current img').getAttribute('src');
  const style=page.locator('.variant-picker .tackle-choice');
  await style.getByText('Browse styles',{exact:true}).click();
  const snapback=style.getByRole('button',{name:'Classic snapback',exact:true});
  assert.ok(await snapback.locator('img').isVisible());
  await snapback.click();
  assert.equal(await page.locator('#model').inputValue(),'99');
  assert.equal(await product.locator('.tackle-choice-current img').getAttribute('src'),firstPhoto);
  assert.notEqual(await style.locator('.tackle-choice-current img').getAttribute('src'),firstPhoto);
  await page.locator('#model').selectOption('100');
  const tri=page.locator('#swatches [data-color="Navy/ White/ Navy"] > span');
  assert.match(await tri.evaluate(e=>e.style.background),/33\.333%.*66\.666%/);
  const quad=await page.evaluate(()=>{
    const mark=document.createElement('span');
    TackleProductPicker.applySwatch(mark,{components:['#111','#222','#333','#444']});
    return mark.style.background;
  });
  assert.match(quad,/^conic-gradient\(.*90deg.*180deg.*270deg.*360deg/);
});

test('Layers expands and closes without moving the canvas', async t => {
  const page=await open(t);
  const layers=page.getByRole('button',{name:'Layers',exact:true});
  const canvas=page.locator('#figures');
  const before=await canvas.boundingBox();
  await layers.click();
  const withPanel=await canvas.boundingBox();
  const scroll=page.locator('#canvas-editor-scroll');
  const collapsed=await scroll.boundingBox();
  await page.getByRole('button',{name:'Expand Layers panel'}).press('Enter');
  assert.ok((await scroll.boundingBox()).height > collapsed.height);
  assert.deepEqual(await canvas.boundingBox(),withPanel,'expanding the panel keeps the canvas in place');
  await page.getByRole('button',{name:'Reduce Layers panel'}).click();
  assert.ok(Math.abs((await scroll.boundingBox()).height - collapsed.height) <= 1);
  await page.locator('#customizer').click({position:{x:2,y:260}});
  assert.equal(await layers.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await canvas.boundingBox(),before,'closing restores the full canvas');
});
