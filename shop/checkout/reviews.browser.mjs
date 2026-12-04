import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {buildAssets} from './build-assets.mjs';
import {createStage} from './stage.mjs';

async function scan(page, label) {
 if (!process.env.AXE_PATH) return;
 await page.addScriptTag({path:process.env.AXE_PATH});
 const results=await page.evaluate(()=>window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));
 assert.ok(results.passes.length>0, label+' must scan visible content');
 const failures=results.violations.map(({id,nodes})=>({id,elements:nodes.map(node=>node.target)}));
 assert.deepEqual(failures,[], label);
 console.log(label+': '+results.passes.length+' axe rules passed');
}

test('private stage review journey and actionable reply link',async t=>{
 const sql=new DatabaseSync(':memory:');for(const file of ['001-checkout.sql','002-fulfillment.sql','004-reviews.sql','006-review-notices.sql','009-review-mail-idempotency.sql'])sql.exec(readFileSync(new URL(file,import.meta.url),'utf8'));t.after(()=>sql.close());
 const db={prepare(q){return {bind(...v){const s=sql.prepare(q);return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)}),run:async()=>({meta:{changes:Number(s.run(...v).changes)}})}}}},async batch(stmts){sql.exec('BEGIN');try{const rows=[];for(const s of stmts)rows.push(await s.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('order-fixture',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 const output=mkdtempSync(join(tmpdir(),'reviews-browser-'));t.after(()=>rmSync(output,{recursive:true,force:true}));await buildAssets(output);
 const messages=[],ops='operator-fixture-key-over-32-characters',password='private-stage-password-over-32-characters';
 const env={CHECKOUT_DB:db,OPERATIONS_TOKEN:ops,STAGE_ACCESS_PASSWORD:password,REVIEWS_ENABLED:'true',REVIEWS_PUBLIC_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough',REVIEW_MAIL_FROM:'reviews@example.test',REVIEW_MAIL_TEST_RECIPIENT:'buyer@example.test',RESEND_API_KEY:'fixture-key',ASSETS:{async fetch(request){const p=new URL(request.url).pathname;try{return new Response(readFileSync(join(output,p)),{headers:{'content-type':({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(p)]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}}}};
 const stage=createStage({fetcher:async (url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.redirect,'error');
  const content=JSON.parse(options.body);
  messages.push({idempotencyKey:options.headers['Idempotency-Key'],...content});
  return Response.json({id:'accepted-fixture'});
 }});const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');const engine=process.env.REHEARSAL_BROWSER??'chromium';const browser=await playwright[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});t.after(()=>browser.close());
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});const page=await context.newPage();page.setDefaultTimeout(6000);
  await page.route('https://stage.test/**',async route=>{const input=route.request();const headers={...input.headers()};if(!new URL(input.url()).pathname.startsWith('/private/reviews/'))headers.authorization='Basic '+btoa('merch:'+password);const request=new Request(input.url(),{method:input.method(),headers,...(input.postData()?{body:input.postData()}: {})});const response=await stage.fetch(request,env,{});await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});});
  await page.goto('https://stage.test/review-operations.html');await page.locator('[name=key]').fill(ops);await page.keyboard.press('Enter');
  await page.getByText('Queue open.').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Delivery and review link');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.name),'orderRef');
  await page.locator('#delivery [name=orderRef]').fill('order-fixture');await page.locator('#delivery [name=reason]').fill('Carrier confirmation');await page.getByRole('button',{name:'Save delivery'}).click();await page.getByText('Delivery saved.').waitFor();
  await page.locator('#issue [name=orderRef]').fill('order-fixture');await page.locator('#issue [name=email]').fill('buyer@example.test');await page.getByRole('button',{name:'Create review link'}).click();await page.getByText('Link created.').waitFor();const buyerLink=await page.locator('#link a').getAttribute('href');
  await page.goto(buyerLink);await page.locator('[name=displayName]').fill('Angler');await page.locator('[name=rating]').selectOption('5');await page.locator('#review-form textarea').fill('Nice shirt');await page.getByRole('button',{name:'Save review'}).click();await page.getByText('Saved for review.').waitFor();assert.equal(new URL(page.url()).hash,'');
  const review=sql.prepare('SELECT id FROM reviews').get();
  await page.goto('https://stage.test/review-operations.html');await page.getByLabel('Operator key').fill(ops);await page.keyboard.press('Enter');
  const moderation=page.getByLabel('Moderation state',{exact:true});
  assert.equal(await moderation.inputValue(),'');
  assert.equal(await moderation.locator('option:checked').textContent(),'Pending · choose a decision');
  await page.getByLabel('Moderation reason',{exact:true}).fill('Reviewed');
  await moderation.selectOption('approved');
  const save=page.getByRole('button',{name:'Save moderation',exact:true});
  await save.focus();await page.keyboard.press('Enter');
  await page.getByText('Moderation saved.').waitFor();
  await page.getByLabel('Shop reply',{exact:true}).waitFor();
  assert.equal(await save.evaluate(button=>document.activeElement===button),true);
  await scan(page,`operator queue at ${viewport.width}px`);
  const reply=await stage.fetch(new Request(`https://stage.test/private/reviews/${review.id}/reply`,{method:'POST',headers:{authorization:'Bearer '+ops},body:JSON.stringify({body:'Thanks'})}),env,{});assert.equal(reply.status,201);
  await page.getByLabel('Shop reply',{exact:true}).fill('An unfinished staff reply');
  await page.getByLabel('Moderation reason',{exact:true}).fill('Repeated review of the same state');
  await save.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#reason-'+document.querySelector('button[id^=save-]').id.slice(5)).value==='');
  assert.equal(await page.getByLabel('Shop reply',{exact:true}).inputValue(),'An unfinished staff reply');
  const notice=sql.prepare("SELECT id FROM review_notifications WHERE kind='reply'").get();
  messages.length=0;
  const runSchedule=async (settings=env)=>{
   const work=[];
   stage.scheduled({},settings,{waitUntil(task){work.push(task);}});
   await Promise.all(work);
  };
  await runSchedule({...env,REVIEW_MAIL_ENABLED:'false'});
  assert.equal(messages.length,0);
  await runSchedule();
  await runSchedule();
  const replyMail=messages.filter(message=>message.idempotencyKey===notice.id);
  assert.equal(replyMail.length,1,'the scheduled sender delivers the reply exactly once');
  assert.deepEqual(replyMail[0].to,['buyer@example.test']);
  assert.equal(replyMail[0].from,'reviews@example.test');
  assert.equal(replyMail[0].subject,'A reply to your review');
  const links=replyMail[0].text.match(/https:\/\/\S+/g);
  assert.equal(links?.length,1);
  const threadUrl=new URL(links[0]);
  assert.equal(threadUrl.origin,'https://stage.test');
  assert.equal(threadUrl.pathname,'/reviews.html');
  await page.goto(threadUrl.href);await page.getByText('Your review').waitFor();await page.getByText('Shop: Thanks').first().waitFor();
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Your review');
  assert.equal(await page.locator('[id="review-'+review.id+'"]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await scan(page,`buyer notification thread at ${viewport.width}px`);
  const corrected=await stage.fetch(new Request('https://stage.test/private/reviews/delivery',{method:'POST',headers:{authorization:'Bearer '+ops},body:JSON.stringify({orderRef:'order-fixture',state:'corrected',reason:'Delivery corrected'})}),env,{});
  assert.equal(corrected.status,200);
  await page.goto(threadUrl.href);await page.getByText('Delivery needs review before you can post.').waitFor();
  assert.equal(await page.getByRole('button',{name:'Save review'}).isEnabled(),false);
  assert.equal(await page.getByRole('button',{name:'Send follow-up'}).isVisible(),false);
  await page.goto('https://stage.test/review-operations.html');await page.locator('[name=key]').fill(ops);await page.getByRole('button',{name:'Open queue'}).click();await page.getByRole('button',{name:'Show audit'}).click();await page.getByText(/approved · Reviewed/).waitFor();
  await context.close();
  // Reset the fixture so the second viewport exercises the same complete journey.
  sql.exec('DELETE FROM review_notifications; DELETE FROM review_audit; DELETE FROM review_replies; DELETE FROM reviews; DELETE FROM review_capabilities; DELETE FROM review_recipients; DELETE FROM review_preferences; DELETE FROM review_delivery; DELETE FROM review_rate_limits;');
 }
});
