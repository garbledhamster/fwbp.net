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

test('owner sweatshirt creates and reconciles only the pinned two-placement draft',async()=>{
 const owner={...order,offerId:'owner-sweatshirt-charcoal-l-v1',pinnedFiles:{front:101,back:202}};
 const settings={...env,OWNER_SWEATSHIRT_DRAFT_ENABLED:'true',OWNER_SWEATSHIRT_FILES_JSON:JSON.stringify({front:101,back:202})};
 let saved,posts=0;
 const app=createFixedDraftService({fetcher:async(url,options={})=>{
  if(options.method==='POST') {posts++;assert.equal(url,'https://api.printful.com/orders?confirm=false');const sent=JSON.parse(options.body);assert.deepEqual(sent.items,[{variant_id:16884,quantity:1,files:[{type:'front',id:101},{type:'back',id:202}]}]);saved={...sent,id:42,status:'draft'};saved.items[0].files=saved.items[0].files.map(f=>({...f,type:f.type==='front'?'default':f.type,status:'ok',width:2400,height:3200,dpi:200}));return Response.json({result:saved});}
  return saved?Response.json({result:saved}):new Response('',{status:404});
 }});
 assert.equal((await app.fetch(req(owner),env)).status,400);
 assert.equal((await app.fetch(req(owner),settings)).status,200);
 assert.equal((await app.fetch(req(owner),settings)).status,200);assert.equal(posts,1);
 saved.items[0].files[1].id=101;
 assert.equal((await app.fetch(req(owner),settings)).status,409);assert.equal(posts,1);
});

test('owner sweatshirt rejects untrusted files, wrong quantity and invalid configuration before provider access',async()=>{
 const owner={...order,offerId:'owner-sweatshirt-charcoal-l-v1',pinnedFiles:{front:101,back:202}};
 const settings={...env,OWNER_SWEATSHIRT_DRAFT_ENABLED:'true',OWNER_SWEATSHIRT_FILES_JSON:'{"front":101,"back":202}'};
 const app=createFixedDraftService({fetcher:async()=>assert.fail('provider called')});
 for(const body of [{...owner,quantity:2},{...owner,fileId:101},{...owner,files:[101,202]}]) assert.equal((await app.fetch(req(body),settings)).status,400);
 for(const value of ['bad','{"front":101}','{"front":101,"back":101}','{"front":"101","back":202}','{"front":101,"back":202,"variant":16884}']) assert.equal((await app.fetch(req(owner),{...settings,OWNER_SWEATSHIRT_FILES_JSON:value})).status,503);
 assert.equal((await app.fetch(req({...owner,pinnedFiles:{front:101,back:303}}),settings)).status,503);
});

test('owner sweatshirt rejects mismatched provider draft details and failed artwork',async()=>{
 const owner={...order,offerId:'owner-sweatshirt-charcoal-l-v1',pinnedFiles:{front:101,back:202}};
 const settings={...env,OWNER_SWEATSHIRT_DRAFT_ENABLED:'true',OWNER_SWEATSHIRT_FILES_JSON:'{"front":101,"back":202}'};
 const metadata={status:'ok',width:2400,height:3200,dpi:200};
 const good=()=>({id:42,external_id:ref,status:'draft',recipient,items:[{variant_id:16884,quantity:1,files:[{type:'front',id:101,...metadata},{type:'back',id:202,...metadata}]}]});
 const mutations=[d=>d.status='pending',d=>d.items[0].variant_id=4874,d=>d.items[0].quantity=2,d=>d.items[0].files.reverse().forEach((f,i)=>f.type=i?'back':'front'),d=>d.items[0].files.pop(),d=>d.items[0].files.push({type:'sleeve',id:303}),d=>d.items[0].files[1].status='failed',d=>d.items[0].files[1].dpi=199,d=>d.items[0].files[1].width=1800];
 for(const mutate of mutations){const draft=good();mutate(draft);const app=createFixedDraftService({fetcher:async()=>Response.json({result:draft})});const result=await app.fetch(req(owner),settings);assert.equal(result.status,409);}
});
