import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareCustomerPrint} from './customer-print.mjs';
import {readStockPrint} from './print-stock.mjs';
import {approvedTemplate} from './custom-template.mjs';

const owner='a'.repeat(64), id='b'.repeat(32);
const cart=()=>({product:'tee',model:108,color:'White',size:'M',variantId:4874,quantity:1,placement:'front',layers:[{art:'upload:'+id,geometry:{x:50,y:50,size:50,rotation:0,opacity:100}}]});
const template={version:'fixture-template',widthInches:12,heightInches:16,minDpi:150};
function deps() {
 const saved=new Map();
 return {saved,art:{read:async({owner:who,id:which})=>who===owner && which===id ? {bytes:new Uint8Array([1,2,3]),width:2400,height:3200,contentType:'image/png'} : null},template,
  composite:async({layers})=>new Uint8Array([layers[0].bytes[0],10]),
  renders:{async put(key,bytes){saved.set(key,new Uint8Array(bytes))}}};
}
test('snapshot binds owned source, variant, placement, geometry and immutable render digest',async()=>{
 const d=deps(), input=cart(); const result=await prepareCustomerPrint({owner,line:input,...d});
 assert.equal(result.snapshot.variantId,4874); assert.equal(result.snapshot.placement,'front');
 assert.equal(result.snapshot.layers[0].geometry.size,50); assert.match(result.renderDigest,/^[a-f0-9]{64}$/);
 assert.deepEqual(d.saved.get(result.renderDigest),new Uint8Array([1,10]));
 input.layers[0].geometry.size=1; assert.equal(result.snapshot.layers[0].geometry.size,50);
 const changed=cart(); changed.layers[0].geometry.x=40;
 assert.notEqual((await prepareCustomerPrint({owner,line:changed,...d})).layoutDigest,result.layoutDigest);
});
test('rejects unowned uploads, unsupported variants, invalid bounds and insufficient effective resolution',async()=>{
 const d=deps();
 await assert.rejects(prepareCustomerPrint({owner:'c'.repeat(64),line:cart(),...d}));
 for(const change of [l=>l.variantId=1,l=>l.layers[0].geometry.x=0,l=>l.layers[0].geometry.size=0]){const line=cart();change(line);await assert.rejects(prepareCustomerPrint({owner,line,...d}));}
 const small=deps(); small.art.read=async()=>({bytes:new Uint8Array([1]),width:100,height:100,contentType:'image/png'});
 await assert.rejects(prepareCustomerPrint({owner,line:cart(),...small}));
});

test('production template permits 200 effective dpi and rejects a pixel below it',async()=>{
 const line=cart();
 const d=deps();
 d.template={...approvedTemplate,version:'production-200dpi'};
 let pixels=1199;
 d.art.read=async()=>({bytes:new Uint8Array([1]),width:pixels,height:pixels,contentType:'image/png'});
 await assert.rejects(prepareCustomerPrint({owner,line,...d,validateOnly:true}),/resolution/);
 pixels=1200;
 assert.deepEqual(await prepareCustomerPrint({owner,line,...d,validateOnly:true}),{quoteReady:true});
});

test('stored render must still match the paid digest before handoff',async()=>{
 const {readVerifiedRender}=await import('./customer-print.mjs');
 const d=deps(); d.renders.get=async key=>d.saved.get(key);
 const prepared=await prepareCustomerPrint({owner,line:cart(),...d});
 assert.deepEqual(await readVerifiedRender(d.renders,prepared.renderDigest),new Uint8Array([1,10]));
 d.saved.set(prepared.renderDigest,new Uint8Array([9]));
 await assert.rejects(readVerifiedRender(d.renders,prepared.renderDigest));
});

test('render pixel dimensions are included in the immutable template snapshot',async()=>{
 const d=deps();d.template={...template,widthPixels:3600,heightPixels:4800};
 const first=await prepareCustomerPrint({owner,line:cart(),...d});
 d.template={...d.template,widthPixels:2400,heightPixels:3200};
 const second=await prepareCustomerPrint({owner,line:cart(),...d});
 assert.notEqual(first.layoutDigest,second.layoutDigest);
 assert.equal(first.snapshot.template.widthPixels,3600);
});

test('custom and approved stock layers keep their order, while quote never writes a render',async()=>{
  const input=cart();
  input.layers.push({art:'river-stripe-spoon-v1',artworkVersion:1,geometry:{x:65,y:55,size:20,rotation:0,opacity:100}});
  const d=deps();
  const stock=async id=>id==='river-stripe-spoon-v1'?{version:1,bytes:new Uint8Array([5]),width:1800,height:3600,contentType:'image/png'}:null;
  let renders=0;
  const composite=async ({layers})=>{renders++;return new Uint8Array(layers.map(layer=>layer.bytes[0]));};
  assert.deepEqual(await prepareCustomerPrint({owner,line:input,...d,stock,composite,validateOnly:true}),{quoteReady:true});
  assert.equal(d.saved.size,0);
  assert.equal(renders,0);
  const paid=await prepareCustomerPrint({owner,line:input,...d,stock,composite});
  assert.deepEqual(paid.snapshot.layers.map(layer=>layer.art),['upload:'+id,'river-stripe-spoon-v1']);
  assert.deepEqual(d.saved.get(paid.renderDigest),new Uint8Array([1,5]));
  input.layers[1].artworkVersion=2;
  await assert.rejects(prepareCustomerPrint({owner,line:input,...d,stock,composite}),/Artwork unavailable/);
});

test('the fixed gold FWBP.NET overlay uses the same image in the picker and print quote',async()=>{
  const origin='https://owner.example';
  const path='/assets/fwbp-dot-net.png';
  const bytes=await readFile(new URL('../storefront'+path,import.meta.url));
  const env={CHECKOUT_ORIGIN:origin,ASSETS:{async fetch(request){
    assert.equal(request.url,origin+path);
    return new Response(bytes);
  }}};
  const mark=await readStockPrint('fwbp-dot-net-v1',env);
  assert.deepEqual([mark.width,mark.height,mark.version],[2400,768,1]);
  const line=cart();
  line.layers.push({art:'fwbp-dot-net-v1',artworkVersion:1,geometry:{x:50,y:14,size:60,rotation:0,opacity:100}});
  const result=await prepareCustomerPrint({owner,line,...deps(),stock:id=>readStockPrint(id,env),validateOnly:true});
  assert.deepEqual(result,{quoteReady:true});
});
