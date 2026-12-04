import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {deliverPendingReviewNotices,handleReviews} from './reviews.mjs';
import {createStage} from './stage.mjs';

function db(t) {
 const sql=new DatabaseSync(':memory:');
 for(const file of ['001-checkout.sql','002-fulfillment.sql','004-reviews.sql','006-review-notices.sql','009-review-mail-idempotency.sql']) sql.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
 t.after(()=>sql.close());
 return {sql,prepare(q){return {bind(...a){const s=sql.prepare(q);return {first:async()=>s.get(...a),all:async()=>({results:s.all(...a)}),run:async()=>({meta:{changes:Number(s.run(...a).changes)}})}}}},batch:async(stmts)=>{sql.exec('BEGIN');try {const results=[];for(const s of stmts) results.push(await s.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const op='operator-token-which-is-over-32-characters';
const auth={authorization:`Bearer ${op}`,'content-type':'application/json'};
const req=(path,method='GET',body,headers={})=>new Request('https://stage.test'+path,{method,headers:{'content-type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
const call=(env,path,method,body,headers)=>handleReviews(req(path,method,body,headers),env);

test('Resend retries an identical request inside its window and holds expired notices',async t=>{
 const d=db(t), sent=[]; let mode='timeout';
 const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',
  REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough',
  REVIEW_MAIL_FROM:'reviews@example.test',REVIEW_MAIL_TEST_RECIPIENT:'buyer@example.test',RESEND_API_KEY:'fixture-key'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o','[{\"product\":\"tee\"}]',1,100,'usd','draft')").run();
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const {token}=await (await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'buyer@example.test'},auth)).json();
 const {id}=await (await call(env,'/api/reviews','POST',{rating:5,body:'Good',displayName:'A'},{authorization:`Bearer ${token}`})).json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth);
 const notice=d.sql.prepare('SELECT id FROM review_notifications').get();
 const fetcher=async (url,options)=>{sent.push({url,options});if(mode==='timeout')throw Error('timeout');return Response.json({id:'accepted'});};
 const retry=()=>createStage({fetcher}).fetch(req(`/private/reviews/notifications/${notice.id}/retry`,'POST',{},auth),env,{});
 env.REVIEW_MAIL_TEST_RECIPIENT='other@example.test';assert.equal((await retry()).status,502);assert.equal(sent.length,0);
 env.REVIEW_MAIL_TEST_RECIPIENT='buyer@example.test';
 assert.equal((await retry()).status,502);assert.equal(d.sql.prepare('SELECT state FROM review_notifications').get().state,'failed');
 env.REVIEW_MAIL_FROM='changed@example.test';assert.equal((await retry()).status,502);assert.equal(sent.length,1);
 env.REVIEW_MAIL_FROM='reviews@example.test';
 const buyer={authorization:`Bearer ${token}`};
 await call(env,'/api/reviews/preferences','POST',{emailEnabled:false},buyer);
 assert.equal((await retry()).status,409);assert.equal(sent.length,1);
 await call(env,'/api/reviews/preferences','POST',{emailEnabled:true},buyer);
 mode='success';assert.equal((await retry()).status,200);
 assert.equal(sent.length,2);assert.equal(sent[0].url,'https://api.resend.com/emails');assert.equal(sent[0].options.body,sent[1].options.body);
 assert.equal(sent[0].options.headers['Idempotency-Key'],notice.id);
 const body=JSON.parse(sent[0].options.body);assert.equal(body.to[0],'buyer@example.test');assert.equal(body.from,'reviews@example.test');assert.match(body.text,/https:\/\/stage\.test\/reviews\.html/);
 d.sql.exec("UPDATE review_notifications SET state='failed',mail_started_at=1");
 assert.equal((await retry()).status,409);assert.equal(sent.length,2);
});

test('delivered purchaser review, moderation and replies keep order data private',async t=>{
 const d=db(t); const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEWS_PUBLIC_ENABLED:'true'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('order-1',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 let r=await call(env,'/private/reviews/delivery','POST',{orderRef:'order-1',state:'delivered',reason:'Carrier confirmation'},auth); assert.equal(r.status,200);
 r=await call(env,'/private/reviews/capabilities','POST',{orderRef:'order-1',lineKey:'0',product:'tee',email:'buyer@example.test'},auth); assert.equal(r.status,201); const {token}=await r.json();
 const buyer={authorization:`Bearer ${token}`};
 r=await call(env,'/api/reviews','POST',{rating:5,body:'Great shirt',displayName:'Angler'},buyer); assert.equal(r.status,201); const {id}=await r.json();
 assert.equal((await call(env,'/api/reviews','POST',{rating:1,body:'Again',displayName:'A'},buyer)).status,409);
 assert.deepEqual(await (await call(env,'/api/reviews?product=tee')).json(),{reviews:[]});
 assert.equal((await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth)).status,200);
 const pub=await (await call(env,'/api/reviews?product=tee')).json(); assert.equal(pub.reviews[0].body,'Great shirt'); assert.equal(pub.reviews[0].verified,true); assert.ok(!JSON.stringify(pub).includes('order-1')); assert.ok(!JSON.stringify(pub).includes('buyer@example.test'));
 r=await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Thanks!'},auth);assert.equal(r.status,201);
 assert.equal((await call(env,`/api/reviews/${id}/reply`,'POST',{body:'You bet'},buyer)).status,201);
 assert.equal((await call(env,'/private/reviews/delivery','POST',{orderRef:'order-1',state:'corrected',reason:'Tracking corrected'},auth)).status,200);
 assert.equal((await call(env,`/api/reviews/${id}`,'PATCH',{rating:4,body:'Edited',displayName:'A'},buyer)).status,409);
});

test('expired capability and disabled publication fail closed',async t=>{
 const d=db(t); const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'a@example.test',expiresInSeconds:1},auth);const {token}=await issue.json();
 d.sql.exec("UPDATE review_capabilities SET expires_at=0");
 assert.equal((await call(env,'/api/reviews','POST',{rating:3,body:'Okay',displayName:'A'},{authorization:`Bearer ${token}`})).status,401);
 assert.equal((await call(env,'/api/reviews?product=tee')).status,503);
});


test('reply notifications respect preference and retry with a stable idempotency key',async t=>{
 const d=db(t);const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o','[{\"product\":\"tee\"}]',1,100,'usd','paid_pending_draft')").run();
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'a@example.test'},auth);const {token}=await issue.json(); const buyer={authorization:`Bearer ${token}`};
 const created=await call(env,'/api/reviews','POST',{rating:5,body:'Great',displayName:'A'},buyer);const {id}=await created.json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Thanks'},auth);
 const queued=d.sql.prepare("SELECT * FROM review_notifications WHERE kind='reply'").get(); assert.equal(queued.state,'pending');
 const keys=[];let fail=true;const sender=async message=>{keys.push(message.idempotencyKey);if(fail)throw Error('temporary');};
 const retry=()=>handleReviews(req(`/private/reviews/notifications/${queued.id}/retry`,'POST',{},auth),env,{sendMail:sender});
 assert.equal((await retry()).status,502);fail=false;assert.equal((await retry()).status,200);assert.equal((await retry()).status,409);assert.deepEqual(keys,[queued.id,queued.id]);
 await call(env,'/api/reviews/preferences','POST',{emailEnabled:false},buyer);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Another reply'},auth);
 assert.equal(d.sql.prepare("SELECT count(*) AS n FROM review_notifications WHERE kind='reply'").get().n,1);
});

test('notification link opens the buyer thread and a stale sending claim is retried with one key',async t=>{
 const d=db(t),env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'buyer@example.test'},auth);const {token}=await issue.json();const buyer={authorization:`Bearer ${token}`};
 const {id}=await (await call(env,'/api/reviews','POST',{rating:4,body:'Nice',displayName:'A'},buyer)).json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Thanks'},auth);
 const n=d.sql.prepare("SELECT * FROM review_notifications WHERE kind='reply'").get();const messages=[];const sendMail=async msg=>{messages.push(msg);};
 d.sql.prepare("UPDATE review_notifications SET state='sending',claim_until=1 WHERE id=?").run(n.id);
 const sent=await handleReviews(req(`/private/reviews/notifications/${n.id}/retry`,'POST',{},auth),env,{sendMail});assert.equal(sent.status,200);
 const url=new URL(messages[0].threadUrl);assert.equal(url.origin,'https://stage.test');assert.equal(url.searchParams.get('product'),'tee');assert.ok(!url.href.includes('orderRef'));const secret=new URLSearchParams(url.hash.slice(1)).get('token');assert.match(secret,/^[a-f0-9]{64}$/);
 const thread=await call(env,'/api/reviews/mine','GET',undefined,{'x-review-capability':secret});assert.equal(thread.status,200);assert.equal((await thread.json()).review.id,id);
 assert.equal(messages[0].idempotencyKey,n.id);
});

test('moderation outcomes queue once, preserve audit and bound buyer actions',async t=>{
 const d=db(t),env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const {token}=await (await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'buyer@example.test'},auth)).json();const buyer={authorization:`Bearer ${token}`};
 const {id}=await (await call(env,'/api/reviews','POST',{rating:1,body:'Problem',displayName:'A'},buyer)).json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'hidden',reason:'Contains private information'},auth);
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'hidden',reason:'Repeat'},auth);
 assert.equal(d.sql.prepare("SELECT count(*) n FROM review_notifications WHERE kind='moderation'").get().n,1);
 const audit=await (await call(env,`/private/reviews/audit?review=${id}`,'GET',undefined,auth)).json();assert.ok(audit.audit.some(a=>a.reason==='Contains private information'));
 let limited=false;for(let i=0;i<25;i++){const r=await call(env,'/api/reviews/preferences','POST',{emailEnabled:true},buyer);if(r.status===429){limited=true;break;}}assert.equal(limited,true);
});

test('stale send cannot overwrite a recovered send and moderation notice opens held review',async t=>{
 const d=db(t),env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const {token}=await (await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'buyer@example.test'},auth)).json();
 const {id}=await (await call(env,'/api/reviews','POST',{rating:1,body:'Problem',displayName:'A'},{authorization:`Bearer ${token}`})).json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'hidden',reason:'Contains private information'},auth);
 const n=d.sql.prepare("SELECT id FROM review_notifications WHERE kind='moderation'").get();let rejectFirst,started;const signal=new Promise(resolve=>started=resolve);
 const reqRetry=()=>req(`/private/reviews/notifications/${n.id}/retry`,'POST',{},auth);
 const first=handleReviews(reqRetry(),env,{sendMail:async()=>{started();return new Promise((_,reject)=>rejectFirst=reject);}});await signal;
 d.sql.prepare('UPDATE review_notifications SET claim_until=0 WHERE id=?').run(n.id);let message;
 const second=await handleReviews(reqRetry(),env,{sendMail:async value=>{message=value;}});assert.equal(second.status,200);rejectFirst(Error('timeout'));assert.equal((await first).status,502);
 assert.equal(d.sql.prepare('SELECT state FROM review_notifications WHERE id=?').get(n.id).state,'sent');assert.equal(message.kind,'moderation');assert.equal(message.outcome,'hidden');
 const capability=new URLSearchParams(new URL(message.threadUrl).hash.slice(1)).get('token');const mine=await call(env,'/api/reviews/mine','GET',undefined,{'x-review-capability':capability});assert.equal((await mine.json()).review.state,'hidden');
});

test('reissuing access revokes old capabilities and blocks an old recipient notice',async t=>{
 const d=db(t),env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=email=>call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email},auth);
 const {token}=await (await issue('old@example.test')).json();const created=await call(env,'/api/reviews','POST',{rating:4,body:'Good',displayName:'A'},{authorization:`Bearer ${token}`});const {id}=await created.json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth);
 const notice=d.sql.prepare('SELECT id FROM review_notifications').get();const replacement=await issue('new@example.test');assert.equal(replacement.status,201);
 assert.equal((await call(env,'/api/reviews/mine','GET',undefined,{authorization:`Bearer ${token}`})).status,401);
 let sends=0;const response=await handleReviews(req(`/private/reviews/notifications/${notice.id}/retry`,'POST',{},auth),env,{sendMail:async()=>sends++});assert.equal(response.status,409);assert.equal(sends,0);
 const large=await handleReviews(new Request('https://stage.test/api/reviews',{method:'POST',headers:{authorization:`Bearer ${(await replacement.json()).token}`},body:'x'.repeat(12001)}),env);assert.equal(large.status,413);
});

test('the scheduled sender skips old moderation decisions and cannot issue a link after recipient change',async t=>{
 const d=db(t);
 const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',
  REVIEW_PUBLIC_ORIGIN:'https://stage.test',REVIEW_LINK_SECRET:'fixture-link-secret-which-is-long-enough'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','draft')")
  .run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=email=>call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email},auth);
 const {token}=await (await issue('initial@example.test')).json();
 const buyer={authorization:`Bearer ${token}`};
 const {id}=await (await call(env,'/api/reviews','POST',{rating:4,body:'Good',displayName:'A'},buyer)).json();
 const moderate=state=>call(env,`/private/reviews/${id}/moderate`,'POST',{state,reason:'Reviewed'},auth);
 await moderate('hidden');
 await moderate('approved');
 const notices=[];
 await deliverPendingReviewNotices(env,async notice=>notices.push(notice));
 assert.deepEqual(notices.map(notice=>notice.outcome),['approved']);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Thanks'},auth);
 const recipientChangingDb={...d,prepare(query){
  const stmt=d.prepare(query);
  if(!query.includes('INSERT OR IGNORE INTO review_capabilities')) return stmt;
  return {bind(...params){return {async run(){
   assert.equal((await issue('replacement@example.test')).status,201);
   return stmt.bind(...params).run();
  }}}};
 }};
 await deliverPendingReviewNotices({...env,CHECKOUT_DB:recipientChangingDb},async notice=>notices.push(notice));
 assert.equal(notices.length,1);
 assert.deepEqual(d.sql.prepare('SELECT email FROM review_capabilities').all().map(row=>row.email),['replacement@example.test']);
 assert.equal((await call(env,'/api/reviews/mine','GET',undefined,buyer)).status,401);
});
