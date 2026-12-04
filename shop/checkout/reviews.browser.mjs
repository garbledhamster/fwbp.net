import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {buildAssets} from './build-assets.mjs';
import {createStage} from './stage.mjs';

test('private stage review journey and actionable reply link',async t=>{
 const sql=new DatabaseSync(':memory:');for(const file of ['001-checkout.sql','002-fulfillment.sql','004-reviews.sql','006-review-notices.sql'])sql.exec(readFileSync(new URL(file,import.meta.url),'utf8'));t.after(()=>sql.close());
 const db={prepare(q){return {bind(...v){const s=sql.prepare(q);return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)}),run:async()=>({meta:{changes:Number(s.run(...v).changes)}})}}}},async batch(stmts){sql.exec('BEGIN');try{const rows=[];for(const s of stmts)rows.push(await s.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('order-fixture',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 const output=mkdtempSync(join(tmpdir(),'reviews-browser-'));t.after(()=>rmSync(output,{recursive:true,force:true}));await buildAssets(output);
 const messages=[],ops='operator-fixture-key-over-32-characters',password='private-stage-password-over-32-characters';
 const env={CHECKOUT_DB:db,OPERATIONS_TOKEN:ops,STAGE_ACCESS_PASSWORD:password,REVIEWS_ENABLED:'true',REVIEWS_PUBLIC_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough',ASSETS:{async fetch(request){const p=new URL(request.url).pathname;try{return new Response(readFileSync(join(output,p)),{headers:{'content-type':({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(p)]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}}}};
 const stage=createStage({sendReviewMail:async msg=>messages.push(msg)});const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');const browser=await playwright.chromium.launch({executablePath:process.env.CHROME_PATH});t.after(()=>browser.close());
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});const page=await context.newPage();page.setDefaultTimeout(6000);
  await page.route('https://stage.test/**',async route=>{const input=route.request();const headers={...input.headers()};if(!new URL(input.url()).pathname.startsWith('/private/reviews/'))headers.authorization='Basic '+btoa('merch:'+password);const request=new Request(input.url(),{method:input.method(),headers,...(input.postData()?{body:input.postData()}: {})});const response=await stage.fetch(request,env,{});await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});});
  await page.goto('https://stage.test/review-operations.html');await page.locator('[name=key]').fill(ops);await page.getByRole('button',{name:'Open queue'}).click();
  await page.locator('#delivery [name=orderRef]').fill('order-fixture');await page.locator('#delivery [name=reason]').fill('Carrier confirmation');await page.getByRole('button',{name:'Save delivery'}).click();await page.getByText('Delivery saved.').waitFor();
  await page.locator('#issue [name=orderRef]').fill('order-fixture');await page.locator('#issue [name=email]').fill('buyer@example.test');await page.getByRole('button',{name:'Create review link'}).click();await page.getByText('Link created.').waitFor();const buyerLink=await page.locator('#link a').getAttribute('href');
  await page.goto(buyerLink);await page.locator('[name=displayName]').fill('Angler');await page.locator('[name=rating]').selectOption('5');await page.locator('#review-form textarea').fill('Nice shirt');await page.getByRole('button',{name:'Save review'}).click();await page.getByText('Saved for review.').waitFor();assert.equal(new URL(page.url()).hash,'');
  const review=sql.prepare('SELECT id FROM reviews').get();const moderate=await stage.fetch(new Request(`https://stage.test/private/reviews/${review.id}/moderate`,{method:'POST',headers:{authorization:'Bearer '+ops},body:JSON.stringify({state:'approved',reason:'Reviewed'})}),env,{});assert.equal(moderate.status,200);
  const reply=await stage.fetch(new Request(`https://stage.test/private/reviews/${review.id}/reply`,{method:'POST',headers:{authorization:'Bearer '+ops},body:JSON.stringify({body:'Thanks'})}),env,{});assert.equal(reply.status,201);
  const notice=sql.prepare("SELECT id FROM review_notifications WHERE kind='reply' ORDER BY rowid DESC LIMIT 1").get();const sent=await stage.fetch(new Request(`https://stage.test/private/reviews/notifications/${notice.id}/retry`,{method:'POST',headers:{authorization:'Bearer '+ops},body:'{}'}),env,{});assert.equal(sent.status,200);
  await page.goto(messages.at(-1).threadUrl);await page.getByText('Your review').waitFor();await page.getByText('Shop: Thanks').first().waitFor();assert.equal(new URL(page.url()).hash,'');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.goto('https://stage.test/review-operations.html');await page.locator('[name=key]').fill(ops);await page.getByRole('button',{name:'Open queue'}).click();await page.getByRole('button',{name:'Show audit'}).click();await page.getByText(/approved · Reviewed/).waitFor();
  await context.close();
  // Reset the fixture so the second viewport exercises the same complete journey.
  sql.exec('DELETE FROM review_notifications; DELETE FROM review_audit; DELETE FROM review_replies; DELETE FROM reviews; DELETE FROM review_capabilities; DELETE FROM review_recipients; DELETE FROM review_preferences; DELETE FROM review_delivery; DELETE FROM review_rate_limits;');
 }
});
