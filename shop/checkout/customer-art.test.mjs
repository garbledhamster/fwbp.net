import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomerArtService } from './customer-art.mjs';

function fixture() {
  const objects=new Map();
  const storage={async put(key,value,metadata) { objects.set(key,{value:new Uint8Array(value),metadata}); }, async get(key) { return objects.get(key) ?? null; }};
  const service=createCustomerArtService({storage,inspect:async bytes => bytes[0]===137 ? {format:'png',width:3000,height:3600} : bytes[0]===255 ? {format:'jpeg',width:2400,height:3000} : null, now:()=>1000});
  return {service,objects};
}
const owner='a'.repeat(64), other='b'.repeat(64);

test('private upload preserves bytes and is readable only by its owner before expiry',async()=>{
  const {service}=fixture();
  const bytes=new Uint8Array([137,80,78,71]);
  const file=await service.upload({owner,bytes,contentType:'image/png',permission:true});
  assert.match(file.id,/^[a-f0-9]{32}$/);
  assert.deepEqual([file.width,file.height,file.contentType],[3000,3600,'image/png']);
  assert.deepEqual((await service.read({owner,id:file.id})).bytes,bytes);
  assert.equal(await service.read({owner:other,id:file.id}),null);
});

test('rejects missing permission, invalid files, mismatched type and oversized input',async()=>{
  const {service}=fixture();
  for (const args of [
    {bytes:new Uint8Array([137]),contentType:'image/png',permission:false},
    {bytes:new Uint8Array([0]),contentType:'image/png',permission:true},
    {bytes:new Uint8Array([255]),contentType:'image/png',permission:true},
    {bytes:new Uint8Array(20*1024*1024+1),contentType:'image/png',permission:true},
    {bytes:new Uint8Array([137]),contentType:'image/svg+xml',permission:true},
  ]) await assert.rejects(service.upload({owner,...args}));
});

test('inspector must decode safely and dimensions are bounded',async()=>{
  for (const inspected of [null,{format:'png',width:0,height:20},{format:'png',width:100000,height:100000},{format:'png',width:1.5,height:4}]) {
    const service=createCustomerArtService({storage:{put(){throw Error('must not store')},get(){}},inspect:async()=>inspected});
    await assert.rejects(service.upload({owner,bytes:new Uint8Array([137]),contentType:'image/png',permission:true}));
  }
});

 test('unpaid artwork becomes inaccessible after the retention window',async()=>{
  let clock=0; const objects=new Map();
  const storage={async put(key,value,metadata){objects.set(key,{value,metadata})},async get(key){return objects.get(key)}};
  const service=createCustomerArtService({storage,inspect:async()=>({format:'jpeg',width:2400,height:3000}),now:()=>clock});
  const uploaded=await service.upload({owner,bytes:new Uint8Array([255]),contentType:'image/jpeg',permission:true});
  clock=30*24*60*60*1000;
  assert.equal(await service.read({owner,id:uploaded.id}),null);
});

test('R2 adapter stores only private objects and rejects overwrites',async()=>{
  const {createR2CustomerArtStorage}=await import('./customer-art.mjs');
  let saved;
  const bucket={
    async put(key,value,options) { saved={key,value,options}; return {etag:'fixture'}; },
    async get(key) { return key===saved.key ? {customMetadata:saved.options.customMetadata,arrayBuffer:async()=>saved.value.buffer} : null; }
  };
  const storage=createR2CustomerArtStorage(bucket);
  const service=createCustomerArtService({storage,inspect:async()=>({format:'png',width:3000,height:3600}),now:()=>1000});
  const input=new Uint8Array([137,80,78,71]);
  const file=await service.upload({owner,bytes:input,contentType:'image/png',permission:true});
  assert.deepEqual(saved.options.onlyIf,{etagDoesNotMatch:'*'});
  assert.equal(saved.options.httpMetadata.contentType,'image/png');
  assert.deepEqual((await service.read({owner,id:file.id})).bytes,input);
  assert.equal(await service.read({owner:other,id:file.id}),null);
});
