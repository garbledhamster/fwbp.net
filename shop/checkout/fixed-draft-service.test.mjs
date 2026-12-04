import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixedDraftService} from './fixed-draft-service.mjs';
const secret='s'.repeat(32),ref='a'.repeat(32);
const env={FIXED_DRAFT_ENABLED:'true',MERCH_FULFILLMENT_SECRET:secret,PRINTFUL_TOKEN:'fixture',PRINTFUL_STORE_ID:'1',PRINTFUL_FRONT_FILE:'123'};
const recipient={name:'Test Buyer',address1:'123 Test',city:'Austin',state_code:'TX',zip:'78701',country_code:'US'};
const order={id:ref,offerId:'classic-white-m',quantity:1,recipient};
const req=(body,token=secret)=>new Request('https://fulfillment.internal/draft',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});

test('binding-only service rejects unauthorized, disabled and non-fixed requests before provider access',async()=>{
 let calls=0;const app=createFixedDraftService({fetcher:async()=>{calls++;throw Error('unexpected');}});
 assert.equal((await app.fetch(req(order,'wrong'),env)).status,401);
 assert.equal((await app.fetch(req(order),{...env,FIXED_DRAFT_ENABLED:'false'})).status,503);
 assert.equal((await app.fetch(req({...order,offerId:'custom-white-m',fileId:1}),env)).status,400);
 assert.equal((await app.fetch(req({...order,offerId:'bryan-christmas-hat-2026'}),env)).status,400);
 assert.equal(calls,0);
});

test('fixed offer creates one unconfirmed draft, replay and status use the same external reference',async()=>{
 let draft,posts=0;const app=createFixedDraftService({fetcher:async(url,options)=>{
  if(options.method==='POST') {posts++;assert.equal(url,'https://api.printful.com/orders?confirm=false');const input=JSON.parse(options.body);draft={...input,id:17,status:'draft',items:input.items.map(x=>({...x,files:[{type:'default',id:123},{type:'preview'}]})),shipments:[]};return Response.json({result:draft});}
  return draft?Response.json({result:draft}):new Response('',{status:404});
 }});
 assert.equal((await app.fetch(req(order),env)).status,200);assert.equal((await app.fetch(req(order),env)).status,200);assert.equal(posts,1);
 const status=await app.fetch(new Request('https://fulfillment.internal/draft?ref='+ref,{headers:{authorization:'Bearer '+secret}}),env);
 assert.deepEqual(await status.json(),{id:17,externalId:ref,status:'draft',shipments:[]});
});
