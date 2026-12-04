import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCustomerArt} from './customer-art-route.mjs';
import {createCustomerArtService} from './customer-art.mjs';

test('private session can upload and read; another session cannot read',async()=>{
 const objects=new Map();
 const service=createCustomerArtService({storage:{async put(k,value,metadata){objects.set(k,{value,metadata})},async get(k){return objects.get(k)}},inspect:async()=>({format:'png',width:3000,height:3600})});
 const count=new Map(); const runtime={service,async consume(owner){count.set(owner,(count.get(owner)||0)+1);return count.get(owner)<=5}};
 const call=(path,init={})=>handleCustomerArt(new Request('https://stage.test'+path,init),{origin:'https://stage.test',runtime});
 const session=await call('/api/customer-art/session',{method:'POST',headers:{origin:'https://stage.test'}});
 const cookie=session.headers.get('set-cookie').split(';')[0];
 const uploaded=await call('/api/customer-art/uploads',{method:'POST',headers:{origin:'https://stage.test',cookie,'content-type':'image/png','x-print-permission':'yes'},body:new Uint8Array([137])});
 assert.equal(uploaded.status,201); const {id}=await uploaded.json();
 const read=await call('/api/customer-art/uploads/'+id,{headers:{cookie}}); assert.equal(read.status,200);
 const stranger=await call('/api/customer-art/uploads/'+id,{headers:{cookie:'__Host-customer_art='+('b'.repeat(64))}}); assert.equal(stranger.status,404);
 const bad=await call('/api/customer-art/uploads',{method:'POST',headers:{origin:'https://evil.test',cookie,'content-type':'image/png','x-print-permission':'yes'},body:new Uint8Array([137])}); assert.equal(bad.status,403);
});

test('missing runtime fails closed and request bounds and rate gate run before storage',async()=>{
 const call=(path,init,runtime)=>handleCustomerArt(new Request('https://stage.test'+path,init),{origin:'https://stage.test',runtime});
 assert.equal((await call('/api/customer-art/session',{method:'POST',headers:{origin:'https://stage.test'}},null)).status,503);
 const cookie='__Host-customer_art='+('a'.repeat(64)); let uploads=0,allow=false;
 const runtime={service:{async upload(){uploads++}},async consume(){return allow}};
 const init={method:'POST',headers:{origin:'https://stage.test',cookie,'content-type':'image/png','x-print-permission':'yes','content-length':String(20*1024*1024+1)},body:new Uint8Array([137])};
 assert.equal((await call('/api/customer-art/uploads',init,runtime)).status,429);
 allow=true;
 assert.equal((await call('/api/customer-art/uploads',init,runtime)).status,400);
 assert.equal(uploads,0);
});
