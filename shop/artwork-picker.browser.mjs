import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const target = process.env.TACKLE_SHOP_URL ? new URL('/customizer?design=bp',process.env.TACKLE_SHOP_URL).href : new URL('?design=bp',pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html',import.meta.url)))).href;
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
test.after(()=>browser.close());
for (const viewport of [{width:1440,height:900},{width:390,height:844}]) test(`artwork add, replace, remove and undo at ${viewport.width}px`,async t=>{
  const page = await browser.newPage({viewport}); t.after(()=>page.close());
  page.setDefaultTimeout(5000);
  await page.goto(target,{waitUntil:"domcontentloaded"});
  const dock=page.getByRole('group',{name:'Editing dock'});
  const add=dock.getByRole('button',{name:'Add Artwork'});
  await add.click();
  await page.locator('[data-artwork="sunburst-spoon-v1"]').click();
  await page.getByRole('button',{name:'Add artwork',exact:true}).click();
  assert.equal(await add.evaluate(e=>document.activeElement===e),true);
  const replace=page.getByRole('button',{name:'Replace',exact:true});
  await replace.click();
  await page.locator('[data-artwork="river-stripe-spoon-v1"]').click();
  await page.getByRole('button',{name:'Replace artwork',exact:true}).click();
  assert.equal(await replace.evaluate(e=>document.activeElement===e),true);
  await page.getByRole('button',{name:'Remove selected layer',exact:true}).first().click();
  await page.getByRole('button',{name:/Undo ·/}).click();
  await page.getByRole('button',{name:'Layers',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:/Select River Stripe Spoon/}).count(),1);
});

test('private artwork can only enter the tee front and stays out of the shop gallery',async t=>{
  const page=await browser.newPage(); t.after(()=>page.close());
  page.setDefaultTimeout(5000); await page.goto(target,{waitUntil:'domcontentloaded'});
  const id='upload:0123456789abcdef0123456789abcdef';
  const add=()=>page.evaluate(id=>window.TacklePrivateArtwork.add(id,{src:'assets/ice-jig.svg',label:'My private art',width:1200,height:1200}),id);
  assert.equal(await add(),false);
  await page.getByRole('group',{name:'Print side'}).getByRole('button',{name:/Front/}).click();
  assert.equal(await add(),true);
  await page.locator('#canvas-add-art').click();
  assert.equal(await page.locator(`[data-artwork="${id}"]`).count(),0);
  assert.equal(await page.locator(`figure:not([hidden]) .print[data-art="${id}"]`).count(),1);
});

for (const [utc, visible] of [
  ['2026-12-01T05:59:59Z',false],
  ['2026-12-01T06:00:00Z',true],
  ['2026-12-26T05:59:59Z',true],
  ['2026-12-26T06:00:00Z',false]
]) test('Christmas artwork at '+utc,async t=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  t.after(()=>page.close());
  await page.clock.setFixedTime(new Date(utc));
  const direct=new URL(target);
  direct.searchParams.set('design','bryan-christmas-hat-2026');
  await page.goto(direct.href,{waitUntil:'domcontentloaded'});
  const picker=page.getByRole('button',{name:'Add Artwork',exact:true}).first();
  await picker.click();
  const christmas=page.getByRole('button',{name:'Christmas Bryan',exact:true});
  assert.equal(await christmas.isVisible(),visible);
  assert.equal(await page.locator('#canvas-season-status').isVisible(),visible);
  if (visible) {
    await christmas.click();
    assert.equal(await page.locator('[data-artwork^="bryan-christmas-"]').count(),2);
  } else {
    assert.equal(await page.locator('[data-artwork^="bryan-christmas-"]').count(),0);
    assert.match(await page.locator('#season-link-notice').textContent(),/artwork is unavailable/);
  }
});

test('at 320px the Christmas filter remains reachable with a populated upload mount',async t=>{
  const page=await browser.newPage({viewport:{width:320,height:568}});
  t.after(()=>page.close());
  await page.clock.setFixedTime(new Date('2026-12-04T18:00:00Z'));
  await page.goto(target,{waitUntil:'domcontentloaded'});
  await page.locator('#canvas-upload-mount').evaluate(element=>{
    const button=document.createElement('button');
    button.textContent='Upload my design';
    element.append(button);
  });
  await page.getByRole('group',{name:'Editing dock'}).getByRole('button',{name:'Add Artwork',exact:true}).click();
  const christmas=page.getByRole('button',{name:'Christmas Bryan',exact:true});
  assert.ok(await page.locator('#canvas-art-filters').evaluate(e=>e.getBoundingClientRect().height)>=44);
  await christmas.click();
  assert.equal(await page.locator('[data-artwork^="bryan-christmas-"]').count(),2);
});
