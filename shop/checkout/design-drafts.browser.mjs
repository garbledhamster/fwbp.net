import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import assert from 'node:assert/strict';
import {buildAssets} from './build-assets.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir=await mkdtemp(join(tmpdir(),'draft-test-')); await buildAssets(dir,{ownerPilot:true});
let submitted; let artRequests=0;
const server=createServer(async(req,res)=>{ if(req.url.startsWith('/api/customer-art/uploads/')){artRequests++; res.writeHead(200,{'content-type':'image/png'});res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=','base64'));return;} if(req.url==='/api/design-reviews'){let raw='';for await(const chunk of req)raw+=chunk;submitted=JSON.parse(raw);res.writeHead(201,{'content-type':'application/json'});res.end(JSON.stringify({id:submitted.id,status:'submitted'}));return;} try{const file=join(dir,new URL(req.url,'http://localhost').pathname);const data=await readFile(file);res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}}); await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try {const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/customizer.html`);
await page.evaluate(()=>{const blob=new Blob([new Uint8Array([1])],{type:'image/png'});window.TacklePrivateArtwork.add('upload:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',{src:URL.createObjectURL(blob),label:'My design',width:400,height:500});});
await page.locator('.design-drafts summary').click();await page.locator('.design-drafts input').fill('Upload fixture');await page.getByRole('button',{name:'Save current design'}).click();await page.waitForFunction(()=>document.querySelector('.design-drafts [role=status]').textContent.includes('saved in this browser'));assert.equal(artRequests,1);
const expected=await page.evaluate(()=>JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v));await page.reload();await page.locator('.design-drafts summary').click();await page.getByRole('button',{name:'Open Upload fixture'}).click();await page.waitForFunction(()=>document.querySelector('.design-drafts [role=status]').textContent.includes('opened'));const actual=await page.evaluate(()=>JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v));assert.equal(actual,expected);assert.equal(artRequests,1,'opening must not fetch or upload');assert.ok(await page.evaluate(()=>artwork['upload:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'].src.startsWith('blob:')));await page.getByRole('button',{name:'Submit Upload fixture for review'}).click();await page.waitForFunction(()=>document.querySelector('.design-drafts [role=status]').textContent.includes('was submitted'));assert.equal(artRequests,2);assert.ok(submitted.line.prints.some(p=>p.art==='upload:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'||p.layers?.some(l=>l.art==='upload:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')));console.log('PASS sanitized upload stored, exact reload restored locally, review checked source');

const draftStorageKey='fwbp-design-drafts-v2';
const savedDrafts=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),draftStorageKey);
assert.equal(savedDrafts[0].version,2);
await page.evaluate(key=>{
  const drafts=JSON.parse(localStorage.getItem(key));
  delete drafts[0].version;
  localStorage.setItem('fwbp-design-drafts-v1',JSON.stringify(drafts));
  localStorage.removeItem(key);
},draftStorageKey);
await page.reload();
await page.locator('.design-drafts summary').click();
await page.getByRole('button',{name:'Open Upload fixture'}).click();
await page.getByText('Upload fixture opened. Save it again after making changes.').waitFor();
assert.equal(await page.evaluate(()=>JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v)),expected);

await page.evaluate(key=>{
  window.setItemBeforeDraftFailure=Storage.prototype.setItem;
  Storage.prototype.setItem=function(name,value){
    if(this===localStorage && name===key) throw new DOMException('Test full storage','QuotaExceededError');
    return window.setItemBeforeDraftFailure.call(this,name,value);
  };
},draftStorageKey);
await page.locator('.design-drafts input').fill('Retry fixture');
await page.getByRole('button',{name:'Save current design'}).click();
await page.getByText('Could not save: Test full storage').waitFor();
assert.equal(await page.evaluate(()=>JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v)),expected);
assert.equal(await page.getByRole('button',{name:'Open Retry fixture'}).count(),0);
await page.evaluate(()=>{Storage.prototype.setItem=window.setItemBeforeDraftFailure;});
await page.getByRole('button',{name:'Save current design'}).click();
await page.getByText('Retry fixture saved in this browser.').waitFor();
assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).find(x=>x.name==='Retry fixture').version,draftStorageKey),2);
console.log('PASS unversioned draft opens, failed save keeps the workspace, and retry saves a versioned draft');

await page.getByRole('button',{name:'Add to preview cart'}).click();
await page.getByRole('link',{name:/Preview cart 1/}).click();
await page.locator('[data-cart-action="increase"]').click();
await page.reload();
await page.locator('#canvas-cart-dialog[open]').waitFor();
await page.waitForFunction(()=>document.querySelector('#cart-count').textContent==='2');
assert.equal(await page.locator('#cart li').count(),1);
assert.equal(await page.evaluate(()=>state.cart[0].quantity),2);
assert.equal(await page.evaluate(()=>artwork['upload:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'].src.startsWith('blob:')),true);
assert.equal(artRequests,2,'the workspace and cart restore uploaded artwork locally');
await page.locator('[data-cart-action="edit"]').click();
await page.getByRole('button',{name:'Save to preview cart'}).waitFor();
await page.reload();
await page.getByRole('button',{name:'Save to preview cart'}).waitFor();
await page.getByRole('button',{name:'Save to preview cart'}).click();
await page.locator('[data-cart-action="remove"]').click();
await page.reload();
assert.equal(await page.locator('#cart li').count(),0);
const expectedStock=await page.evaluate(()=>{
  run({type:'product',value:'sweatshirt'});
  run({type:'color',value:'Charcoal'});
  run({type:'size',value:'L'});
  run({type:'art',slot:'primary',value:'fwbp-dot-net-v1'});
  return JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v);
});
await page.reload();
await page.waitForFunction(()=>state.product==='sweatshirt');
const actualStock=await page.evaluate(()=>JSON.stringify(cartEditorSnapshot(),(_k,v)=>v instanceof Map?{merchMap:[...v]}:v));
assert.equal(actualStock,expectedStock,'an unnamed design survives an immediate refresh');
console.log('PASS current design, edit mode, uploaded cart item, quantity and removal survive refresh');
await page.getByRole('button',{name:'Continue editing'}).click();
await page.evaluate(()=>run({type:'art',slot:'secondary',value:'fwbp-dot-net-v1'}));
await page.locator('[data-side="Back"]').click();
const box = page.locator('#figures [data-placement="Back"] .layer-selection');
await box.waitFor();
await page.waitForFunction(()=>{
  const frame=document.querySelector('#figures [data-placement="Back"] .layer-selection');
  return frame.offsetHeight / frame.offsetWidth < .4;
});
const frame = await box.boundingBox();
assert.ok(frame.height / frame.width > .2,'the selection fits the wide logo');
const rightEdge=await page.evaluate(async()=>{
  const image=new Image();
  image.src=artwork['fwbp-dot-net-v1'].src;
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;
  canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
  let lastInk=0;
  for(let y=0;y<canvas.height;y++){
    for(let x=1990;x<canvas.width;x++){
      if(data[4*(y*canvas.width+x)+3]>64) lastInk=Math.max(x,lastInk);
    }
  }
  return canvas.width-lastInk-1;
});
assert.ok(rightEdge > 50 && rightEdge < 130,'the rightmost T has breathing room inside the exported mark');
await page.reload();
await page.locator('#figures [data-placement="Back"]:visible .layer-selection').waitFor();
await page.goto(page.url()+'?design=ice-jig-v1');
await page.evaluate(()=>run({type:'color',value:'White'}));
await page.evaluate(()=>run({type:'size',value:'L'}));
await page.reload();
await page.waitForFunction(()=>state.size==='L');
console.log('PASS rectangular selection, complete T, back view and linked design restore');
await page.goto(new URL('/customizer.html',page.url()).href);
const frontSide=page.locator('[data-side="Front"]');
if (await frontSide.getAttribute('aria-pressed') === 'false') await frontSide.click();
await page.getByRole('button',{name:'Add Artwork',exact:true}).click();
await page.getByRole('button',{name:'Shapes',exact:true}).click();
const gallery = page.getByRole('group',{name:'Available artwork'});
assert.deepEqual(await gallery.locator('button span:first-of-type').allTextContents(),
  ['Circle','Square','Oval','Diamond','Triangle','Half circle','Half-ring','Rectangle','Arrow','Paint splash','Border']);
await gallery.getByRole('button',{name:'Half-ring',exact:true}).click();
await page.locator('#canvas-art-controls').getByRole('button',{name:'Add artwork',exact:true}).click();
if (!await page.getByRole('region',{name:'Edit artwork'}).isVisible()) await page.locator('#canvas-edit-art').click();
const readLayer = () => page.evaluate(() => renderedLayers(positions(state)[0]).find(layer=>layer.art==='shape-half-ring-v1'));
const original = (await readLayer()).geometry;
await page.getByRole('slider',{name:'Artwork width'}).press('PageUp');
const wider = (await readLayer()).geometry;
assert.equal(wider.size,original.size+5);
assert.equal(wider.height,original.size);
await page.getByRole('slider',{name:'Artwork height'}).press('PageUp');
const stretched = (await readLayer()).geometry;
assert.equal(stretched.size,wider.size);
assert.equal(stretched.height,wider.height+5);
await page.getByLabel('Shape color').selectOption('Gold');
assert.equal((await readLayer()).ink,'Gold');
assert.equal(await page.getByRole('img',{name:'Gold Half-ring'}).evaluate(mark=>mark.style.getPropertyValue('--ink-color')),'#e6b94e');
await page.locator('.design-drafts summary').click();
await page.locator('.design-drafts input').fill('Shape fixture');
await page.getByRole('button',{name:'Save current design'}).click();
await page.getByText('Shape fixture saved in this browser.').waitFor();
await page.getByRole('button',{name:'Add to preview cart'}).click();
await page.reload();
assert.deepEqual((await readLayer()).geometry,stretched);
assert.equal(await page.evaluate(()=>state.cart[0].prints[0].layers?.find(p=>p.art==='shape-half-ring-v1')?.geometry.height
  ?? state.cart[0].prints[0].geometry.height),stretched.height);
await page.locator('.design-drafts summary').click();
const reviewButton = page.getByRole('button',{name:'Submit Shape fixture for review'});
await reviewButton.scrollIntoViewIfNeeded();
assert.equal(await reviewButton.evaluate(el => { const r=el.getBoundingClientRect(); return r.y>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }),true,'submit reachable at original viewport');
for (const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]) {
  await page.setViewportSize({width,height});
  const submit = page.getByRole('button',{name:'Submit Shape fixture for review'});
  await submit.scrollIntoViewIfNeeded();
  assert.equal(await submit.evaluate(el => { const r=el.getBoundingClientRect(); return r.y>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }),true,`submit reachable at ${width}x${height}`);
  await submit.focus();
  assert.equal(await submit.evaluate(el => document.activeElement===el),true,`submit focus at ${width}x${height}`);
  const close = page.getByRole('button',{name:'Close saved designs'});
  await close.focus();
  assert.equal(await close.evaluate(el=>{const r=el.getBoundingClientRect();return document.activeElement===el && r.y>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,`close control reachable at ${width}x${height}`);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await close.evaluate(el=>document.activeElement===el),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.design-drafts summary').evaluate(el=>document.activeElement===el),true);
  for (const selector of ['.design-drafts summary','.designer-print-proof button','#canvas-add-art','#canvas-view-grid','#canvas-view-layers','#canvas-edit-art','#canvas-product','#canvas-undo','.cart-toggle','[data-side="Front"]','[data-side="Back"]']) {
    assert.equal(await page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect();return r.y>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,`${selector} reachable at ${width}x${height}`);
  }
  if (process.env.DESIGN_EVIDENCE_DIR) await page.screenshot({path:join(process.env.DESIGN_EVIDENCE_DIR,`closed-${width}x${height}.png`)});
  await page.locator('.design-drafts summary').click();
  await submit.scrollIntoViewIfNeeded();
  await close.focus();
  let visited = 0;
  for (let i=0; i<30; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(()=>{const el=document.activeElement, scroller=document.querySelector('.design-drafts-scroll'); if (!scroller.contains(el)) return null; const r=el.getBoundingClientRect(), s=scroller.getBoundingClientRect(); return r.top>=s.top-1 && r.bottom<=s.bottom+1;});
    if (focused === null) break;
    assert.equal(focused,true,`tab focus is fully visible at ${width}x${height}`);
    visited++;
  }
  assert.ok(visited>=10,'the saved-design controls participate in tab order');
  await page.locator('.design-drafts-scroll button').last().focus();
  let reverseVisited = 0;
  for (let i=0; i<30; i++) {
    await page.keyboard.press('Shift+Tab');
    const focused = await page.evaluate(()=>{const el=document.activeElement, scroller=document.querySelector('.design-drafts-scroll'); if (!scroller.contains(el)) return null; const r=el.getBoundingClientRect(), s=scroller.getBoundingClientRect(); return r.top>=s.top-1 && r.bottom<=s.bottom+1;});
    if (focused === null) break;
    assert.equal(focused,true,`reverse tab focus is fully visible at ${width}x${height}`);
    reverseVisited++;
  }
  assert.ok(reverseVisited>=9,'saved-design controls participate in reverse tab order');
  await submit.focus();
  if (process.env.DESIGN_EVIDENCE_DIR) await page.screenshot({path:join(process.env.DESIGN_EVIDENCE_DIR,`drafts-${width}x${height}.png`)});
}
await page.getByRole('button',{name:'Submit Shape fixture for review'}).click();
await page.getByText('Shape fixture was submitted for review.').waitFor();
const reviewed = submitted.line.prints[0];
const reviewedShape = reviewed.layers?.find(p=>p.art==='shape-half-ring-v1') ?? reviewed;
assert.equal(reviewedShape.art,'shape-half-ring-v1');
assert.deepEqual(reviewedShape.geometry,stretched);
assert.equal(reviewedShape.ink,'Gold');
console.log('PASS all nine shapes, independent dimensions, shape color and local and review persistence');} finally{await browser.close();server.close();await rm(dir,{recursive:true,force:true});}
