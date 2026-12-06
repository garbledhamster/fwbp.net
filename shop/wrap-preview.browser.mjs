import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = fileURLToPath(new URL('.', import.meta.url));
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(root + 'storefront/customizer.html').href + '?design=bp');

  async function choose(product, model, size) {
    await page.locator('#canvas-product').click();
    await page.locator('#product-picker').selectOption(product);
    if (model) await page.locator('#model').selectOption(model);
    if (size) await page.locator('#size').selectOption(size);
    await page.locator('#canvas-product-dialog [data-close-dialog]').click();
  }

  await choose('mug','19');
  const spin = page.getByRole('button',{name:'Spin mug',exact:true});
  assert.equal(await spin.isVisible(), true, 'mug has a spin view');
  const flat = page.locator('[data-placement="Mug print"] .guide-area');
  assert.ok(await flat.evaluate(el=>el.offsetWidth > 2.2 * el.offsetHeight), 'the mug uses one wide, continuous print guide');
  await page.getByRole('button',{name:'Design ideas'}).click();
  await page.locator('#canvas-idea-list button').filter({hasText:'Ice Fishing Stories'}).click({timeout:1500});
  await page.getByRole('button',{name:'Close Layers'}).click();
  const mugBefore = await page.evaluate(()=>positions(state));
  assert.deepEqual(mugBefore[0].layers.map(layer=>layer.art),['on-the-jig','bp']);
  await spin.click();
  const model = page.getByRole('img',{name:'Rotating mug preview'});
  const angle = page.getByRole('slider',{name:'Mug rotation'});
  await model.waitFor();
  const frame = () => model.evaluate(canvas=>canvas.toDataURL());
  await page.waitForFunction(()=>document.querySelector('#mug-spin-canvas').dataset.ready === 'true');
  const first = await frame();
  await angle.focus();
  await angle.press('ArrowRight');
  assert.notEqual(await frame(), first, 'keyboard rotation redraws the mug');
  const beforeDrag = await angle.inputValue();
  const box = await model.boundingBox();
  await page.mouse.move(box.x + box.width * .38,box.y + box.height * .55);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .66,box.y + box.height * .55,{steps:4});
  await page.mouse.up();
  assert.notEqual(await angle.inputValue(), beforeDrag, 'a drag rotates the model');
  assert.ok(await page.locator('#add').isVisible());
  await page.getByRole('button',{name:'Edit wrap',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>positions(state)),mugBefore,'spin leaves all artwork intact');
  assert.ok(await flat.isVisible());
  await choose('mug','300','15 oz');
  assert.ok(await spin.isVisible());
  assert.match(await page.locator('[data-placement="Mug print"]').innerText(),/Wrap|Mug print/i);

  await choose('hat','206');
  const sides = page.getByRole('group',{name:'Print side'});
  assert.deepEqual(await sides.getByRole('button').allTextContents(),['Front','Left side','Right side','Back']);
  await sides.getByRole('button',{name:/^Left side/}).click();
  assert.equal(await page.locator('[data-placement="Left side"] .print').count(),0,'empty panel does not inherit front artwork');
  await page.locator('#canvas-add-art').click();
  await page.locator('#canvas-art-gallery button').filter({hasText:/^BP$/}).click();
  await page.locator('#canvas-art-controls').getByRole('button',{name:'Add artwork',exact:true}).click();
  await page.locator('#canvas-add-art').click();
  await page.getByLabel('Panel thread color').selectOption('Gold',{timeout:1500});
  await page.getByRole('button',{name:'Close Artwork'}).click();
  const left = await page.evaluate(()=>positions(state).find(print=>print.placement === 'left'));
  assert.equal(left.thread,'Gold');
  assert.notEqual(await page.evaluate(()=>positions(state)[0].thread),'Gold');
  assert.equal(left?.art,'bp');
  await sides.getByRole('button',{name:/^Right side/}).click();
  assert.equal(await page.evaluate(()=>positions(state).find(print=>print.placement === 'right').art),'');
  await choose('hat','100');
  assert.equal(await sides.isVisible(),false,'5-Panel Trucker remains front-only');
  await choose('hat','252');
  assert.equal(await sides.isVisible(),false,'Retro Trucker remains front-only');
  await choose('hat','99');
  assert.deepEqual(await sides.getByRole('button').allTextContents(),['Front','Left side','Right side','Back']);
  assert.equal(await page.evaluate(()=>positions(state).find(print=>print.placement === 'left').art),'','a different hat has its own side layers');
  await choose('hat','206');
  assert.deepEqual(await page.evaluate(()=>positions(state).find(print=>print.placement === 'left')),left);
  await page.locator('#add').click();
  assert.equal(await page.evaluate(()=>state.cart[0].prints.find(print=>print.placement === 'left').art),'bp');
  await page.getByRole('button',{name:'Design ideas'}).click();
  await page.locator('#canvas-idea-list button').filter({hasText:'Jigging Club'}).click();
  assert.equal(await page.evaluate(()=>positions(state).find(print=>print.placement === 'left').art),'jig');
  assert.equal(await page.evaluate(()=>state.cart[0].prints.find(print=>print.placement === 'left').thread),'Gold');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
