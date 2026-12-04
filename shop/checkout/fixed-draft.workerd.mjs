// Run with MINIFLARE_PATH and FIXED_DRAFT_BUNDLE pointing to local installations.
// All provider traffic is bound to the fake Worker below, never the network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
if (!process.env.MINIFLARE_PATH || !process.env.FIXED_DRAFT_BUNDLE) throw Error('Set MINIFLARE_PATH and FIXED_DRAFT_BUNDLE');
const {Miniflare}=await import(pathToFileURL(process.env.MINIFLARE_PATH));
const secret='s'.repeat(32), ref='a'.repeat(32);
const script=readFileSync(process.env.FIXED_DRAFT_BUNDLE,'utf8').replace(/\/\/# sourceMappingURL=.*$/m,'');
const mf=new Miniflare({workers:[
 {name:'caller',modules:true,script:'export default {fetch(r,e){return e.FIXED.fetch(r)}}',serviceBindings:{FIXED:'fixed'}},
 {name:'fixed',modules:true,script,compatibilityDate:'2026-05-11',compatibilityFlags:['nodejs_compat'],bindings:{FIXED_DRAFT_ENABLED:'true',MERCH_FULFILLMENT_SECRET:secret,PRINTFUL_TOKEN:'fixture',PRINTFUL_STORE_ID:'1',PRINTFUL_FRONT_FILE:'123'},outboundService:'provider'},
 {name:'provider',modules:true,script:`let draft;export default {async fetch(r){if(r.method==='POST'){if(draft) return new Response('duplicate',{status:409});let b=await r.json();if(new URL(r.url).search!=='?confirm=false')return new Response('bad',{status:400});draft={...b,id:17,status:'draft',items:b.items.map(x=>({...x,files:[{type:'default',id:123},{type:'preview'}]})),shipments:[]};return Response.json({result:draft})}return draft?Response.json({result:draft}):new Response('',{status:404})}}`}
]});
try {
 const body={id:ref,offerId:'classic-white-m',quantity:1,recipient:{name:'Test Buyer',address1:'123 Test',city:'Austin',state_code:'TX',zip:'78701',country_code:'US'}};
 const post=token=>mf.dispatchFetch('https://fulfillment.internal/draft',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await post('wrong')).status,401);
 for(let i=0;i<2;i++){const response=await post(secret);assert.equal(response.status,200);assert.deepEqual(await response.json(),{id:17,status:'draft',externalId:ref});}
 const response=await mf.dispatchFetch('https://fulfillment.internal/draft?ref='+ref,{headers:{authorization:'Bearer '+secret}});
 assert.deepEqual(await response.json(),{id:17,externalId:ref,status:'draft',shipments:[]});
 console.log('Workerd binding: unauthorized rejected; fixture create and replay reconciled; status verified.');
} finally {await mf.dispose();}
