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
console.log('PASS rectangular selection, complete T, back view and linked design restore');} finally{await browser.close();server.close();await rm(dir,{recursive:true,force:true});}
