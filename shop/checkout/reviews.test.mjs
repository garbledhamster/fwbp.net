import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleReviews} from './reviews.mjs';

function db(t) {
 const sql=new DatabaseSync(':memory:');
 for(const file of ['001-checkout.sql','002-fulfillment.sql','004-reviews.sql']) sql.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
 t.after(()=>sql.close());
 return {sql,prepare(q){return {bind(...a){const s=sql.prepare(q);return {first:async()=>s.get(...a),all:async()=>({results:s.all(...a)}),run:async()=>({meta:{changes:Number(s.run(...a).changes)}})}}}},batch:async(stmts)=>{sql.exec('BEGIN');try {const results=[];for(const s of stmts) results.push(await s.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const op='operator-token-which-is-over-32-characters';
const auth={authorization:`Bearer ${op}`,'content-type':'application/json'};
const req=(path,method='GET',body,headers={})=>new Request('https://stage.test'+path,{method,headers:{'content-type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
const call=(env,path,method,body,headers)=>handleReviews(req(path,method,body,headers),env);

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
 const d=db(t); const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o',?,1,100,'usd','paid_pending_draft')").run(JSON.stringify([{product:'tee'}]));
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'a@example.test',expiresInSeconds:1},auth);const {token}=await issue.json();
 d.sql.exec("UPDATE review_capabilities SET expires_at=0");
 assert.equal((await call(env,'/api/reviews','POST',{rating:3,body:'Okay',displayName:'A'},{authorization:`Bearer ${token}`})).status,401);
 assert.equal((await call(env,'/api/reviews?product=tee')).status,503);
});


test('reply notifications respect preference and retry with a stable idempotency key',async t=>{
 const d=db(t);const env={CHECKOUT_DB:d,OPERATIONS_TOKEN:op,REVIEWS_ENABLED:'true',REVIEW_MAIL_ENABLED:'true',REVIEW_PUBLIC_ORIGIN:'https://stage.test'};
 d.sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES ('o','[{\"product\":\"tee\"}]',1,100,'usd','paid_pending_draft')").run();
 await call(env,'/private/reviews/delivery','POST',{orderRef:'o',state:'delivered',reason:'Confirmed'},auth);
 const issue=await call(env,'/private/reviews/capabilities','POST',{orderRef:'o',lineKey:'0',product:'tee',email:'a@example.test'},auth);const {token}=await issue.json(); const buyer={authorization:`Bearer ${token}`};
 const created=await call(env,'/api/reviews','POST',{rating:5,body:'Great',displayName:'A'},buyer);const {id}=await created.json();
 await call(env,`/private/reviews/${id}/moderate`,'POST',{state:'approved',reason:'Reviewed'},auth);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Thanks'},auth);
 const queued=d.sql.prepare('SELECT * FROM review_notifications').get(); assert.equal(queued.state,'pending');
 const keys=[];let fail=true;const sender=async message=>{keys.push(message.idempotencyKey);if(fail)throw Error('temporary');};
 const retry=()=>handleReviews(req(`/private/reviews/notifications/${queued.id}/retry`,'POST',{},auth),env,{sendMail:sender});
 assert.equal((await retry()).status,502);fail=false;assert.equal((await retry()).status,200);assert.equal((await retry()).status,409);assert.deepEqual(keys,[queued.id,queued.id]);
 await call(env,'/api/reviews/preferences','POST',{emailEnabled:false},buyer);
 await call(env,`/private/reviews/${id}/reply`,'POST',{body:'Another reply'},auth);
 assert.equal(d.sql.prepare('SELECT count(*) AS n FROM review_notifications').get().n,1);
});
