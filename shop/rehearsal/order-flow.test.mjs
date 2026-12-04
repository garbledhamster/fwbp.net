import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openRehearsal } from './order-flow.mjs';

const secret = 'local-proof-only';
const time = 1800000000;
const cart = [{ product:'tee', model:108, color:'White', size:'M', variantId:4874, quantity:1,
  prints:[{label:'Front',art:'fwbp-classic',geometry:{x:50,y:40,size:40}}] }];

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fwbp-proof-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const sessions = new Map();
  const drafts = new Map();
  let failAfterCreate = false;
  let createCalls = 0;
  const options = {
    secret, now:() => time,
    stripe:{ retrieve:id => sessions.get(id) },
    printful:{
      find:id => drafts.get(id),
      create:body => {
        createCalls++;
        const draft = {id:'mock-draft',status:'draft',body};
        drafts.set(body.external_id,draft);
        if (failAfterCreate) throw Error('Connection lost after draft creation');
        return draft;
      },
    },
  };
  const opened = [];
  const open = () => {
    const orderFlow = openRehearsal(join(dir, 'orders.sqlite'),options);
    opened.push(orderFlow);
    return orderFlow;
  };
  t.after(() => opened.forEach(flow => flow.close()));
  const flow = open();
  const id = 'rehearsal-1';
  const session = { id:'cs_test_proof', livemode:false, payment_status:'paid', currency:'usd', amount_total:3295 };
  flow.start({ id, sessionId:session.id, cart, address:{name:'Test Customer',address1:'19749 Dearborn St',city:'Chatsworth',state_code:'CA',zip:'91311',country_code:'US'} });
  sessions.set(session.id, session);
  const payload = (id, type = 'checkout.session.completed', overrides = {}) => JSON.stringify({
    id, type, livemode:false, data:{object:{id:session.id}}, ...overrides,
  });
  const signature = (body, timestamp = time) => `t=${timestamp},v1=${createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex')}`;
  const send = (id, type) => {
    const body = payload(id,type);
    return flow.receive(body,signature(body));
  };
  return {flow, id, session, open, payload, signature, send, drafts,
    createCalls:() => createCalls, loseResponse:() => { failAfterCreate = true; }};
}

test('the checkout return does not mark an order paid or send it to Printful', t => {
  const {flow,id,drafts} = setup(t);
  assert.equal(flow.read(id).status,'awaiting_payment');
  assert.throws(() => flow.makeDraft(id), /paid order required/i);
  assert.equal(drafts.size,0);
});

test('paid test webhook creates one draft with the exact variant and layout snapshot', t => {
  const {flow,id,send,open,drafts,createCalls} = setup(t);
  assert.equal(send('evt_paid'),'paid');
  const worker = open();
  assert.equal(worker.read(id).status,'paid_pending_draft');
  assert.equal(worker.makeDraft(id).status,'draft');
  assert.equal(send('evt_paid'),'duplicate');
  assert.equal(send('evt_second_success','checkout.session.async_payment_succeeded'),'already_paid');
  assert.equal(worker.makeDraft(id).status,'draft');
  const draft = drafts.get(id);
  assert.deepEqual(draft.body.items,[{variant_id:4874,quantity:1,files:[{type:'front',id:'SIMULATED_CLASSIC_FRONT_FILE'}]}]);
  assert.equal(draft.body.confirm,false);
  assert.deepEqual(worker.read(id).cart[0].prints,cart[0].prints);
  assert.equal(createCalls(),1);
});

test('tampering, stale signatures, and live-mode events leave orders unpaid', t => {
  const {flow,id,payload,signature,drafts} = setup(t);
  const body = payload('evt_bad');
  assert.throws(() => flow.receive(body+' ',signature(body)),/invalid signature/i);
  assert.throws(() => flow.receive(body,signature(body,time-301)),/invalid signature/i);
  const live = payload('evt_live','checkout.session.completed',{livemode:true});
  assert.throws(() => flow.receive(live,signature(live)),/test mode required/i);
  assert.equal(flow.read(id).status,'awaiting_payment');
  assert.equal(drafts.size,0);
});

test('declines and unpaid sessions stay queued for payment, then a verified late success can proceed', t => {
  const {flow,id,send,session,drafts} = setup(t);
  session.payment_status='unpaid';
  assert.equal(send('evt_decline','checkout.session.async_payment_failed'),'ignored');
  assert.equal(send('evt_pending'),'unpaid');
  assert.equal(drafts.size,0);
  session.payment_status='paid';
  session.amount_total=100;
  assert.throws(() => send('evt_mismatch','checkout.session.async_payment_succeeded'),/amount or currency/i);
  assert.equal(flow.read(id).status,'awaiting_payment');
  session.amount_total=3295;
  assert.equal(send('evt_late','checkout.session.async_payment_succeeded'),'paid');
  assert.equal(flow.makeDraft(id).status,'draft');
});

test('a retry reconciles a timed-out draft using the stored order reference', t => {
  const {flow,id,send,open,loseResponse,createCalls} = setup(t);
  send('evt_paid');
  loseResponse();
  assert.throws(() => flow.makeDraft(id),/connection lost/i);
  const worker = open();
  assert.equal(worker.read(id).status,'paid_pending_draft');
  assert.equal(worker.makeDraft(id).id,'mock-draft');
  assert.equal(createCalls(),1);
});

test('canceled sessions and mismatched or non-merch variants cannot reach a draft', t => {
  const {flow,id,send,drafts,session} = setup(t);
  const unpaidSession = flow.read(id);
  assert.equal(unpaidSession.status,'awaiting_payment');
  session.payment_status='unpaid';
  assert.equal(send('evt_expired','checkout.session.expired'),'canceled');
  session.payment_status='paid';
  assert.equal(send('evt_late_success'),'review_canceled');
  assert.throws(() => flow.makeDraft(id),/paid order required/i);
  for (const fields of [{product:'tackle'},{variantId:4873},{quantity:0},{quantity:1.5},{prints:[]}]) {
    assert.throws(() => flow.start({id:'invalid',sessionId:'cs_test_invalid',cart:[{...cart[0],...fields}]}),/unsupported cart/i);
  }
  assert.equal(drafts.size,0);
});

test('refunded and disputed rehearsal orders stop draft work and stay reviewable', t => {
  const {flow,id,send,drafts} = setup(t);
  send('evt_paid');
  assert.equal(flow.hold(id,'refund').status,'review_refund');
  assert.throws(() => flow.makeDraft(id),/paid order required/i);
  assert.equal(send('evt_repeat','checkout.session.async_payment_succeeded'),'review_refund');
  assert.equal(flow.hold(id,'dispute').status,'review_dispute');
  assert.equal(drafts.size,0);
});
