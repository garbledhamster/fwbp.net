import assert from 'node:assert/strict';
import { selectAdjustment } from './editor-browser-controls.mjs';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origin = process.env.TACKLE_SHOP_URL;
const target = origin ? new URL('/customizer?design=bp', origin).href
  : new URL('?design=bp', pathToFileURL(fileURLToPath(new URL('./storefront/customizer.html', import.meta.url)))).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
test.after(() => browser.close());

async function open(t, viewport) {
  const phone = viewport.width < 600;
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  page.setDefaultTimeout(4000);
  t.after(() => page.close());
  await page.goto(target);
  assert.equal(await page.locator('.canvas-workspace').count(), 1, 'the saved design opens the Canvas First workspace');
  return page;
}

const sides = page => page.getByRole('group', { name: 'Print side' });
const controls = page => page.locator('#canvas-tools');

test('a saved design opens its artwork side and supports editing and resuming a layered receipt', async t => {
  const page = await open(t, { width: 390, height: 844 });
  assert.equal(await sides(page).getByRole('button', { name: /Back/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button',{name:'Layers',exact:true}).tap();
  assert.equal(await page.getByRole('button',{name:'Select BP, layer 1'}).isVisible(),true);
  await sides(page).getByRole('button', { name: /Front/ }).tap();
  await page.getByRole('button',{name:'Artwork',exact:true}).tap();
  let library = page.getByRole('region',{name:'Artwork',exact:true});
  await library.locator('[data-artwork=' + 'fwbp' + ']').click();
  await library.getByRole('button', { name: 'Add artwork', exact: true }).tap();
  await selectAdjustment(page,'Size');
  const range = controls(page).getByRole('slider', { name: /width|size/i });
  assert.equal(await range.isVisible(), true);
  const width = Number(await range.inputValue());
  await range.press('ArrowRight');
  assert.ok(Number(await range.inputValue()) > width);
  await page.getByRole('button', { name: 'Add to preview cart' }).tap();
  const opener = page.getByRole('link', { name: 'Preview cart 1' });
  await opener.tap();
  const cart = page.getByRole('dialog', { name: 'Preview cart' });
  const content = await cart.innerText();
  assert.match(content, /Front[\s\S]+FWBP[\s\S]+Back[\s\S]+BP/);
  await cart.getByRole('button', { name: 'Continue editing' }).tap();
  assert.equal(await sides(page).getByRole('button', { name: /Front/ }).getAttribute('aria-pressed'), 'true');
  assert.equal(await range.isVisible(), true);
  assert.equal(await opener.evaluate(el => document.activeElement === el), true);
  await page.waitForURL(url => !url.hash);
  await page.reload();
  assert.equal(await page.locator('#cart-count').innerText(), '0');
});

test('shopper can reach the guide and Add with desktop, phone and small viewport layouts', async t => {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 568], [844, 390]]) {
    const page = await open(t, { width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const box = await page.locator('[data-placement="Back"] .guide-area').boundingBox();
    assert.ok(box?.width > 40 && box.y >= 0 && box.y < height, 'print area starts in the viewport');
    const add = page.getByRole('button', { name: 'Add to preview cart' });
    await add.focus();
    const action = await add.boundingBox();
    assert.ok(action.y >= 0 && action.y + action.height <= height + 1, 'Add is reachable by focus');
  }
});

test('the mobile dock stays above Add while the inspector scrolls', async t => {
  for (const [width,height] of [[390,844],[320,568]]) {
    const page = await open(t,{width,height});
    const scroller = page.locator('#canvas-art-gallery');
    const add = page.getByRole('button',{name:'Add to preview cart'});
    const buttons = page.getByRole('group',{name:'Editing dock',exact:true}).getByRole('button');
    const positions = () => buttons.evaluateAll(items=>items.map(item=>{
      const {x,y,width,height} = item.getBoundingClientRect();
      return {y,height,hittable:item.contains(document.elementFromPoint(x + width / 2,y + height / 2))};
    }));
    await page.getByRole('button',{name:'Artwork',exact:true}).tap();
    const before = await positions();
    assert.equal(before.length,4);
    const cart = await add.boundingBox();
    for (const button of before) {
      assert.ok(button.y >= 0 && button.y + button.height <= cart.y);
      assert.ok(button.hittable,'the tool can be tapped before scrolling');
    }
    await scroller.evaluate(node=>node.scrollTop = node.scrollHeight);
    assert.ok(await scroller.evaluate(node=>node.scrollTop > 0));
    assert.deepEqual(await positions(),before,'scrolling settings leaves the bottom actions in place');
    await selectAdjustment(page,'Align');
    assert.equal(await page.getByRole('button',{name:'Align',exact:true}).getAttribute('aria-pressed'),'true');
    assert.deepEqual(await positions(),before);
    assert.equal(await page.evaluate(()=>window.scrollY),0);
  }
});

test('the editing dock fits a short phone and opens a searchable artwork gallery', async t => {
  const page = await open(t,{width:320,height:568});
  const dock = page.getByRole('group',{name:'Editing dock'});
  const names = ['Artwork','Grid','Layers','Edit'];
  const dockPosition = await dock.boundingBox();
  assert.ok(dockPosition, 'the editing dock is present');
  for (const name of names) {
    const button = dock.getByRole('button',{name,exact:true});
    const rect = await button.boundingBox();
    assert.ok(rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= 320, name);
  }
  await dock.getByRole('button',{name:'Artwork',exact:true}).tap();
  assert.equal(await page.locator('figure:not([hidden]) .guide-area').evaluate(guide => {
    const {x,y,width,height} = guide.getBoundingClientRect();
    return guide.contains(document.elementFromPoint(x + width / 2,y + height / 2));
  }),true);
  const gallery = page.getByRole('region',{name:'Artwork',exact:true});
  await gallery.getByRole('button',{name:'Bryan',exact:true}).tap();
  await gallery.getByRole('searchbox').fill('portrait');
  const tile = gallery.getByRole('button',{name:'Bryan Portrait',exact:true});
  assert.equal(await tile.locator('img').count(),1);
  await tile.tap();
  await gallery.getByRole('button',{name:'Add artwork',exact:true}).tap();
  assert.equal(await gallery.isVisible(),false);
  assert.deepEqual(await dock.boundingBox(),dockPosition);
  assert.equal(await page.locator('figure:not([hidden]) .print[data-art=bryan-portrait]').count(),1);
});

test('layer controls change paint order without changing geometry and undo restores the stack', async t => {
  const page = await open(t,{width:1440,height:900});
  const dock = page.getByRole('group',{name:'Editing dock'});
  assert.ok(await dock.boundingBox(),'the editing dock is present');
  await dock.getByRole('button',{name:'Artwork',exact:true}).click();
  const gallery = page.getByRole('region',{name:'Artwork',exact:true});
  await gallery.getByRole('button',{name:'FWBP',exact:true}).click();
  await gallery.getByRole('button',{name:'Add artwork',exact:true}).click();
  await dock.getByRole('button',{name:'Layers',exact:true}).click();
  const layers = page.getByRole('region',{name:'Layers',exact:true});
  const marks = page.locator('figure:not([hidden]) .print');
  const order = () => marks.evaluateAll(items=>items.map(item=>item.dataset.art));
  const geometry = () => marks.evaluateAll(items=>Object.fromEntries(items.map(item=>
    [item.dataset.art, ['--x','--y','--size'].map(key=>item.style.getPropertyValue(key))])));
  assert.deepEqual(await order(),['bp','fwbp']);
  const position = await geometry();
  await layers.getByRole('button',{name:'Bottom',exact:true}).click();
  assert.deepEqual(await order(),['fwbp','bp']);
  assert.deepEqual(await geometry(),position);
  assert.equal(await layers.getByRole('button',{name:'Bottom',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:/Undo/}).click();
  assert.deepEqual(await order(),['bp','fwbp']);
});

test('touch dragging changes layer order and the existing cart stays a snapshot', async t => {
  const page = await open(t,{width:390,height:844});
  const dock = page.getByRole('group',{name:'Editing dock'});
  const gallery = page.getByRole('region',{name:'Artwork',exact:true});
  for (const name of ['FWBP','Walleye Catch']) {
    await dock.getByRole('button',{name:'Artwork',exact:true}).tap();
    await gallery.getByRole('button',{name,exact:true}).tap();
    await gallery.getByRole('button',{name:'Add artwork',exact:true}).tap();
  }
  await dock.getByRole('button',{name:'Layers',exact:true}).tap();
  const list = page.getByRole('region',{name:'Layers',exact:true});
  await list.getByRole('button',{name:'Select FWBP, layer 2'}).tap();
  await list.getByRole('button',{name:'Down',exact:true}).tap();
  const marks = page.locator('figure:not([hidden]) .guide-area .print');
  const order = () => marks.evaluateAll(items=>items.map(item=>item.dataset.art));
  const original = ['fwbp','bp','walleye-catch'];
  assert.deepEqual(await order(),original);
  await page.getByRole('button',{name:'Add to preview cart'}).tap();

  const handles = list.locator('.layer-order-handle');
  const from = await handles.nth(2).boundingBox();
  const to = await handles.nth(0).boundingBox();
  const point = box => ({x:box.x + box.width / 2,y:box.y + box.height / 2});
  const session = await page.context().newCDPSession(page);
  // Keep the synthetic drag and following tap on a realistic advancing timeline.
  const time = Date.now() / 1000; let tick = 0;
  for (const [type,touchPoints] of [['touchStart',[point(from)]],['touchMove',[point(to)]],['touchEnd',[]]]) {
    await session.send('Input.dispatchTouchEvent',{type,touchPoints,timestamp:time + tick++ * .1});
  }
  const reordered = ['bp','walleye-catch','fwbp'];
  assert.deepEqual(await order(),reordered);
  const down = list.getByRole('button',{name:'Down',exact:true});
  assert.equal(await down.evaluate(el => { const r=el.getBoundingClientRect(); return !el.disabled && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }),true);
  const tapPoint = point(await down.boundingBox());
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tapPoint],timestamp:time+1});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[],timestamp:time+1.1});
  assert.deepEqual(await order(),['bp','fwbp','walleye-catch']);
  await list.getByRole('button',{name:'Up',exact:true}).tap();
  assert.deepEqual(await order(),reordered);
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  const receipts = await page.evaluate(()=>state.cart.map(item=>
    item.prints.find(print=>print.label==='Back').layers.map(layer=>layer.art)));
  assert.deepEqual(receipts,[original,reordered]);
});

test('a long Layers list keeps its commands and focused selection visible on a short phone', async t => {
  const page = await open(t,{width:320,height:568});
  const dock = page.getByRole('group',{name:'Editing dock'});
  const art = dock.getByRole('button',{name:'Artwork',exact:true});
  const gallery = page.getByRole('region',{name:'Artwork',exact:true});
  await art.press('Enter');
  assert.equal(await gallery.getByRole('searchbox').evaluate(el=>el===document.activeElement),true);
  await gallery.getByRole('searchbox').press('Escape');
  assert.equal(await art.evaluate(el=>el===document.activeElement),true);
  for (const name of ['FWBP','FWBP Classic','Original FWBP','Original Minnesota','Bryan Portrait','Walleye Catch']) {
    await art.tap();
    await gallery.getByRole('button',{name,exact:true}).tap();
    await gallery.getByRole('button',{name:'Add artwork',exact:true}).tap();
  }
  await dock.getByRole('button',{name:'Layers',exact:true}).press('Enter');
  const layers = page.getByRole('region',{name:'Layers',exact:true});
  await layers.getByRole('button',{name:'Bottom',exact:true}).press('Enter');
  const current = layers.getByRole('button',{name:'Select Walleye Catch, layer 7'});
  assert.equal(await current.evaluate(el=>{
    const box = el.getBoundingClientRect();
    return document.activeElement === el && el.contains(document.elementFromPoint(box.x + box.width / 2,box.y + box.height / 2));
  }),true);
  assert.match(await page.locator('#canvas-layer-feedback').innerText(),/moved to layer 7 of 7/);
  const mark = page.locator('figure:not([hidden]) .print[data-art=walleye-catch]');
  const x = () => mark.evaluate(el=>el.style.getPropertyValue('--x'));
  const initial = await x();
  await selectAdjustment(page,'Move');
  await page.getByRole('button',{name:'Move Back artwork right'}).tap();
  assert.ok(parseFloat(await x()) > parseFloat(initial), 'Move still edits the layer selected in the popout');
  await dock.getByRole('button',{name:'Layers',exact:true}).tap();
  for (const target of [dock.getByRole('button',{name:'Edit',exact:true}),page.getByRole('button',{name:'Add to preview cart'})]) {
    assert.equal(await target.evaluate(el=>{
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2,box.y + box.height / 2));
    }),true);
  }
  assert.equal(await page.evaluate(()=>window.scrollY),0);
});

test('popouts keep a stable anchor and leave the dock and shirt reachable', async t => {
  for (const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]) {
    const page = await open(t,{width,height});
    const dock = page.getByRole('group',{name:'Editing dock'});
    const dockBox = await dock.boundingBox();
    const add = page.getByRole('button',{name:'Add to preview cart'});
    const addBox = await add.boundingBox();
    let anchor;
    for (const name of ['Artwork','Grid','Layers','Edit']) {
      await dock.getByRole('button',{name,exact:true}).click();
      const box = await page.locator('#canvas-editor-scroll').boundingBox();
      const portrait = width < height;
      const next = portrait ? [box.x + box.width / 2,box.y + box.height] : [box.x + box.width,box.y + box.height / 2];
      if (portrait) assert.ok(Math.abs(next[0] - width / 2) <= 1,name + ' is centered horizontally at ' + width);
      if (anchor) assert.ok(next.every((coordinate,index)=>Math.abs(coordinate - anchor[index]) <= 1),name + ' shares the same anchor at ' + width);
      anchor = next;
      assert.deepEqual(await dock.boundingBox(),dockBox);
      assert.deepEqual(await add.boundingBox(),addBox);
      for (const locator of [page.locator('figure:not([hidden]) .guide-area'),page.locator('#canvas-product')]) {
        assert.equal(await locator.evaluate(el=>{
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x + box.width / 2,box.y + box.height / 2));
        }),true,name + ' leaves the shirt and product reachable at ' + width);
      }
    }
  }
});

test('Product, Design ideas and Preview cart dialogs open in the middle of the screen', async t => {
  for (const [width,height] of [[1440,900],[320,568]]) {
    const page = await open(t,{width,height});
    const entries = [
      [page.locator('#canvas-product'),'Product','Done'],
      [page.getByRole('button',{name:'Design ideas'}),'Design ideas','Done'],
      [page.getByRole('link',{name:/^Preview cart/}),'Preview cart','Continue editing']
    ];
    for (const [opener,name,closer] of entries) {
      await opener.click();
      const dialog = page.getByRole('dialog',{name,exact:true});
      const box = await dialog.boundingBox();
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) <= 1,name + ' centers horizontally at ' + width);
      assert.ok(Math.abs(box.y + box.height / 2 - height / 2) <= 1,name + ' centers vertically at ' + width);
      assert.ok(box.height < height,name + ' keeps an inset around the popup');
      await dialog.getByRole('button',{name:closer,exact:true}).click();
      assert.equal(await opener.evaluate(el=>el===document.activeElement),true,name + ' returns focus');
    }
  }
});

test('artwork can cross the print edge and the cropped portion can be dragged back', async t => {
  const page = await open(t,{width:1440,height:900});
  const area = page.locator('figure:not([hidden]) .guide-area');
  const box = await area.boundingBox();
  const artwork = area.locator('.print[data-art="bp"]');
  const center = async () => (await artwork.boundingBox()).x + (await artwork.boundingBox()).width / 2;
  const drag = async (from, to) => {
    await page.mouse.move(from,box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(to,box.y + box.height / 2,{steps:8});
    await page.mouse.up();
  };
  await drag(await center(),box.x + box.width * 1.12);
  assert.ok(await center() > box.x + box.width,'the center can travel past the outer guide');
  assert.equal(await artwork.evaluate(mark => {
    const box = mark.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2,box.y + box.height / 2) === mark;
  }),false,'the off-guide portion is excluded from the print');
  const ghost = area.locator('.layer-ghost');
  assert.equal(await ghost.isVisible(),true);
  await drag(await center(),box.x + box.width * .68);
  assert.ok(await center() < box.x + box.width,'the ghost can be grabbed outside the print guide');
  await page.getByRole('button',{name:'Undo · Back',exact:true}).click();
  assert.ok(await center() > box.x + box.width,'Undo restores an off-guide placement');
});

test('rotation applies to the selected piece and is saved separately in each preview receipt', async t => {
  const page = await open(t,{width:390,height:844});
  const dock = page.getByRole('group',{name:'Editing dock'});
  await selectAdjustment(page,'Size');
  const angle = controls(page).getByRole('slider',{name:'Artwork rotation'});
  assert.equal(await angle.isVisible(),true,'rotation is available on the phone');
  assert.equal(await angle.inputValue(),'0');
  await controls(page).getByRole('button',{name:'Rotate clockwise 15 degrees'}).tap();
  await angle.press('ArrowRight');
  assert.equal(await angle.inputValue(),'16');
  const artwork = page.locator('figure:not([hidden]) .print[data-art="bp"]');
  const rotation = () => artwork.evaluate(mark =>
    Math.round(Math.asin(new DOMMatrix(getComputedStyle(mark).transform).b) * 180 / Math.PI));
  assert.equal(await rotation(),16);
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  await controls(page).getByRole('button',{name:'Reset rotation'}).tap();
  assert.equal(await rotation(),0);
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  await page.getByRole('link',{name:'Preview cart 2'}).tap();
  const receipts = page.getByRole('dialog',{name:'Preview cart'}).locator('.cart-receipt');
  for (const details of await receipts.getByText('Placement details',{exact:true}).all()) await details.click();
  assert.match(await receipts.first().innerText(),/Rotation 16°/);
  assert.doesNotMatch(await receipts.last().innerText(),/Rotation 16°/);
});

test('a rotated layer can be dragged past the guide and recovered by touch', async t => {
  const page = await open(t,{width:320,height:568});
  const edit = page.getByRole('button',{name:'Edit',exact:true});
  await selectAdjustment(page,'Size');
  const turn = controls(page).getByRole('button',{name:'Rotate clockwise 15 degrees'});
  assert.equal(await turn.evaluate(button => {
    const {x,y,width,height} = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(x + width / 2,y + height / 2));
  }),true,'rotation is tappable without scrolling the menu');
  await turn.tap();
  await edit.tap();
  const area = page.locator('figure:not([hidden]) .guide-area');
  const box = await area.boundingBox();
  const areaCenter = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const x = portion => box.x + box.width * portion; let stamp = Date.now() / 1000;
  async function touchDrag(from, to) {
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x(from),y:areaCenter}],timestamp:stamp});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x(to),y:areaCenter}],timestamp:stamp+.1});
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[],timestamp:stamp+.2}); stamp += 1;
  }
  const current = () => page.evaluate(() => positions(state).find(print => print.label === 'Back').geometry);
  await touchDrag(.5,1.12);
  assert.ok((await current()).x > 100);
  assert.equal((await current()).rotation,15);
  await touchDrag(1.12,.67);
  assert.ok((await current()).x < 100);
  const undo = page.getByRole('button',{name:'Undo · Back',exact:true});
  assert.equal(await undo.evaluate(el => { const r=el.getBoundingClientRect(); return !el.disabled && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }),true);
  const undoBox = await undo.boundingBox();
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:undoBox.x+undoBox.width/2,y:undoBox.y+undoBox.height/2}],timestamp:stamp});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[],timestamp:stamp+.1});
  assert.ok((await current()).x > 100);
});

test('rotated artwork obeys the selected row and keeps its angle through grid changes', async t => {
  const page = await open(t,{width:1440,height:900});
  const toggle = name => ['Size','Align'].includes(name) ? selectAdjustment(page,name) : page.getByRole('button',{name,exact:true}).click();
  await toggle('Grid');
  await toggle('2 × 2');
  await page.getByLabel('Grid cell').selectOption('0:0');
  await toggle('Align');
  await toggle('Center');
  await toggle('Middle');
  await toggle('Size');
  await controls(page).getByRole('button',{name:'Rotate clockwise 15 degrees'}).click();
  await toggle('Grid');
  const bleed = page.getByRole('checkbox',{name:'Allow artwork to bleed'});
  await bleed.uncheck();
  const mark = page.locator('figure:not([hidden]) .print[data-art="bp"]');
  const occupies = (x,y) => mark.evaluate((element,[x,y]) => {
    const area = element.parentElement.getBoundingClientRect();
    return document.elementFromPoint(area.x + x * area.width,area.y + y * area.height) === element;
  },[x,y]);
  assert.equal(await occupies(.46,.25),true);
  assert.equal(await occupies(.54,.25),false,'the visible ink stops at the unrotated cell edge');
  await toggle('1 × 1');
  assert.equal(await occupies(.54,.25),false,'changing the grid retains row clipping');
  await toggle('2 × 2');
  await bleed.check();
  assert.equal(await occupies(.54,.25),true,'enabling bleed restores the cropped cell portion');
  await toggle('Size');
  assert.equal(await controls(page).getByRole('slider',{name:'Artwork rotation'}).inputValue(),'15');
  await page.getByRole('button',{name:'Undo · Back',exact:true}).click();
  assert.equal(await controls(page).getByRole('slider',{name:'Artwork rotation'}).inputValue(),'0');
});

test('Edit exposes layer opacity and the top portrait paints normally', async t => {
  const page = await open(t,{width:1440,height:900});
  const dock = page.getByRole('group',{name:'Editing dock'});
  for (const key of ['bryan-portrait','over-the-shoulder']) {
    await dock.getByRole('button',{name:'Artwork',exact:true}).click();
    const library = page.getByRole('region',{name:'Artwork',exact:true});
    await library.locator('[data-artwork='+key+']').click();
    await library.getByRole('button',{name:'Add artwork',exact:true}).click();
  }
  await dock.getByRole('button',{name:'Layers',exact:true}).click();
  const top = page.locator('figure:not([hidden]) .print[data-art="over-the-shoulder"]');
  const index = () => top.evaluate(node => Array.from(node.parentElement.querySelectorAll('.print')).indexOf(node));
  assert.equal(await index(),2);
  assert.equal(await top.evaluate(node=>getComputedStyle(node).mixBlendMode),'normal');
  await page.getByRole('region',{name:'Layers',exact:true}).getByRole('button',{name:'Down',exact:true}).click();
  assert.equal(await index(),1);
  await dock.getByRole('button',{name:'Edit',exact:true}).click();
  const panel = page.getByRole('region',{name:'Edit artwork'});
  const opacity = panel.getByRole('slider',{name:'Artwork opacity'});
  assert.equal(await opacity.inputValue(),'100');
  await opacity.fill('40');
  assert.equal(await top.evaluate(node=>getComputedStyle(node).opacity),'0.4');
  await page.getByRole('button',{name:'Add to preview cart'}).click();
  await page.getByRole('button',{name:'Undo · Back',exact:true}).click();
  assert.equal(await opacity.inputValue(),'100');
  await page.getByRole('link',{name:'Preview cart 1'}).click();
  const cart = page.getByRole('dialog',{name:'Preview cart'});
  await cart.getByText('Placement details',{exact:true}).click();
  assert.match(await cart.innerText(),/Over the Shoulder[^\n]*[\s\S]*Opacity 40%/);
});

test('the flat dock and Layers popout leave the garment in the same spot', async t => {
  for (const [width,height] of [[1440,900],[390,844],[320,568]]) {
    const page = await open(t,{width,height});
    const dock = page.getByRole('group',{name:'Editing dock'});
    const garment = page.locator('figure:not([hidden]) .guide-scene');
    const position = await garment.boundingBox();
    await dock.getByRole('button',{name:'Layers',exact:true}).click();
    assert.deepEqual(await garment.boundingBox(),position,'opening Layers preserves the garment position and scale');
    assert.equal(await page.getByRole('region',{name:'Layers',exact:true}).isVisible(),true);
    const labels = await dock.getByRole('button').allTextContents();
    assert.deepEqual(labels,['Artwork','Grid','Layers','Edit']);
    assert.equal(await dock.getByRole('button').evaluateAll(buttons => buttons.every(button => {
      const css = getComputedStyle(button);
      return css.borderRightWidth === '0px' && css.borderRadius === '0px';
    })),true);
    await dock.getByRole('button',{name:'Edit',exact:true}).click();
    const context = page.getByRole('region',{name:'Edit artwork'});
    for (const label of ['Move','Size','Align']) {
      await context.getByRole('button',{name:label,exact:true}).click();
      assert.equal(await context.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');
    }
    assert.deepEqual(await garment.boundingBox(),position);
  }
});

test('holding artwork first still lets a phone drag it', async t => {
  const page = await open(t, { width: 390, height: 844 });
  const mark = page.locator('figure:not([hidden]) .guide-area .print[data-art="bp"]');
  await mark.waitFor();
  const { x, y, width, height } = await mark.boundingBox();
  const start = { x: Math.round(x + width * .4), y: Math.round(y + height * .4) };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const position = () => mark.evaluate(node => parseFloat(node.style.getPropertyValue('--x')));
  const before = await position();
  await touch('touchStart', [start]);
  await page.waitForTimeout(650); // Let a phone recognize the hold before moving.
  assert.equal(await mark.evaluate(node => node.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true
  }))), false, 'the browser context action is canceled on the placed artwork');
  await touch('touchMove', [{ x: start.x + 32, y: start.y + 10 }]);
  await touch('touchEnd');
  assert.ok(await position() > before + 5, 'the artwork moves after the hold');
});

test('artwork controls suppress selection and callouts while Artwork search remains editable', async t => {
  const page = await open(t, { width: 390, height: 844 });
  const nativeInteraction = node => ({
    selection: getComputedStyle(node).userSelect,
    menu: node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  });
  await page.getByRole('button', { name: 'Artwork', exact: true }).tap();
  const tile = page.locator('#canvas-art-gallery [data-artwork="bp"]');
  assert.deepEqual(await tile.locator('img').evaluate(nativeInteraction), { selection: 'none', menu: false });
  assert.deepEqual(await tile.locator('span').first().evaluate(nativeInteraction), { selection: 'none', menu: false });
  const search = page.getByRole('searchbox', { name: 'Search artwork' });
  assert.deepEqual(await search.evaluate(nativeInteraction), { selection: 'auto', menu: true });
  await search.fill('BP');
  await tile.tap();
  assert.equal(await tile.getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Layers', exact: true }).tap();
  const layer = page.getByRole('button', { name: 'Select BP, layer 1' });
  assert.deepEqual(await layer.locator('img').evaluate(nativeInteraction), { selection: 'none', menu: false });
});
