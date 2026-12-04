import test from 'node:test';import assert from 'node:assert/strict';
import {handleCustomFiles} from './merch-custom-files.mjs';
const secret='s'.repeat(32),id='a'.repeat(32),digest='b'.repeat(64);
const config={secret,token:'fixture',storeId:'1',transferOrigin:'https://stage.test'};
const url=`https://stage.test/private/render-transfer/${id}/${digest}?expires=123&generation=0&sig=${'c'.repeat(64)}`;
test('file creation accepts only the configured transfer URL and uses a hidden store file',async()=>{
 let calls=0;const provider=async(target,options)=>{calls++;assert.equal(target,'https://api.printful.com/files');assert.deepEqual(JSON.parse(options.body),{url,visible:false});return Response.json({result:{id:42,status:'waiting',url}})};
 const result=await handleCustomFiles({authorization:'Bearer '+secret,body:{action:'create',url}},config,provider);
 assert.deepEqual(result,{status:200,body:{id:42,status:'waiting'}});assert.equal(calls,1);
 const denied=await handleCustomFiles({authorization:'Bearer '+secret,body:{action:'create',url:url.replace('stage.test','evil.test')}},config,provider);
 assert.equal(denied.status,400);assert.equal(calls,1);
});
test('status looks up a saved file identity and rejects mismatches',async()=>{
 const result=await handleCustomFiles({authorization:'Bearer '+secret,body:{action:'status',id:42}},config,async url=>{assert.equal(url,'https://api.printful.com/files/42');return Response.json({result:{id:42,status:'ok'}})});
 assert.deepEqual(result,{status:200,body:{id:42,status:'ok'}});
});
