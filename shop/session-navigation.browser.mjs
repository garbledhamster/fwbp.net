import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root=path.resolve(process.env.SHOP_FIXTURE_ROOT ?? 'shop/storefront');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
test.after(()=>browser.close());
async function open(t){
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}); t.after(()=>page.close());
 page.setDefaultTimeout(5000);
 await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.hostname!=='shop.test')return route.abort();const name=url.pathname==='/customizer'?'customizer.html':url.pathname.slice(1)||'index.html';const f=path.resolve(root,name);if(!f.startsWith(root+path.sep))return route.abort();try{return route.fulfill({body:fs.readFileSync(f),contentType:mime[path.extname(f)]||'application/octet-stream',headers:{'Content-Security-Policy':"frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}});}catch{return route.fulfill({status:404,body:''});}});
 await page.goto('https://shop.test/customizer.html?design=walleye-catch');return page;
}
test('cart survives shelf and Back navigation but reload clears it',async t=>{
 const page=await open(t);
 await page.locator('#add').click();
 await page.locator('.canvas-brand').click();
 assert.equal(await page.locator('#customizer').evaluate(node=>node.inert),true);
 await page.keyboard.press('Tab');
 assert.ok(await page.evaluate(()=>document.querySelector('#session-shelf').contains(document.activeElement)));
 assert.equal(await page.locator('iframe').count(),0);
 if(process.env.SHOP_EVIDENCE_DIR) await page.screenshot({path:path.join(process.env.SHOP_EVIDENCE_DIR,'shelf-phone.png')});
 const shelf=async name => {
   const scope=await page.locator('#session-shelf').count() ? page.locator('#session-shelf') : page;
   await scope.getByRole('link',{name,exact:true}).click();
 };
 const expected = [...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/customizer\.html\?design=([a-z0-9-]+)/g)].map(m=>m[1]);
 assert.deepEqual(await page.locator('#session-shelf a.design-card').evaluateAll(nodes=>nodes.map(a=>new URL(a.href).searchParams.get('design'))),expected);
 await shelf('BP');
 assert.equal(await page.locator('#customizer').evaluate(node=>node.inert),false);
 assert.equal(await page.locator('#cart-count').innerText(),'1');
 await page.locator('#add').click();
 await page.locator('.cart-toggle').click();
 assert.equal(await page.locator('.cart-receipt').count(),2);
 assert.match(await page.locator('.cart-receipt').first().innerText(),/Walleye Catch/);
 assert.match(await page.locator('.cart-receipt').last().innerText(),/BP/);
 const first=page.locator('.cart-receipt').first();
 await first.getByRole('button',{name:/Increase quantity/}).click();
 assert.equal(await page.locator('#cart-count').innerText(),'3');
 await first.getByRole('button',{name:/Edit design/}).click();
 await page.getByRole('button',{name:'Save to preview cart'}).click();
 assert.equal(await page.locator('.cart-receipt').count(),2);
 await page.locator('.cart-receipt').last().getByRole('button',{name:/Remove /}).click();
 assert.equal(await page.locator('#cart-count').innerText(),'2');
 await page.getByRole('button',{name:'Continue editing'}).click();
 await page.goBack();
 await shelf('FWBP');
 assert.equal(await page.locator('#cart-count').innerText(),'2');
 assert.deepEqual(await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage}})),{local:{},session:{}});
 await page.reload();
 assert.equal(await page.locator('#cart-count').innerText(),'0');
});
test('Back, Forward, branching and reload preserve the right navigation',async t=>{
 const page=await open(t);
 await page.locator('#add').click();
 await page.goBack();
 const shelf=page.locator('#session-shelf');
 await shelf.getByRole('link',{name:'BP',exact:true}).click();
 await page.locator('#add').click();
 await page.goBack();
 await page.goForward();
 assert.equal(await page.locator('#cart-count').innerText(),'2');
 assert.match(await page.evaluate(()=>positions(state).map(p=>p.art).join(' ')),/bp/);
 await page.goBack();
 await shelf.getByRole('link',{name:'FWBP',exact:true}).click();
 assert.equal(await page.locator('#cart-count').innerText(),'2');
 assert.match(await page.evaluate(()=>positions(state).map(p=>p.art).join(' ')),/fwbp/);
 assert.equal(await page.goForward(),null);
 await page.reload();
 assert.equal(await page.locator('#cart-count').innerText(),'0');
 await page.goBack();
 await page.getByRole('link',{name:'BP',exact:true}).waitFor();
 assert.equal(await page.locator('#customizer').count(),0);
});
test('landscape Artwork close and Fishing have distinct hit targets',async t=>{
 const page=await open(t); await page.setViewportSize({width:844,height:390});
 await page.locator('#canvas-add-art').click();
 const panel=page.getByRole('region',{name:'Artwork',exact:true});
 const fishing=panel.getByRole('button',{name:'Fishing',exact:true});
 const close=panel.getByRole('button',{name:'Close Artwork'});
 const a=await close.boundingBox(), b=await fishing.boundingBox();
 assert.ok(a && b && (a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y));
 await fishing.tap(); assert.equal(await panel.isVisible(),true);
 if(process.env.SHOP_EVIDENCE_DIR) await page.screenshot({path:path.join(process.env.SHOP_EVIDENCE_DIR,'artwork-landscape.png')});
 await close.tap(); assert.equal(await panel.isVisible(),false);
 assert.equal(await page.locator('#customizer').isVisible(),true);
 await page.locator('#canvas-add-art').tap();
 await close.tap(); assert.equal(await panel.isVisible(),false);
});


test('clean public editor path retains cart through the shelf',async t=>{
 const page=await open(t); await page.goto('https://shop.test/customizer?design=walleye-catch');
 await page.locator('#add').click(); await page.locator('.canvas-brand').click();
 await page.locator('#session-shelf').getByRole('link',{name:'BP',exact:true}).click();
 assert.equal(await page.locator('#cart-count').innerText(),'1');
 await page.locator('#add').click(); await page.goBack();
 assert.equal(await page.locator('#session-shelf').isVisible(),true);
 await page.goForward(); assert.equal(await page.locator('#cart-count').innerText(),'2');
});

test('product dialog Merch returns to shelf with cart and focus',async t=>{
 const page=await open(t); await page.locator('#add').click();
 await page.locator('.cart-toggle').click(); await page.getByRole('button',{name:'Continue editing'}).click();
 await page.locator('#canvas-product').click();
 await page.locator('.canvas-shop-links').getByRole('link',{name:'Merch'}).click();
 const shelf=page.locator('#session-shelf');
 assert.equal(await page.locator('#canvas-product-dialog').evaluate(d=>d.open),false);
 assert.equal(await shelf.isVisible(),true);
 assert.equal(await shelf.getByRole('button',{name:'Return to editor'}).evaluate(e=>document.activeElement===e),true);
 await shelf.getByRole('link',{name:'BP',exact:true}).click();
 await page.locator('#add').click(); await page.locator('.cart-toggle').click();
 assert.equal(await page.locator('.cart-receipt').count(),2);
 assert.match(await page.locator('.cart-receipt').first().innerText(),/Walleye Catch/);
 assert.match(await page.locator('.cart-receipt').last().innerText(),/BP/);
 await page.getByRole('button',{name:'Continue editing'}).click();
 await page.goBack();
 assert.equal(await shelf.isVisible(),true);
 assert.equal(await shelf.getByRole('button',{name:'Return to editor'}).evaluate(e=>document.activeElement===e),true);
});
test('FAQ requires a clear choice before discarding a cart',async t=>{
 const page=await open(t); await page.locator('#add').click(); await page.locator('#canvas-product').click();
 const faq=page.locator('.canvas-shop-links').getByRole('link',{name:'FAQ'}); await faq.click();
 const prompt=page.getByRole('dialog',{name:'Leave preview cart?'});
 assert.equal(await prompt.isVisible(),true);
 if(process.env.SHOP_EVIDENCE_DIR) await page.screenshot({path:path.join(process.env.SHOP_EVIDENCE_DIR,'faq-confirm-phone.png')});
 assert.match(await prompt.innerText(),/cart.*cleared/i);
 await prompt.getByRole('button',{name:'Stay'}).click();
 assert.equal(await page.locator('#cart-count').innerText(),'1');
 assert.equal(await faq.evaluate(e=>document.activeElement===e),true);
 await faq.click(); await page.keyboard.press('Escape');
 assert.equal(await page.locator('#cart-count').innerText(),'1');
 assert.equal(await faq.evaluate(e=>document.activeElement===e),true);
 await faq.click(); await prompt.getByRole('button',{name:'Leave and discard cart'}).click();
 await page.waitForURL('**/index.html#faq');
 assert.equal(await page.locator('#customizer').count(),0);
});

test('immediate Back after cart close remains stable over ten independent sessions',async t=>{
 for(let i=0;i<10;i++){
  const page=await open(t); await page.locator('#add').click();
  await page.locator('.cart-toggle').click(); await page.getByRole('button',{name:'Continue editing'}).click();
  await page.locator('#canvas-product').click();
  await page.locator('.canvas-shop-links').getByRole('link',{name:'FAQ'}).click();
  await page.getByRole('dialog',{name:'Leave preview cart?'}).getByRole('button',{name:'Stay'}).click();
  await page.locator('.canvas-shop-links').getByRole('link',{name:'Merch'}).click();
  const shelf=page.locator('#session-shelf'); await shelf.getByRole('link',{name:'BP',exact:true}).click();
  await page.locator('#add').click(); const length=await page.evaluate(()=>history.length);
  for(let n=0;n<2;n++){await page.locator('.cart-toggle').click(); await page.getByRole('button',{name:'Continue editing'}).click();}
  assert.equal(await page.evaluate(()=>history.length),length);
  await page.goBack(); await shelf.waitFor({state:'visible'});
  assert.equal(await page.locator('#cart-count').innerText(),'2');
  await page.goForward(); assert.equal(await page.locator('#cart-count').innerText(),'2');
  await page.close();
 }
});
