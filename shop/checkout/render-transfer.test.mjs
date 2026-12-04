import test from 'node:test';
import assert from 'node:assert/strict';
import {createRenderTransfer,handleRenderTransfer} from './render-transfer.mjs';
const secret='s'.repeat(32),ref='a'.repeat(32),bytes=new Uint8Array([1,2,3]);
const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const db={prepare(){return{bind(){return{first:async()=>({ref,payment_intent:'pi_test',status:'paid_pending_draft',cart_json:JSON.stringify([{customPrint:{renderDigest:digest}}])})}}}}};
const renders={get:async()=>bytes};
test('scoped link serves only the verified paid render before expiry',async()=>{
 const now=1000, url=await createRenderTransfer({origin:'https://stage.test',ref,digest,secret,now,ttl:60});
 const result=await handleRenderTransfer(new Request(url),{db,renders,secret,now:()=>now});
 assert.equal(result.status,200);assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);
 assert.equal((await handleRenderTransfer(new Request(url),{db,renders,secret,now:()=>now+61_000})).status,404);
 const altered=new URL(url);altered.pathname=altered.pathname.replace(digest,'b'.repeat(64));
 assert.equal((await handleRenderTransfer(new Request(altered),{db,renders,secret,now:()=>now})).status,404);
});
test('unpaid, held, mismatched and tampered render data cannot be transferred',async()=>{
 const url=await createRenderTransfer({origin:'https://stage.test',ref,digest,secret,now:1000,ttl:60});
 for(const row of [{ref,status:'awaiting_payment',payment_intent:null,cart_json:'[]'},{ref,status:'review_refund',payment_intent:'pi',cart_json:JSON.stringify([{customPrint:{renderDigest:digest}}])}]) {
  const badDb={prepare(){return{bind(){return{first:async()=>row}}}}};
  assert.equal((await handleRenderTransfer(new Request(url),{db:badDb,renders,secret,now:()=>1000})).status,404);
 }
 assert.equal((await handleRenderTransfer(new Request(url),{db,renders:{get:async()=>new Uint8Array([9])},secret,now:()=>1000})).status,404);
});
