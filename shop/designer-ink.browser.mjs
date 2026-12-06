import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {selectAdjustment} from './editor-browser-controls.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
test.after(()=>browser.close());
for (const width of [390,1440]) test(`selected artwork recolors immediately and Original restores it at ${width}`,async t=>{
 const page=await browser.newPage({viewport:{width,height:900}});t.after(()=>page.close());
 page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp');
 await selectAdjustment(page,'Size');
 const color=page.locator('#canvas-controls').getByLabel('Object color');
 const mark=page.locator('[data-placement]:visible .guide-area .print').first();
 await color.fill('#ca4312');
 assert.equal(await mark.evaluate(el=>el.style.getPropertyValue('--ink-color')),'#ca4312');
 await page.locator('#canvas-controls').getByRole('button',{name:'Original',exact:true}).click();
 assert.notEqual(await mark.evaluate(el=>el.style.getPropertyValue('--ink-color')),'#ca4312');
});
test('editable text is added to the selected placement',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp');
 await page.getByRole('button',{name:'Add text',exact:true}).click();
 const text=page.getByLabel('Text on design');
 await text.fill('KEEP ON');
 assert.match(await page.locator('[data-placement]:visible .guide-area .print').last().getAttribute('aria-label'),/KEEP ON/);
});
test('direct board text and a selected letter range stay editable',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});t.after(()=>page.close());page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp');
 await page.getByRole('button',{name:'Add text',exact:true}).click();
 await page.getByRole('button',{name:'Edit on canvas'}).click();
 const direct=page.getByLabel('Edit text on canvas'); await direct.fill('KEEP ON'); await direct.press('Escape');
 const edit=page.getByLabel('Text on design');
 await edit.evaluate(el=>{el.focus();el.setSelectionRange(0,1);el.dispatchEvent(new Event('select'));});
 await page.getByLabel('Artwork for selected letters').selectOption('bp');
 await page.getByRole('button',{name:'Fill selected letters'}).click();
 const layer=await page.evaluate(()=>Object.values(state.layerRecords).flatMap(record=>record.extras).find(item=>item.kind==='text'));
 assert.equal(layer.text,'KEEP ON');assert.deepEqual(layer.artRanges,[{start:0,end:1,art:'bp'}]);
});
test('raster Original restores its source and preserves the tint in saved state',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp');
 await page.locator('#canvas-add-art').click();
 await page.locator('[data-artwork="bryan-ice-outfit-v1"]').click();
 await page.getByRole('button',{name:'Add artwork',exact:true}).click();
 await selectAdjustment(page,'Size');
 const mark=page.locator('[data-placement]:visible [data-art="bryan-ice-outfit-v1"]');
 await page.locator('#canvas-controls').getByLabel('Object color').fill('#368a21');
 assert.equal(await mark.evaluate(el=>getComputedStyle(el).maskImage.includes('bryan-full-body-jig.webp')),true);
 assert.equal(await page.evaluate(()=>Object.values(state.layerRecords).some(r=>Object.values(r.tints||{}).includes('#368a21'))),true);
 await page.locator('#canvas-controls').getByRole('button',{name:'Original',exact:true}).click();
 assert.equal(await mark.evaluate(el=>getComputedStyle(el).maskImage),'none');
 assert.match(await mark.evaluate(el=>getComputedStyle(el).backgroundImage),/bryan-full-body-jig/);
});
test('mug spin preview renders editable text',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href);
 await page.locator('#canvas-product').click(); await page.locator('#product-picker').selectOption('mug'); await page.locator('#canvas-product-dialog [data-close-dialog]').click();
 await page.getByRole('button',{name:'Add text',exact:true}).click();
 await page.getByLabel('Text on design').fill('FISH');
 await page.getByRole('button',{name:'Spin mug'}).click();
 await page.waitForFunction(()=>document.querySelector('#mug-spin-canvas')?.dataset.ready==='true');
 assert.equal(await page.locator('#mug-spin-canvas').isVisible(),true);
});
test('decorative splash and border join the ordered layer stack',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url))).href+'?design=bp');
 for(const id of ['shape-splash-v1','shape-border-v1']) {
  await page.locator('#canvas-add-art').click();await page.locator(`[data-artwork="${id}"]`).click();await page.getByRole('button',{name:'Add artwork',exact:true}).click();
 }
 const layers=await page.evaluate(()=>Object.values(state.layerRecords).flatMap(record=>record.extras).map(layer=>layer.art));
 assert.deepEqual(layers.slice(-2),['shape-splash-v1','shape-border-v1']);
});
