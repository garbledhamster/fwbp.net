import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { fulfill } from './merch-fulfillment.mjs';

const config = { token:'token', storeId:'123', secret:'x'.repeat(32), frontFileUrl:'https://example.com/classic.png' };
const order = { id:'shop_123', offerId:'classic-white-m', quantity:2, recipient:{ name:'Test Person', address1:'123 Test St', city:'Testville', state_code:'MN', country_code:'US', zip:'55401' } };
const draft = () => ({ id:456, external_id:order.id, status:'draft', recipient:order.recipient, items:[{ variant_id:4874, quantity:2, files:[{ type:'front', url:config.frontFileUrl }] }] });
const response = (status, result) => new Response(JSON.stringify({result}), {status, headers:{'content-type':'application/json'}});

test('creates only an unconfirmed fixed-offer draft after checking the reference', async () => {
  const calls=[];
  const fetcher=async (url, options) => { calls.push([url,options]); return calls.length===1 ? response(404) : response(200,draft()); };
  assert.deepEqual(await fulfill(order, config, fetcher), {id:456,status:'draft',externalId:'shop_123'});
  assert.match(calls[0][0], /\/orders\/@shop_123$/);
  assert.match(calls[1][0], /\/orders\?confirm=false$/);
  assert.deepEqual(JSON.parse(calls[1][1].body), {external_id:order.id, recipient:order.recipient, items:[{variant_id:4874,quantity:2,files:[{type:'front',url:config.frontFileUrl}]}]});
});

test('uses the configured Printful file ID and verifies the same ID on reconciliation', async () => {
  const libraryConfig = {...config, frontFile:'5678'};
  const saved = draft();
  saved.items[0].files = [{id:5678,type:'default',status:'ok'},{id:9012,type:'preview',status:'ok'}];
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({url,options});
    return calls.length === 1 ? response(404) : response(200,saved);
  };
  const expected = {id:456,status:'draft',externalId:order.id};
  assert.deepEqual(await fulfill(order,libraryConfig,fetcher),expected);
  assert.match(calls[1].url,/\/orders\?confirm=false$/);
  assert.deepEqual(JSON.parse(calls[1].options.body).items[0].files,[{type:'front',id:5678}]);
  assert.deepEqual(await fulfill(order,libraryConfig,fetcher),expected);
  assert.equal(calls.length,3);
  saved.items[0].files[0].id = 9999;
  await assert.rejects(fulfill(order,libraryConfig,fetcher),{code:'draft_mismatch',retryable:false});
  saved.items[0].files[0].id = 5678;
  saved.items[0].files.push({id:4444,type:'back',status:'ok'});
  await assert.rejects(fulfill(order,libraryConfig,fetcher),{code:'draft_mismatch',retryable:false});
});

test('reconciles a lost response by reference without another create', async () => {
  let created=0, prior=null;
  const fetcher=async (_url, options={}) => {
    if (options.method === 'POST') { created++; prior=draft(); throw Error('lost'); }
    return prior ? response(200,prior) : response(404);
  };
  await assert.rejects(fulfill(order,config,fetcher), {code:'submission_uncertain',retryable:true});
  assert.deepEqual(await fulfill(order,config,fetcher), {id:456,status:'draft',externalId:order.id});
  assert.equal(created,1);
});

test('refuses an existing mismatched draft rather than creating or modifying it', async () => {
  const bad=draft(); bad.items[0].variant_id=1;
  await assert.rejects(fulfill(order,config,async () => response(200,bad)), {code:'draft_mismatch',retryable:false});
});

test('refuses malformed offer or configuration before contacting Printful', async () => {
  const noCall=async () => { assert.fail('provider called'); };
  await assert.rejects(fulfill({...order,offerId:'anything'},config,noCall), {code:'invalid_order'});
  await assert.rejects(fulfill(order,{...config,frontFileUrl:'http://example.com/file.png'},noCall), {code:'configuration_error'});
});

test('reconciles a simultaneous duplicate reference without updating an order', async () => {
  let calls=0;
  const fetcher=async (_url,options) => { calls++; return calls===1 ? response(404) : options.method === 'POST' ? response(400) : response(200,draft()); };
  assert.equal((await fulfill(order,config,fetcher)).id,456);
  assert.equal(calls,3);
});

test('fails closed when lookup fails or draft is on hold', async () => {
  await assert.rejects(fulfill(order,config,async () => response(503)), {code:'provider_unavailable',retryable:true});
  const held=draft(); held.status='onhold';
  await assert.rejects(fulfill(order,config,async () => response(200,held)), {code:'draft_mismatch',retryable:false});
});

test('HTTP boundary rejects missing authentication before provider access', async () => {
  const {handleFulfillment} = await import('./merch-fulfillment.mjs');
  const result = await handleFulfillment({method:'POST', authorization:'Bearer wrong', body:order},config,async () => assert.fail('provider called'));
  assert.deepEqual(result,{status:401,body:{code:'unauthorized',retryable:false}});
});

test('a malformed successful lookup never starts a draft', async () => {
  let calls=0;
  await assert.rejects(fulfill(order,config,async () => { calls++; return response(200,undefined); }), {code:'provider_invalid_response'});
  assert.equal(calls,1);
});

test('an incomplete create response stays retryable for reconciliation', async () => {
  let calls=0;
  await assert.rejects(fulfill(order,config,async () => ++calls === 1 ? response(404) : response(200,undefined)), {code:'submission_uncertain',retryable:true});
});

test('a non-string order reference is rejected before provider access', async () => {
  await assert.rejects(fulfill({...order,id:123},config,async () => assert.fail('provider called')), {code:'invalid_order'});
});

test('authenticated status lookup returns only safe matching order and shipment fields', async () => {
  const {handleFulfillment} = await import('./merch-fulfillment.mjs');
  const provider={id:456,external_id:order.id,status:'fulfilled',recipient:order.recipient,items:draft().items,shipments:[{id:73,tracking_number:'TRACK123',tracking_url:'https://carrier.example/track?id=123',shipped_at:123456}]};
  const calls=[];
  const result=await handleFulfillment({method:'GET',authorization:`Bearer ${config.secret}`,query:{ref:order.id}},config,async (url,options) => { calls.push({url,options}); return response(200,provider); });
  assert.deepEqual(result,{status:200,body:{id:456,externalId:order.id,status:'fulfilled',shipments:[{id:73,tracking:'TRACK123',trackingUrl:'https://carrier.example/track?id=123',status:'shipped'}]}});
  assert.equal(calls.length,1); assert.match(calls[0].url,/\/orders\/@shop_123$/); assert.equal(calls[0].options.method,undefined);
});

test('status lookup rejects unauthenticated, mismatched references and unsafe tracking URLs', async () => {
  const {handleFulfillment} = await import('./merch-fulfillment.mjs');
  const get=(ref=order.id,auth=`Bearer ${config.secret}`) => ({method:'GET',authorization:auth,query:{ref}});
  const noCall=async () => assert.fail('provider called');
  assert.equal((await handleFulfillment(get(order.id,'Bearer bad'),config,noCall)).status,401);
  assert.equal((await handleFulfillment(get('../x'),config,noCall)).status,400);
  const wrong={id:456,external_id:'different',status:'draft',shipments:[]};
  assert.equal((await handleFulfillment(get(),config,async () => response(200,wrong))).body.code,'draft_mismatch');
  const unsafe={id:456,external_id:order.id,status:'fulfilled',shipments:[{id:73,tracking_number:'123',tracking_url:'http://carrier.example',shipped_at:1}]};
  const result=await handleFulfillment(get(),config,async () => response(200,unsafe));
  assert.equal(result.body.shipments[0].trackingUrl,null);
});


test('seasonal fulfillment uses the immutable saved render and rejects changed bytes',async ()=>{
  const original=Buffer.from('production fixture');
  const digest=createHash('sha256').update(original).digest('hex');
  const url='https://season.example/immutable/'+digest+'.png';
  const seasonal={...order,offerId:'bryan-christmas-hat-2026',seasonalFrontFile:{url,digest}};
  const seasonConfig={...config,seasonalAssetOrigin:'https://season.example'};
  let posts=0;
  let bytes=Buffer.from('changed');
  const fetcher=async (address,options)=>{
    if (address===url) return new Response(bytes,{headers:{'Content-Type':'image/png'}});
    if (options.method!=='POST') return response(404);
    posts++;
    const copy=draft();
    copy.items[0].files[0].url=url;
    assert.equal(JSON.parse(options.body).items[0].files[0].url,url);
    return response(200,copy);
  };
  await assert.rejects(fulfill(seasonal,seasonConfig,fetcher),{code:'artwork_rejected'});
  assert.equal(posts,0);
  bytes=original;
  assert.equal((await fulfill(seasonal,seasonConfig,fetcher)).id,456);
  assert.equal(posts,1);
});

test('custom draft uses the saved provider file ID and reconciles by external order reference',async()=>{
 const custom={...order,offerId:'custom-white-m',fileId:42};let created=0,prior;
 const provider=async(_url,options={})=>{
  if(options.method==='POST'){created++;const body=JSON.parse(options.body);assert.deepEqual(body.items[0].files,[{type:'front',id:42}]);prior={...body,id:456,status:'draft'};throw Error('lost response');}
  return prior?response(200,prior):response(404);
 };
 await assert.rejects(fulfill(custom,{...config,allowCustom:true},provider),{code:'submission_uncertain'});
 assert.equal((await fulfill(custom,{...config,allowCustom:true},provider)).id,456);assert.equal(created,1);
 await assert.rejects(fulfill(custom,config,provider),{code:'invalid_order'});
});
