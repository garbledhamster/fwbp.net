import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
test.after(() => browser.close());
const target = new URL('?design=bp', pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html', import.meta.url)))).href;

test('dark artwork has an editor-only contrast view without moving the artwork', async t => {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  t.after(() => page.close());
  await page.goto(target);
  const area = page.locator('figure:not([hidden]) .guide-area');
  const artwork = area.locator('.print[data-art="bp"]');
  const geometry = await artwork.getAttribute('style');
  assert.equal(await area.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  const halo = area.locator('.layer-contrast-halo');
  assert.equal(await halo.isVisible(), true, 'selected dark art has an editor-only locator');
  assert.equal(await halo.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  const toggle = page.getByRole('button',{name:'Show contrast view'});
  await toggle.focus();
  await toggle.press('Enter');
  assert.equal(await halo.isVisible(), false);
  assert.equal(await area.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(238, 238, 238)');
  assert.equal(await artwork.getAttribute('style'), geometry);
  await page.getByRole('button',{name:'Show black workspace'}).click();
  assert.equal(await area.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
});

test('five editing tools and a useful print area fit each screen', async t => {
  for (const [width,height,minScene] of [[320,568,200],[390,844,350],[844,390,150],[1440,900,250]]) {
    const page = await browser.newPage({viewport:{width,height}});
    t.after(() => page.close());
    await page.goto(target);
    const buttons = page.getByRole('group',{name:'Editing dock'}).getByRole('button');
    const boxes = await buttons.evaluateAll(items => items.map(item => {
      const {x,y,width,height} = item.getBoundingClientRect(); return {x,y,width,height};
    }));
    assert.equal(boxes.length,5);
    assert.ok(boxes.every(box => box.width >= 44 && box.height >= 44 && Math.abs(box.y-boxes[0].y)<1), `dock at ${width}x${height}`);
    const scene = await page.locator('figure:not([hidden]) .guide-scene').boundingBox();
    assert.ok(scene.width >= minScene, `scene at ${width}x${height}: ${scene.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.close();
  }
});

test('product and ideas remain distinct at 200 percent phone zoom', async t => {
  for (const width of [320,390]) {
    const page=await browser.newPage({viewport:{width,height:844}});t.after(()=>page.close());await page.goto(target);
    await page.evaluate(()=>document.body.style.zoom='200%');
    const product=await page.locator('#canvas-product').boundingBox(), ideas=await page.locator('#canvas-ideas').boundingBox();
    assert.ok(product.x+product.width<=ideas.x+1 || product.y+product.height<=ideas.y+1,`product and ideas do not overlap at ${width}`);
    assert.equal(await page.locator('#canvas-product strong').evaluate(el=>el.scrollWidth<=el.clientWidth),true,'product label is readable');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.close();
  }
});

test('short phone zoom reflows the whole editor and keeps controls reachable', async t => {
  const page=await browser.newPage({viewport:{width:320,height:568}});t.after(()=>page.close());
  await page.goto(target); await page.evaluate(()=>document.body.style.zoom='200%');
  const selectors=['#canvas-product','#canvas-ideas','#canvas-sides','#placement-guide','.canvas-editor-bar','.canvas-footer'];
  const boxes=await Promise.all(selectors.map(s=>page.locator(s).boundingBox()));
  for(let i=1;i<boxes.length;i++) assert.ok(boxes[i-1].y+boxes[i-1].height<=boxes[i].y+1,`${selectors[i-1]} overlaps ${selectors[i]}`);
  const dock=page.locator('.canvas-editor-bar button');
  for(const button of await dock.all()) { const box=await button.boundingBox(); assert.ok(box.width>=88, 'zoomed dock buttons retain a 44 CSS pixel target'); await button.scrollIntoViewIfNeeded(); assert.equal(await button.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true); }
  const add=page.locator('#add'); const addBox=await add.boundingBox(); assert.ok(addBox.width>=200 && addBox.height<200, 'cart label has room to wrap normally');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});

test('magnified panels keep grid choices and keyboard skip reachable', async t => {
  for (const [width,height,zoom] of [[320,568,2],[320,568,1],[390,844,2]]) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:true}); t.after(()=>page.close());
    await page.goto(target); if(zoom===2) await page.evaluate(()=>document.body.style.zoom='200%');
    await page.locator('#canvas-view-grid').tap();
    for (const label of ['2 × 2','3 × 3','4 × 4','1 × 3','1 × 1']) {
      const button=page.getByRole('button',{name:label,exact:true}); await button.tap(); assert.equal(await button.getAttribute('aria-pressed'),'true',label);
    }
    const grid2=page.getByRole('button',{name:'2 × 2',exact:true}); await grid2.focus(); await page.keyboard.press('Enter'); assert.equal(await grid2.getAttribute('aria-pressed'),'true');
    const shape=page.getByLabel('Cell shape'); await shape.scrollIntoViewIfNeeded(); await shape.focus(); assert.equal(await shape.evaluate(el=>document.activeElement===el),true); await shape.selectOption('circle'); assert.equal(await shape.inputValue(),'circle');
    for(const selector of ['#canvas-grid-color','#canvas-grid-use-color']) { const el=page.locator(selector); await el.scrollIntoViewIfNeeded(); assert.equal(await el.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,selector); }
    await page.getByRole('button',{name:'Close Grid'}).click();
    await page.locator('#canvas-add-art').click();
    const fishing=page.getByRole('button',{name:'Fishing',exact:true}); await fishing.click();
    await page.getByRole('button',{name:'Close Artwork'}).click();
    await page.locator('#add').focus();
    let reached=false; for(let i=0;i<8;i++){await page.keyboard.press('Tab');if(await page.locator('.skip').evaluate(el=>document.activeElement===el)){reached=true;break;}}
    assert.equal(reached,true,'skip link reached after cycling');
    assert.equal(await page.locator('.skip').evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,'focused skip is unobscured');
    await page.keyboard.press('Enter'); assert.equal(await page.evaluate(()=>location.hash),'#customizer');
    await page.close();
  }
});
