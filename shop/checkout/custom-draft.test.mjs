import test from 'node:test';import assert from 'node:assert/strict';
import {createConfiguredCustomDraft} from './custom-draft.mjs';
const ref='a'.repeat(32),bytes=new Uint8Array([1,2,3]);
const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
test('persists the same transfer URL after a lost file response and uses the saved file ID for one draft',async()=>{
 let row={custom_transfer_url:null,custom_file_id:null},creates=0,urls=[];
 const db={prepare(sql){return{bind(...v){return{first:async()=>row,run:async()=>{if(sql.includes('custom_transfer_url ='))row.custom_transfer_url??=v[0];if(sql.includes('custom_file_id ='))row.custom_file_id??=v[0];return {meta:{changes:1}}}}}}}};
 const env={CUSTOMER_ART_DRAFTS_ENABLED:'true',CHECKOUT_DB:db,CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),CUSTOMER_ART_FILES_URL:'https://file.fixture/',FULFILLMENT_URL:'https://draft.fixture/',MERCH_FULFILLMENT_SECRET:'x'.repeat(32)};
 const fetcher=async(url,opts)=>{
  const body=JSON.parse(opts.body);
  if(String(url)==='https://file.fixture/'){
   if(body.action==='create'){urls.push(body.url);if(urls.length===1)throw Error('lost');return Response.json({id:42,status:'waiting'});}
   assert.deepEqual(body,{action:'status',id:42});return Response.json({id:42,status:'ok'});
  }
  assert.equal(body.offerId,'custom-white-m');assert.equal(body.fileId,42);creates++;return Response.json({id:17,status:'draft',externalId:ref});
 };
 const handler=createConfiguredCustomDraft(env,{runtime:{renders:{get:async()=>bytes}},fetcher,now:()=>1000});
 const input={id:ref,quantity:1,recipient:{name:'Fixture'},customPrint:{renderDigest:digest}};
 await assert.rejects(handler(input));
 assert.equal((await handler(input)).code,'file_processing');
 assert.equal(urls[0],urls[1]);assert.equal(row.custom_file_id,'42');
 assert.equal((await handler(input)).id,17);assert.equal(creates,1);
});

test('a failed file rotates the transfer only after the existing draft lookup returns not found',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {readFileSync}=await import('node:fs');
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('./001-checkout.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('./005-customer-file.sql',import.meta.url),'utf8'));
 sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status,custom_transfer_url,custom_file_id) VALUES (?,'[]',1,1,'usd','paid_pending_draft','https://old.fixture/', '42')").run(ref);
 const db={prepare(query){return{bind(...args){return{first:async()=>sql.prepare(query).get(...args),run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}})}}}}};
 const env={CUSTOMER_ART_DRAFTS_ENABLED:'true',CHECKOUT_DB:db,CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),CUSTOMER_ART_FILES_URL:'https://file.fixture/',FULFILLMENT_URL:'https://draft.fixture/',MERCH_FULFILLMENT_SECRET:'x'.repeat(32)};
 let findDraft=0;
 const fetcher=async(url,opts)=>{
  if(opts.method==='GET'){findDraft++;return Response.json({code:'order_not_found'},{status:404});}
  const body=JSON.parse(opts.body);
  if(body.action==='status') return Response.json({id:42,status:'failed'});
  if(body.action==='create') return Response.json({id:43,status:'ok'});
  assert.equal(body.fileId,43);return Response.json({id:17,status:'draft',externalId:ref});
 };
 const handler=createConfiguredCustomDraft(env,{runtime:{renders:{get:async()=>bytes}},fetcher,now:()=>2000});
 const input={id:ref,quantity:1,recipient:{name:'Fixture'},customPrint:{renderDigest:digest}};
 assert.equal((await handler(input)).code,'file_processing');assert.equal(findDraft,1);
 assert.equal((await handler(input)).id,17);
 const row=sql.prepare('SELECT * FROM checkout_orders WHERE ref=?').get(ref);assert.equal(row.custom_file_id,'43');assert.equal(row.custom_transfer_generation,1);
 sql.close();
});

test('a failed file cannot rotate while order lookup is ambiguous or finds a draft',async()=>{
 let updates=0;
 const db={prepare(query){return{bind(){return{first:async()=>({custom_transfer_url:'https://old.fixture/',custom_file_id:'42',custom_transfer_generation:0}),run:async()=>{updates++;return {meta:{changes:1}}}}}}}};
 const env={CUSTOMER_ART_DRAFTS_ENABLED:'true',CHECKOUT_DB:db,CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),CUSTOMER_ART_FILES_URL:'https://file.fixture/',FULFILLMENT_URL:'https://draft.fixture/',MERCH_FULFILLMENT_SECRET:'x'.repeat(32)};
 for (const status of [200,503]) {
  const handler=createConfiguredCustomDraft(env,{runtime:{renders:{get:async()=>bytes}},fetcher:async(_url,opts)=>opts.method==='GET'?Response.json({id:10},{status}):Response.json({id:42,status:'failed'})});
  assert.equal((await handler({id:ref,quantity:1,recipient:{},customPrint:{renderDigest:digest}})).code,'submission_uncertain');
 }
 assert.equal(updates,0);
});

test('bound custom transfer is opt-in and never falls back to legacy provider URLs',async()=>{
 let fallback=0,bound=0;const db={prepare(){return{bind(){return{first:async()=>({custom_transfer_url:'https://stage.test/private/render-transfer/fixture',custom_file_id:null}),run:async()=>({meta:{changes:1}})}}}}};
 const env={CUSTOMER_ART_DRAFTS_ENABLED:'true',CHECKOUT_DB:db,CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),CUSTOMER_ART_FILES_URL:'https://legacy.test/files',FULFILLMENT_URL:'https://legacy.test/draft',MERCH_FULFILLMENT_SECRET:'x'.repeat(32),FULFILLMENT_SERVICE:{fetch:async()=>{bound++;throw Error('unavailable');}}};
 const runtime={renders:{get:async()=>bytes}}, fetcher=()=>{fallback++;throw Error('legacy called');};
 assert.equal(createConfiguredCustomDraft(env,{runtime,fetcher}),null);
 env.BOUND_CUSTOM_DRAFTS_ENABLED='true';const handler=createConfiguredCustomDraft(env,{runtime,fetcher});
 await assert.rejects(handler({id:ref,quantity:1,recipient:{},customPrint:{renderDigest:digest}}));assert.equal(bound,1);assert.equal(fallback,0);
});
