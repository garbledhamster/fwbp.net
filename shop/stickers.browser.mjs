import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,extname} from 'node:path';
import test from 'node:test';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root=fileURLToPath(new URL('./storefront/',import.meta.url));
const server=createServer(async(req,res)=>{try {let path=new URL(req.url,'http://localhost').pathname;if(path==='/')path='/index.html';if(path==='/stickers')path='/stickers.html';const bytes=await readFile(join(root,path));res.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'})[extname(path)]??'application/octet-stream');res.end(bytes);}catch{res.writeHead(404).end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
test.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
test('released sticker preview and consistent spoon entries remain available',async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
 const base=`http://127.0.0.1:${server.address().port}`;await page.goto(base);
 if(process.env.COUNTER_EVIDENCE_DIR) await page.screenshot({path:join(process.env.COUNTER_EVIDENCE_DIR,'shelf-390.png'),fullPage:true});
 for(const [id,name] of [['sunburst-spoon-v1','Sunburst Spoon'],['river-stripe-spoon-v1','River Stripe Spoon']]) {
   const card=page.getByRole('link',{name,exact:true});assert.equal(await card.count(),1);
   const asset=await card.locator('img').getAttribute('src');await card.click();await page.waitForURL(/customizer/);
   assert.equal(await page.evaluate(id=>artwork[id].src,id),asset);await page.goBack();
 }
 await page.getByRole('link',{name:'Stickers',exact:true}).click();assert.match(page.url(),/\/stickers$/);
 assert.match(await page.locator('.ordering-status').innerText(),/Ordering is closed/);
 for(const design of ['first-ice','walleye-water','jig-box']) for(const size of ['3','4','5.5']) {
   await page.locator(`#sticker-designs button[value="${design}"]`).click();await page.locator(`#sticker-sizes button[value="${size}"]`).click();
   for(const img of await page.locator('.sticker-photos img').all()) assert.equal(await img.evaluate(async e=>{await e.decode();return e.naturalWidth>0;}),true);
   assert.match(await page.locator('#download-ruler').getAttribute('href'),new RegExp(`${design}-${size.replace('.','p')}\\.png$`));
   if(process.env.COUNTER_EVIDENCE_DIR) await page.screenshot({path:join(process.env.COUNTER_EVIDENCE_DIR,`${design}-${size.replace('.','p')}.png`),fullPage:true});
 }
});
