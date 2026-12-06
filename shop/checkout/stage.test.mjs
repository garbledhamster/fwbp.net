import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const stage = await import('./stage.mjs').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

function database(t) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('./001-checkout.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('./002-fulfillment.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('./005-customer-file.sql', import.meta.url), 'utf8'));
  t.after(() => sql.close());
  const db = {prepare(statement) {
    return {bind(...values) {
      const command = sql.prepare(statement);
      return {
        first:async () => command.get(...values),
        all:async () => ({results:command.all(...values)}),
        run:async () => ({meta:{changes:Number(command.run(...values).changes)}})
      };
    }};
  }};
  return {sql,db};
}

const id = 'abcdef0123456789abcdef0123456789';
const password = 'a-private-browser-password-fixture-000';
const fakeShipping = {name:'Test Buyer',address:{line1:'123 Test',city:'Austin',state:'TX',postal_code:'78701',country:'US'}};
const auth = {Authorization:'Basic '+btoa('merch:'+password)};

test('private stage protects both the bundled editor and buyer lookup before serving any assets', async () => {
  assert.equal(typeof stage.createStage, 'function', 'private stage entry point exists');
  const app = stage.createStage();
  const env = { STAGE_ACCESS_PASSWORD:password, ASSETS:{fetch:()=>new Response('editor')} };
  let response = await app.fetch(new Request('https://merch.test/customizer.html'), env);
  assert.equal(response.status,401);
  response = await app.fetch(new Request('https://merch.test/api/checkout/orders/'+id),env);
  assert.equal(response.status,401);
  response = await app.fetch(new Request('https://merch.test/customizer.html',{headers:auth}),env);
  assert.equal(await response.text(),'editor');
});

test('only one paid draft can be in flight and a refund does not lose its provider reference', async t => {
  const {db,sql} = database(t);
  sql.prepare("INSERT INTO checkout_orders(ref,session_id,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?, 'cs_test_fixture','pi_fixture','[]',?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify(fakeShipping));
  const env = {CHECKOUT_DB:db, FULFILLMENT_URL:'https://example.test/draft', MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture'};
  const ops = stage.operationsStore(db);
  await ops.setDraftsPaused(false);
  let calls=0, finish;
  const remote = async (_url,{body})=>{
    calls++;
    const request=JSON.parse(body);
    assert.deepEqual(request,{id,offerId:'classic-white-m',quantity:1,recipient:{name:'Test Buyer',address1:'123 Test',city:'Austin',state_code:'TX',zip:'78701',country_code:'US'}});
    return new Promise(resolve => { finish=()=>resolve(Response.json({id:110,status:'draft',externalId:id})); });
  };
  const running=stage.dispatchDraft(env,id,remote);
  while (!finish) await new Promise(resolve=>setImmediate(resolve));
  assert.equal(await stage.dispatchDraft(env,id,remote),null);
  await ops.holdOrder(id,'refund');
  finish();
  await running;
  const order=await ops.getOrder(id);
  assert.equal(order.status,'review_refund');
  assert.equal(order.draftId,'110');
  assert.equal(await stage.dispatchDraft(env,id,remote,{manual:true}),null);
  assert.equal(calls,1);
});

test('operator checkout switch does not turn on drafts or make existing order unreadable', async t => {
  const {db,sql}=database(t);
  sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status) VALUES (?,'[]',1,3295,'usd','awaiting_payment')").run(id);
  const ops=stage.operationsStore(db);
  assert.deepEqual(await ops.getControls(),{orderIntakeOpen:false,draftsPaused:true});
  await ops.setOrderIntakeOpen(true);
  assert.deepEqual(await ops.getControls(),{orderIntakeOpen:true,draftsPaused:true});
  await ops.setDraftsPaused(false);
  await ops.setOrderIntakeOpen(false);
  assert.deepEqual(await ops.getControls(),{orderIntakeOpen:false,draftsPaused:false});
  assert.equal((await ops.getOrder(id)).status,'awaiting_payment');
  assert.equal(await stage.dispatchDraft({CHECKOUT_DB:db},id),null);
});

test('operator lookup keeps the saved order and gets tracking through a read-only provider call',async t=>{
  const {db,sql}=database(t);
  sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status,draft_id,fulfillment_status) VALUES (?,'[]',1,3295,'usd','draft','120','draft')").run(id);
  const env={CHECKOUT_DB:db,OPERATIONS_TOKEN:'a-private-operator-auth-fixture-000',
    FULFILLMENT_URL:'https://example.test/draft',MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture'};
  let reads=0;
  const app=stage.createStage({fetcher:async (url,init)=>{
    reads++;
    assert.equal(init.method,'GET');
    assert.equal(new URL(url).searchParams.get('ref'),id);
    return Response.json({id:120,externalId:id,status:'fulfilled',shipments:[{id:4,status:'shipped',tracking:'XYZ12',trackingUrl:'https://carrier.example/XYZ12'}]});
  }});
  const response=await app.fetch(new Request('https://merch.test/private/operations/orders/'+id,
    {headers:{Authorization:'Bearer '+env.OPERATIONS_TOKEN}}),env);
  const {order}=await response.json();
  assert.equal(order.draftId,'120');
  assert.equal(order.status,'draft');
  assert.equal(order.fulfillmentStatus,'fulfilled');
  assert.equal(order.shipments[0].tracking,'XYZ12');
  assert.equal(reads,1);
});

test('paid custom print is held before the fixed-art adapter can be called',async t=>{
 const {db,sql}=database(t);
 sql.prepare("INSERT INTO checkout_orders(ref,session_id,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?, 'cs_test_fixture','pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:{renderDigest:'a'.repeat(64)}}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://example.test/draft',MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture'};
 const ops=stage.operationsStore(db); await ops.setDraftsPaused(false);
 let calls=0; assert.equal(await stage.dispatchDraft(env,id,async()=>{calls++;return Response.json({});}),null);
 const result=await ops.getOrder(id); assert.equal(calls,0); assert.equal(result.status,'fulfillment_exception'); assert.equal(result.reason,'custom_render_unavailable');
});

test('trusted fixture transfer sends the locked custom render to one reconciled draft',async t=>{
 const {db,sql}=database(t);
 const render=new Uint8Array([1,2,3]); const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',render)),b=>b.toString(16).padStart(2,'0')).join('');
 const print={renderDigest:digest,layoutDigest:'b'.repeat(64),snapshot:{variantId:4874,placement:'front'}};
 sql.prepare("INSERT INTO checkout_orders(ref,session_id,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?, 'cs_test_fixture','pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:print}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://example.test/draft',MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture'};
 await stage.operationsStore(db).setDraftsPaused(false);
 const {fulfill}=await import('../../functions/merch-fulfillment.mjs');
 const {readVerifiedRender}=await import('./customer-print.mjs');
 const drafts=new Map(); let created=0;
 const provider=async(url,options)=>{
  if (options.method==='POST') {created++; const order=JSON.parse(options.body); assert.equal(order.items[0].files[0].url,'https://render.fixture/'+digest); const draft={...order,id:123,status:'draft'};drafts.set(order.external_id,draft); return Response.json({result:draft});}
  const found=drafts.get(String(url).split('@').pop());return found?Response.json({result:found}):new Response('',{status:404});
 };
 const customDraft=async ({id:ref,quantity,recipient,customPrint})=>{
  await readVerifiedRender({get:async()=>render},customPrint.renderDigest);
  return fulfill({id:ref,offerId:'classic-white-m',quantity,recipient},{token:'fixture',storeId:'1',secret:'a'.repeat(32),frontFileUrl:'https://render.fixture/'+customPrint.renderDigest},provider);
 };
 const result=await stage.dispatchDraft(env,id,async()=>{throw Error('fixed adapter called')},{customDraft});
 assert.equal(result.id,'123'); assert.equal(created,1);
 assert.equal((await stage.operationsStore(db).getOrder(id)).status,'draft');
 assert.equal(await stage.dispatchDraft(env,id,async()=>{throw Error('fixed adapter called')},{customDraft}),null);
 assert.equal(created,1);
});

test('a provider file still processing remains queued for a later safe retry',async t=>{
 const {db,sql}=database(t);
 sql.prepare("INSERT INTO checkout_orders(ref,session_id,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?, 'cs_test_fixture','pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:{renderDigest:'a'.repeat(64)}}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://example.test/draft',MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture',OPERATIONS_TOKEN:'a-private-operator-token-fixture-000'};
 const ops=stage.operationsStore(db);await ops.setDraftsPaused(false);
 const app=stage.createStage({fetcher:async()=>{throw Error('fixed path')},customDraft:async()=>({code:'file_processing'})});
 const response=await app.fetch(new Request('https://stage.test/private/operations/orders/'+id+'/retry',{method:'POST',headers:{authorization:'Bearer '+env.OPERATIONS_TOKEN}}),env);
 assert.equal(response.status,202);
 assert.deepEqual(await response.json(),{status:'file_processing',draftId:null});
 const result=await ops.getOrder(id);assert.equal(result.status,'paid_pending_draft');assert.equal(result.reason,'file_processing');
});

test('configured fixture transfers the paid digest, saves Printful file ID and reconciles one draft',async t=>{
 const {db,sql}=database(t),bytes=new Uint8Array([1,2,3]);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const print={renderDigest:digest,snapshot:{variantId:4874,placement:'front'}};
 sql.prepare("INSERT INTO checkout_orders(ref,session_id,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?, 'cs_test_fixture','pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:print}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,CUSTOMER_ART_DRAFTS_ENABLED:'true',CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),CUSTOMER_ART_FILES_URL:'https://file.fixture/',FULFILLMENT_URL:'https://draft.fixture/',MERCH_FULFILLMENT_SECRET:'x'.repeat(32)};
 const runtime={renders:{get:async()=>bytes}},providerDrafts=new Map();let count=0;
 const {handleRenderTransfer}=await import('./render-transfer.mjs');
 const {handleCustomFiles}=await import('../../functions/merch-custom-files.mjs');const {fulfill}=await import('../../functions/merch-fulfillment.mjs');
 const fileProvider=async(_url,options)=>{const body=JSON.parse(options.body);const transfer=await handleRenderTransfer(new Request(body.url),{db,renders:runtime.renders,secret:env.CUSTOMER_ART_TRANSFER_SECRET});assert.equal(transfer.status,200);assert.deepEqual(new Uint8Array(await transfer.arrayBuffer()),bytes);return Response.json({result:{id:77,status:'ok',url:body.url}})};
 const orderProvider=async(url,options={})=>{if(options.method==='POST'){count++;const body=JSON.parse(options.body);assert.equal(body.items[0].files[0].id,77);const draft={...body,id:10,status:'draft'};providerDrafts.set(id,draft);return Response.json({result:draft});}return providerDrafts.has(id)?Response.json({result:providerDrafts.get(id)}):new Response('',{status:404});};
 const bridge=async(url,options)=>{
  const body=JSON.parse(options.body);
  if(String(url)==='https://file.fixture/'){const response=await handleCustomFiles({authorization:options.headers.Authorization,body},{secret:env.MERCH_FULFILLMENT_SECRET,token:'fixture',storeId:'1',transferOrigin:env.CHECKOUT_ORIGIN},fileProvider);return Response.json(response.body,{status:response.status});}
  const draft=await fulfill(body,{secret:env.MERCH_FULFILLMENT_SECRET,token:'fixture',storeId:'1',frontFileUrl:'https://classic.fixture/',allowCustom:true},orderProvider);return Response.json(draft);
 };
 const {createConfiguredCustomDraft}=await import('./custom-draft.mjs');const customDraft=createConfiguredCustomDraft(env,{runtime,fetcher:bridge});
 await stage.operationsStore(db).setDraftsPaused(false);
 assert.equal((await stage.dispatchDraft(env,id,bridge,{customDraft})).id,'10');
 assert.equal(sql.prepare('SELECT custom_file_id FROM checkout_orders WHERE ref=?').get(id).custom_file_id,'77');
 assert.equal(await stage.dispatchDraft(env,id,bridge,{customDraft}),null);assert.equal(count,1);
});

test('service binding is authoritative and never falls back after failure',async t=>{
 const {db,sql}=database(t);sql.prepare("INSERT INTO checkout_orders(ref,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?,'pi_fixture','[]',?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://fallback.test/draft',MERCH_FULFILLMENT_SECRET:'x'.repeat(32),FULFILLMENT_SERVICE:{fetch:async()=>{throw Error('binding failed');}}};
 await stage.operationsStore(db).setDraftsPaused(false);let fallback=0;
 await stage.dispatchDraft(env,id,async()=>{fallback++;return Response.json({});});
 assert.equal(fallback,0);assert.equal((await stage.operationsStore(db).getOrder(id)).reason,'provider_unavailable');
 env.FULFILLMENT_SERVICE=null;
 assert.equal(await stage.dispatchDraft(env,id,async()=>{fallback++;},{manual:true}),null);assert.equal(fallback,0);
});

test('fixed service binding holds custom orders instead of invoking the legacy custom bridge',async t=>{
 const {db,sql}=database(t);sql.prepare("INSERT INTO checkout_orders(ref,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?,'pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:{}}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,MERCH_FULFILLMENT_SECRET:'x'.repeat(32),FULFILLMENT_SERVICE:{fetch:async()=>{throw Error('unexpected');}}};await stage.operationsStore(db).setDraftsPaused(false);let called=false;
 await stage.dispatchDraft(env,id,fetch,{customDraft:async()=>{called=true;}});assert.equal(called,false);assert.equal((await stage.operationsStore(db).getOrder(id)).reason,'custom_render_unavailable');
});

test('paid fixed order dispatches through the binding without touching the endpoint',async t=>{
 const {db,sql}=database(t);sql.prepare("INSERT INTO checkout_orders(ref,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?,'pi_fixture','[]',?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify(fakeShipping));
 let calls=0;const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://fallback.test/draft',MERCH_FULFILLMENT_SECRET:'x'.repeat(32),FULFILLMENT_SERVICE:{async fetch(request){calls++;assert.equal(new URL(request.url).host,'fulfillment.internal');assert.equal(request.headers.get('authorization'),'Bearer '+env.MERCH_FULFILLMENT_SECRET);assert.equal((await request.json()).offerId,'classic-white-m');return Response.json({id:17,status:'draft',externalId:id});}}};
 await stage.operationsStore(db).setDraftsPaused(false);const result=await stage.dispatchDraft(env,id,async()=>{throw Error('fallback invoked');});assert.equal(result.id,'17');assert.equal(calls,1);assert.equal((await stage.operationsStore(db).getOrder(id)).status,'draft');
});

test('paid custom render reaches one draft through the internal binding, without legacy network fallback',async t=>{
 const {db,sql}=database(t), bytes=new Uint8Array([1,2,3]);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const print={renderDigest:digest,snapshot:{variantId:4874,placement:'front'}};
 sql.prepare("INSERT INTO checkout_orders(ref,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?,'pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{customPrint:print}]),JSON.stringify(fakeShipping));
 const runtime={renders:{get:async()=>bytes}}, secret='x'.repeat(32);let drafts=0,fileCreates=0, savedDraft;
 const env={CHECKOUT_DB:db,CUSTOMER_ART_DRAFTS_ENABLED:'true',BOUND_CUSTOM_DRAFTS_ENABLED:'true',CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_TRANSFER_SECRET:'s'.repeat(32),MERCH_FULFILLMENT_SECRET:secret,FULFILLMENT_URL:'https://never.fixture/',CUSTOMER_ART_FILES_URL:'https://never.fixture/files'};
 const {handleRenderTransfer}=await import('./render-transfer.mjs');
 const provider=async(url,opts={})=>{
  const value=String(url);
  if(value==='https://api.printful.com/files' && opts.method==='POST') {fileCreates++;const body=JSON.parse(opts.body);const file=await handleRenderTransfer(new Request(body.url),{db,renders:runtime.renders,secret:env.CUSTOMER_ART_TRANSFER_SECRET});assert.equal(file.status,200);assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);return Response.json({result:{id:77,status:'ok',url:body.url}});}
  if(value==='https://api.printful.com/orders?confirm=false' && opts.method==='POST'){drafts++;const body=JSON.parse(opts.body);assert.equal(body.items[0].files[0].id,77);savedDraft={...body,id:10,status:'draft'};return Response.json({result:savedDraft});}
  if(value==='https://api.printful.com/orders/@'+id) return savedDraft?Response.json({result:savedDraft}):new Response('',{status:404});
  throw Error('unexpected provider URL');
 };
 const {createFixedDraftService}=await import('./fixed-draft-service.mjs');const service=createFixedDraftService({fetcher:provider});
 const serviceEnv={FIXED_DRAFT_ENABLED:'true',CUSTOM_FILES_ENABLED:'true',CUSTOM_DRAFT_ENABLED:'true',MERCH_FULFILLMENT_SECRET:secret,PRINTFUL_TOKEN:'fixture',PRINTFUL_STORE_ID:'1',PRINTFUL_FRONT_FILE:'123',CUSTOMER_ART_TRANSFER_ORIGIN:env.CHECKOUT_ORIGIN};
 env.FULFILLMENT_SERVICE={fetch:req=>service.fetch(req,serviceEnv)};
 const {createConfiguredCustomDraft}=await import('./custom-draft.mjs');const handler=createConfiguredCustomDraft(env,{runtime,fetcher:()=>{throw Error('legacy network called');}});
 await stage.operationsStore(db).setDraftsPaused(false);
 assert.equal((await stage.dispatchDraft(env,id,()=>{throw Error('legacy network called');},{customDraft:handler})).id,'10');
 assert.equal(sql.prepare('SELECT custom_file_id FROM checkout_orders WHERE ref=?').get(id).custom_file_id,'77');
 assert.equal(await stage.dispatchDraft(env,id,()=>{throw Error('legacy network called');},{customDraft:handler}),null);
 assert.equal(fileCreates,1);assert.equal(drafts,1);
});

test('paid owner sweatshirt dispatches only the pinned offer and never twice',async t=>{
 const {db,sql}=database(t); const offerId='owner-sweatshirt-charcoal-l-v1';
 const ownerPrint={variantId:16884,dpi:200,front:{id:101},back:{id:202}};
 sql.prepare("INSERT INTO checkout_orders(ref,payment_intent,cart_json,address_json,quantity,amount,currency,status) VALUES (?,'pi_fixture',?,?,1,3295,'usd','paid_pending_draft')").run(id,JSON.stringify([{offerId,quantity:1,ownerPrint}]),JSON.stringify(fakeShipping));
 const env={CHECKOUT_DB:db,FULFILLMENT_URL:'https://example.test/draft',MERCH_FULFILLMENT_SECRET:'an-internal-fulfillment-secret-fixture'};
 let calls=0;const send=async (_url,{body})=>{calls++;assert.deepEqual(JSON.parse(body),{id,offerId,quantity:1,pinnedFiles:{front:101,back:202},recipient:{name:'Test Buyer',address1:'123 Test',city:'Austin',state_code:'TX',zip:'78701',country_code:'US'}});return Response.json({id:110,status:'draft',externalId:id});};
 assert.equal(await stage.dispatchDraft(env,id,send),null);await stage.operationsStore(db).setDraftsPaused(false);
 assert.equal((await stage.dispatchDraft(env,id,send)).id,'110');assert.equal(await stage.dispatchDraft(env,id,send),null);assert.equal(calls,1);
});
