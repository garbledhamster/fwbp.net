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

test('custom files and drafts require separate flags and stay authenticated',async()=>{
 let calls=0;const app=createFixedDraftService({fetcher:async()=>{calls++;throw Error('unexpected');}});
 const files=new Request('https://fulfillment.internal/files',{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify({action:'create',url:'https://stage.test/private/render-transfer/'+ref+'/'+('a'.repeat(64))+'?expires=123&generation=0&sig='+('b'.repeat(64))})});
 assert.equal((await app.fetch(files,env)).status,503);
 assert.equal((await app.fetch(req({...order,offerId:'custom-white-m',fileId:42}),{...env,CUSTOM_FILES_ENABLED:'true'})).status,400);
 assert.equal((await app.fetch(req({...order,offerId:'bryan-christmas-hat-2026'}),{...env,CUSTOM_DRAFT_ENABLED:'true'})).status,400);
 assert.equal(calls,0);
});

test('seasonal service verifies immutable bytes and creates an unconfirmed draft only when enabled',async()=>{
 const bytes=new TextEncoder().encode('seasonal fixture');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const url='https://art.test/'+digest+'.png';let posts=0;
 const app=createFixedDraftService({fetcher:async(value,options={})=>{
  if(String(value)===url)return new Response(bytes,{headers:{'Content-Type':'image/png'}});
  if(options.method==='POST'){posts++;assert.equal(String(value),'https://api.printful.com/orders?confirm=false');const sent=JSON.parse(options.body);return Response.json({result:{...sent,id:21,status:'draft'}});}
  return new Response('',{status:404});
 }});
 const seasonal={...order,offerId:'bryan-christmas-hat-2026',seasonalFrontFile:{url,digest}};
 assert.equal((await app.fetch(req(seasonal),env)).status,400);
 const response=await app.fetch(req(seasonal),{...env,SEASONAL_DRAFT_ENABLED:'true',PRINTFUL_SEASONAL_ASSET_ORIGIN:'https://art.test'});
 assert.equal(response.status,200);assert.equal(posts,1);
});
