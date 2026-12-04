import test from 'node:test';
import assert from 'node:assert/strict';

const load = () => import('./operations.mjs');
const token = 'private-operations-token-with-32-characters';
const auth = { authorization: `Bearer ${token}` };
function fixture() {
  const orders = new Map([['order-1', { id:'order-1', sessionId:'cs_test_1', paymentId:'pi_test_1', status:'paid_pending_draft', draftId:'draft-1', reason:'file rejected', shipments:[{ id:'shipment-1', tracking:'TRACK123' }] }]]);
  let orderIntakeOpen = true; let draftsPaused = false;
  return {
    async getOrder(id) { return orders.get(id); },
    async holdOrder(id, reason) { const order = orders.get(id); if (!order) return null; order.status = `review_${reason}`; order.reason = reason; return order; },
    async getControls() { return { orderIntakeOpen, draftsPaused }; },
    async setOrderIntakeOpen(value) { orderIntakeOpen = value; return { orderIntakeOpen, draftsPaused }; },
    async setDraftsPaused(value) { draftsPaused = value; return { orderIntakeOpen, draftsPaused }; },
  };
}
const request = (path, options = {}) => new Request(`https://example.test/private/operations${path}`, options);

test('operator API fails closed when credentials are absent or wrong', async () => {
  const { handleOperations } = await load();
  const store = fixture();
  for (const [env, headers] of [[{}, auth], [{ OPERATIONS_TOKEN: token }, {}], [{ OPERATIONS_TOKEN: token }, {authorization:'Bearer incorrect'}]]) {
    assert.equal((await handleOperations(request('/orders/order-1', {headers}), env, {store})).status, 401);
  }
});

test('authorized lookup exposes stable references and next action without shipping address', async () => {
  const { handleOperations } = await load();
  const store = fixture();
  const res = await handleOperations(request('/orders/order-1', {headers:auth}), {OPERATIONS_TOKEN:token}, {store});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.order.id, 'order-1');
  assert.equal(data.order.paymentId, 'pi_test_1');
  assert.equal(data.order.draftId, 'draft-1');
  assert.equal(data.order.reason, 'file rejected');
  assert.equal(data.order.shipments[0].tracking, 'TRACK123');
  assert.ok(data.nextAction);
  assert.equal(data.order.address, undefined);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('checkout can be closed independently while order lookup and confirmation pause remain available', async () => {
  const { handleOperations } = await load();
  const store = fixture();
  const deps = {store};
  const env = {OPERATIONS_TOKEN:token};
  const res = await handleOperations(request('/controls/checkout', {method:'POST', headers:{...auth,'content-type':'application/json'}, body:JSON.stringify({open:false})}), env, deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {orderIntakeOpen:false, draftsPaused:false, confirmationPaused:true});
  const controls = await handleOperations(request('/controls', {headers:auth}), env, deps);
  assert.deepEqual(await controls.json(), {orderIntakeOpen:false, draftsPaused:false, confirmationPaused:true});
  assert.equal((await handleOperations(request('/orders/order-1', {headers:auth}), env, deps)).status, 200);
});

test('refund and dispute place an order on hold and retry cannot run while held', async () => {
  const { handleOperations } = await load();
  const store = fixture(); let retries = 0;
  const deps = {store, retryDraft: async () => { retries++; }};
  const env = {OPERATIONS_TOKEN:token};
  const hold = await handleOperations(request('/orders/order-1/hold', {method:'POST', headers:{...auth,'content-type':'application/json'}, body:JSON.stringify({reason:'refund'})}), env, deps);
  assert.equal(hold.status, 200);
  assert.equal((await hold.json()).order.status, 'review_refund');
  const retry = await handleOperations(request('/orders/order-1/retry', {method:'POST',headers:auth}), env, deps);
  assert.equal(retry.status, 409);
  assert.equal(retries, 0);
});

test('retry delegates reconciliation for a paid exception and never for an unpaid order', async () => {
  const { handleOperations } = await load();
  const store = fixture(); let retried;
  const deps = {store, retryDraft: async id => { retried = id; return {id:'draft-1'}; }};
  const env = {OPERATIONS_TOKEN:token};
  const retry = await handleOperations(request('/orders/order-1/retry', {method:'POST',headers:auth}), env, deps);
  assert.equal(retry.status, 200);
  assert.equal(retried, 'order-1');
  (await store.getOrder('order-1')).status = 'awaiting_payment';
  assert.equal((await handleOperations(request('/orders/order-1/retry', {method:'POST',headers:auth}), env, deps)).status, 409);
});

 test('draft creation can be paused independently of intake and confirmation', async () => {
  const { handleOperations } = await load();
  const store = fixture(); const env = {OPERATIONS_TOKEN:token};
  const response = await handleOperations(request('/controls/drafts', {method:'POST', headers:{...auth,'content-type':'application/json'}, body:JSON.stringify({paused:true})}), env, {store});
  assert.deepEqual(await response.json(), {orderIntakeOpen:true, draftsPaused:true, confirmationPaused:true});
  let calls = 0;
  const retry = await handleOperations(request('/orders/order-1/retry', {method:'POST',headers:auth}), env, {store, retryDraft:async () => { calls++; }});
  assert.equal(retry.status, 409); assert.equal(calls, 0);
});

test('lookup exposes checkout schema references while withholding recipient and cart', async () => {
  const { handleOperations } = await load();
  const store = fixture();
  store.getOrder = async () => ({ref:'shop-123', sessionId:'cs_test_1', paymentIntent:'pi_test_1', status:'paid_pending_draft', address:{name:'Private'}, cart:{secret:'private'}});
  const res = await handleOperations(request('/orders/shop-123',{headers:auth}), {OPERATIONS_TOKEN:token}, {store});
  assert.deepEqual((await res.json()).order, {ref:'shop-123',sessionId:'cs_test_1',paymentIntent:'pi_test_1',status:'paid_pending_draft'});
});

test('dispute hold preserves production references and directs manual reconciliation', async () => {
  const { handleOperations } = await load(); const store = fixture();
  const order = await store.getOrder('order-1'); order.fulfillmentStatus = 'in_production';
  const res = await handleOperations(request('/orders/order-1/hold', {method:'POST',headers:auth,body:JSON.stringify({reason:'dispute'})}), {OPERATIONS_TOKEN:token}, {store});
  const data = await res.json();
  assert.equal(data.order.status, 'review_dispute');
  assert.equal(data.order.draftId, 'draft-1');
  assert.match(data.nextAction, /fulfillment and payment status/);
});

test('unknown routes cannot unpause confirmations and missing controls fail safe', async () => {
  const { handleOperations } = await load(); const store = fixture();
  const env = {OPERATIONS_TOKEN:token};
  const response = await handleOperations(request('/controls/confirmation', {method:'POST', headers:auth,body:'{"paused":false}'}), env, {store});
  assert.equal(response.status, 404);
  store.getControls = async () => ({});
  const controls = await handleOperations(request('/controls', {headers:auth}), env, {store});
  assert.deepEqual(await controls.json(), {orderIntakeOpen:false,draftsPaused:true,confirmationPaused:true});
});

test('only authenticated staff can retrieve a verified paid source',async()=>{
 const {handleOperations}=await load();const env={OPERATIONS_TOKEN:token};
 const data=new Uint8Array([137,80,78,71]);let reads=0;
 const deps={store:fixture(),readSource:async()=>{reads++;return {bytes:data,contentType:'image/png'}}};
 const path='/orders/'+'a'.repeat(32)+'/source';
 const denied=await handleOperations(request(path),env,deps);assert.equal(denied.status,401);assert.equal(reads,0);
 const result=await handleOperations(request(path,{headers:auth}),env,deps);
 assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/png');assert.deepEqual(new Uint8Array(await result.arrayBuffer()),data);
});
