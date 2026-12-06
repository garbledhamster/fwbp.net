import test from 'node:test';
import assert from 'node:assert/strict';

const module = await import('./worker.mjs').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

test('checkout remains closed when the private environment is not enabled', async () => {
  assert.equal(typeof module.handleCheckout, 'function', 'checkout route handler exists');
  const response = await module.handleCheckout(new Request('https://private.example/api/checkout/start', {method:'POST'}), {});
  assert.equal(response.status, 503);
});

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

function setup(t) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./001-checkout.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('./010-invoices.sql', import.meta.url), 'utf8'));
  t.after(() => sqlite.close());
  let queue = Promise.resolve();
  const db = { prepare(sql) { return { bind(...args) { return {
    async run() { const result=sqlite.prepare(sql).run(...args); return {meta:{changes:Number(result.changes)}}; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return {results:sqlite.prepare(sql).all(...args)}; },
  }; } }; }, batch(stmts) { const next=queue.then(async()=>{ sqlite.exec('BEGIN'); try { const out=[]; for (const s of stmts) out.push(await s.run()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } }); queue=next.catch(()=>{}); return next; } };
  const env={CHECKOUT_ENABLED:'true',CHECKOUT_ORIGIN:'https://private.example',CHECKOUT_DB:db,STRIPE_SECRET_KEY:'sk_test_fake',STRIPE_WEBHOOK_SECRET:'whsec_test'};
  const session={id:'cs_test_123',livemode:false,mode:'payment',payment_status:'unpaid',currency:'usd',amount_total:3295,client_reference_id:null,payment_intent:'pi_test_123',collected_information:{shipping_details:{name:'Test',address:{line1:'123 Test',city:'Austin',state:'TX',postal_code:'78701',country:'US'}}}};
  let created;
  const refundKeys = new Set();
  const clock = {now:Date.now()};
  const paymentIntent={id:'pi_test_123',livemode:false,status:'succeeded',amount:3295,amount_received:3295,currency:'usd',latest_charge:'ch_test_123'};
  const charge={id:'ch_test_123',livemode:false,payment_intent:'pi_test_123',amount:3295,amount_refunded:0,currency:'usd',paid:true,captured:true,disputed:false};
  const oldFetch=globalThis.fetch;
  globalThis.fetch=async (url,init={})=>{
    assert.equal(init.headers.Authorization,`Bearer ${env.STRIPE_SECRET_KEY}`);
    if (String(url).endsWith('/checkout/sessions') && init.method==='POST') {
      created=new URLSearchParams(init.body); session.client_reference_id=created.get('client_reference_id');
      if (created.has('expires_at')) session.expires_at=Number(created.get('expires_at'))+(clock.expiryOffset || 0);
      return Response.json({...session,url:'https://checkout.stripe.com/c/pay/test'});
    }
    if (String(url).endsWith('/checkout/sessions/'+session.id)) return Response.json(session);
    if (String(url).endsWith('/payment_intents/pi_test_123')) return Response.json(paymentIntent);
    if (String(url).endsWith('/charges/ch_test_123')) return Response.json(charge);
    if (String(url).endsWith('/refunds')) {
      const key=init.headers['Idempotency-Key'];
      assert.match(key,/^christmas-cutoff-[a-f0-9]{32}$/);
      refundKeys.add(key);
      return Response.json({id:'re_fixture',charge:charge.id,status:'succeeded'});
    }
    if (String(url).endsWith('/disputes/du_test_123')) return Response.json({id:'du_test_123',livemode:false,charge:'ch_test_123'});
    return new Response('',{status:404});
  };
  t.after(()=>{globalThis.fetch=oldFetch});
  const cart=[{product:'tee',model:108,color:'White',size:'M',variantId:4874,quantity:1,prints:[{label:'Front',art:'fwbp-classic',geometry:{x:83.333,y:16.667,size:16},ink:'Black'},{label:'Back',art:'',geometry:null,ink:null}]}];
  const start=async (value=cart,{shipping,customPrint,path='start',headers={}}={})=>module.handleCheckout(new Request('https://private.example/api/checkout/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://private.example',...headers},body:JSON.stringify({cart:value,shipping})}),env,{now:()=>clock.now,customPrint});
  const event=async (id,type='checkout.session.completed',extra={})=>{
    const body=JSON.stringify({id,type,livemode:false,created:charge.created,data:{object:{id:session.id}},...extra});
    const ts=Math.floor(Date.now()/1000);
    const sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
    return module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':`t=${ts},v1=${sig}`},body}),env);
  };
  return {env,session,paymentIntent,charge,cart,start,event,created:()=>created,sqlite,clock,refundKeys};
}

test('paid quote and start reject unfamiliar composition before legacy normalization',async t=>{
 const f=setup(t), upload='a'.repeat(32);
 const options={headers:{Cookie:'__Host-customer_art='+'b'.repeat(64)},customPrint:{prepare:async()=>({quoteReady:true})}};
 const cart=structuredClone(f.cart);
 cart[0].prints[0]={label:'Front',art:'upload:'+upload,geometry:{x:50,y:50,size:50},ink:null,
   layers:[{id:'base',art:'upload:'+upload,geometry:{x:50,y:50,size:50},ink:null}]};
 for (const mutate of [p=>p.layers[0].parentCell='r1c1',p=>p.layers[0].tint='#000000',p=>p.layers[0].geometry.clip={x:0,y:0,width:20,height:20},p=>p.layers[0].text='test',p=>p.gridSettings={preset:'2x2'}]) {
   const changed=structuredClone(cart); mutate(changed[0].prints[0]);
   for (const path of ['quote','start']) assert.equal((await f.start(changed,{...options,path})).status,400);
 }
 assert.equal((await f.start(cart,{...options,path:'quote'})).status,200);
});

test('private live pilot only accepts one verified custom front and its validated Minnesota shipment',async t=>{
 const f=setup(t);
 Object.assign(f.env,{CHECKOUT_MODE:'owner-pilot',OWNER_PILOT_POSTAL_CODE:'55113',STAGE_ACCESS_PASSWORD:'fixture-password-more-than-32-characters',STRIPE_SECRET_KEY:'rk_live_fixture'});
 Object.assign(f.session,{id:'cs_live_123',livemode:true});
 f.paymentIntent.livemode=true;
 f.charge.livemode=true;
 const upload='a'.repeat(32);
 const options={headers:{Cookie:'__Host-customer_art='+'b'.repeat(64)}};
 const custom=structuredClone(f.cart);
 Object.assign(custom[0].prints[0],{art:'upload:'+upload,ink:null});
 const shipping={name:'Pilot buyer',line1:'123 Fixture Road',city:'Roseville',postalCode:'55113'};
 options.shipping=shipping;
 options.customPrint={reserve:async()=>true,consumeRender:async()=>true,reserveRender:async()=>true,prepare:async()=>({layoutDigest:'c'.repeat(64),renderDigest:'d'.repeat(64),snapshot:{variantId:4874,placement:'front',quantity:1,layers:[{art:'upload:'+upload}]}}),
  insertOrder:async order=>Number(f.sqlite.prepare("INSERT INTO checkout_orders(ref,cart_json,address_json,quantity,amount,currency,status) VALUES(?,?,?,?,?,?,'awaiting_payment')").run(order.ref,JSON.stringify(order.cart),JSON.stringify(order.shipping),order.quantity,order.amount,order.currency).changes)===1};
 assert.equal((await f.start(f.cart,options)).status,400);
 assert.equal((await f.start(custom,{...options,shipping:{...shipping,postalCode:'78701'}})).status,400);
 const started=await f.start(custom,options);
 assert.equal(started.status,200);
 const {orderRef}=await started.json();
 assert.equal(f.sqlite.prepare("SELECT count(*) AS count FROM checkout_invoices").get().count,0);
 assert.equal(f.created().get('line_items[1][price_data][unit_amount]'),'495');
 assert.equal(f.created().has('shipping_address_collection[allowed_countries][0]'),false);
 assert.equal(f.created().toString().includes('Fixture'),false);
 f.session.payment_status='paid';
 assert.equal((await f.event('evt_sandbox_pilot')).status,400);
 assert.equal((await f.event('evt_live_pilot','checkout.session.completed',{livemode:true})).status,200);
 const order=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
 assert.equal(order.status,'paid_pending_draft');
 assert.equal(order.address.address.postal_code,'55113');
 assert.equal(order.address.name,'Pilot buyer');
 const invoice=f.sqlite.prepare('SELECT * FROM checkout_invoices WHERE order_ref=?').get(orderRef);
 assert.equal(invoice.number,'FWBP-'+orderRef.toUpperCase());
 assert.equal(invoice.subtotal_cents,2800);
 assert.equal(invoice.shipping_cents,495);
 assert.equal(invoice.tax_cents,0);
 assert.equal(invoice.total_cents,3295);
 assert.equal(invoice.stripe_payment_intent,'pi_test_123');
 assert.equal((await f.event('evt_live_pilot_duplicate','checkout.session.completed',{livemode:true})).status,200);
 assert.equal(f.sqlite.prepare('SELECT count(*) AS count FROM checkout_invoices').get().count,1);
 f.charge.amount_refunded=100;
 const refund={livemode:true,data:{object:{id:f.charge.id}}};
 assert.equal((await f.event('evt_live_pilot_refund','charge.refunded',refund)).status,200);
 assert.equal((await f.event('evt_live_pilot_refund','charge.refunded',refund)).status,200);
 assert.equal(f.sqlite.prepare('SELECT count(*) AS count FROM checkout_invoice_adjustments').get().count,1);
 assert.equal(f.sqlite.prepare('SELECT refunded_cents FROM checkout_invoice_adjustments').get().refunded_cents,100);
 assert.equal(f.sqlite.prepare('SELECT total_cents FROM checkout_invoices').get().total_cents,3295);
});

test('fixed cart starts a server-priced test checkout and public lookup excludes private data',async t=>{
 const f=setup(t); const res=await f.start(); assert.equal(res.status,200); const {orderRef,checkoutUrl}=await res.json();
 assert.match(orderRef,/^[A-Za-z0-9_-]{20,32}$/); assert.match(checkoutUrl,/^https:\/\/checkout\.stripe\.com\//);
 assert.equal(f.created().get('line_items[0][price_data][unit_amount]'),'2800');
 assert.equal(f.created().get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'),'495');
 const read=await module.handleCheckout(new Request(`https://private.example/api/checkout/orders/${orderRef}`),f.env);
 const body=await read.json(); assert.equal(body.status,'awaiting_payment'); assert.equal(body.totalCents,3295); assert.ok(!('address' in body)); assert.ok(!('sessionId' in body));
});

test('changed artwork geometry and backgrounds cannot buy the fixed offer',async t=>{
 const f=setup(t); const bad=structuredClone(f.cart); bad[0].prints[0].geometry.x=20;
 assert.equal((await f.start(bad)).status,400);
 const fill=structuredClone(f.cart); fill[0].prints[0].gridSettings={backgrounds:[{color:'red'}]};
 assert.equal((await f.start(fill)).status,400);
});

test('signed paid event reconciles against Stripe once and survives duplicate events',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json();
 f.session.payment_status='paid';
 assert.equal((await f.event('evt_first')).status,200);
 assert.equal((await f.event('evt_first')).status,200);
 assert.equal((await f.event('evt_second','checkout.session.async_payment_succeeded')).status,200);
 const order=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
 assert.equal(order.status,'paid_pending_draft'); assert.equal(order.address.name,'Test');
 assert.equal(f.sqlite.prepare('SELECT count(*) n FROM checkout_orders').get().n,1);
});

test('mismatched and unsigned payment events do not make an order eligible',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; f.session.amount_total=1;
 assert.equal((await f.event('evt_mismatch')).status,400);
 const bad=await module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',body:'{}'}),f.env); assert.equal(bad.status,400);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'awaiting_payment');
});

test('clipped artwork is excluded even when the artwork and geometry match',async t=>{
 const f=setup(t); const clipped=structuredClone(f.cart); clipped[0].prints[0].gridSettings={grid:'3x3',gap:0,clipping:[{row:0,clip:true}],backgrounds:[]};
 assert.equal((await f.start(clipped)).status,400);
});

test('an expired order stays unpaid until a verified late paid session',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json();
 assert.equal((await f.event('evt_expire','checkout.session.expired')).status,200);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'expired');
 f.session.payment_status='paid';
 assert.equal((await f.event('evt_late','checkout.session.async_payment_succeeded')).status,200);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'paid_pending_draft');
});

test('wrong-origin starts and live-mode keys fail closed',async t=>{
 const f=setup(t); const req=new Request('https://private.example/api/checkout/start',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify({cart:f.cart})});
 assert.equal((await module.handleCheckout(req,f.env)).status,403);
 for (const key of ['sk_live_forbidden','rk_live_forbidden','pk_test_forbidden','rk_test_']) {
  f.env.STRIPE_SECRET_KEY=key;
  assert.equal((await f.start()).status,503);
  assert.equal((await f.event('evt_disabled')).status,503);
 }
});

test('a restricted Sandbox key can start checkout and reconcile a signed payment',async t=>{
 const f=setup(t);
 f.env.STRIPE_SECRET_KEY='rk_test_fixture';
 const response=await f.start();
 assert.equal(response.status,200);
 const {orderRef}=await response.json();
 f.session.payment_status='paid';
 assert.equal((await f.event('evt_restricted_key')).status,200);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'paid_pending_draft');
});

test('a verified refund holds paid work and later paid events cannot re-enable it',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid';
 await f.event('evt_paid');
 f.charge.amount_refunded=3295;
 const body=JSON.stringify({id:'evt_refund',type:'charge.refunded',livemode:false,data:{object:{id:'ch_test_123'}}});
 const ts=Math.floor(Date.now()/1000), sig=createHmac('sha256',f.env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
 const response=await module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':`t=${ts},v1=${sig}`},body}),f.env);
 assert.equal(response.status,200); assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'review_refund');
 await f.event('evt_paid_again'); assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'review_refund');
});

test('a paid session in the wrong checkout mode cannot make an order eligible',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; f.session.mode='subscription';
 assert.equal((await f.event('evt_wrong_mode')).status,400);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'awaiting_payment');
});


test('concurrent distinct paid events keep one eligible order',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid';
 const responses=await Promise.all([f.event('evt_parallel_1'),f.event('evt_parallel_2','checkout.session.async_payment_succeeded')]);
 assert.deepEqual(responses.map(response=>response.status),[200,200]);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'paid_pending_draft');
 assert.equal(f.sqlite.prepare("SELECT count(*) n FROM checkout_orders WHERE status = 'paid_pending_draft'").get().n,1);
});

test('stale or live-mode signed events cannot affect a private order',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid';
 const body=JSON.stringify({id:'evt_stale',type:'checkout.session.completed',livemode:false,data:{object:{id:f.session.id}}});
 const ts=Math.floor(Date.now()/1000)-301, sig=createHmac('sha256',f.env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
 const stale=await module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':`t=${ts},v1=${sig}`},body}),f.env);
 assert.equal(stale.status,400); assert.equal((await f.event('evt_live','checkout.session.completed',{livemode:true})).status,400);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'awaiting_payment');
});

test('rotation and transparency are part of the paid design, even when other geometry matches',async t=>{
  const f=setup(t);
  for (const adjustment of [{rotation:15},{opacity:80}]) {
    const changed=structuredClone(f.cart);
    Object.assign(changed[0].prints[0].geometry,adjustment);
    assert.equal((await f.start(changed)).status,400);
  }
});


for (const [reason,fields] of [['refund',{amount_refunded:100}],['dispute',{disputed:true}]]) {
 test(`a ${reason} already present when payment is reconciled holds the order`,async t=>{
  const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; Object.assign(f.charge,fields);
  assert.equal((await f.event('evt_paid_after_'+reason)).status,200);
  const order=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
  assert.equal(order.status,'review_'+reason); assert.equal(order.paymentIntent,'pi_test_123');
 });
}

test('a signed Stripe dispute with its documented du_ identifier holds a paid order',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; await f.event('evt_paid');
 const body=JSON.stringify({id:'evt_dispute',type:'charge.dispute.created',livemode:false,data:{object:{id:'du_test_123'}}});
 const ts=Math.floor(Date.now()/1000), sig=createHmac('sha256',f.env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
 const response=await module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':`t=${ts},v1=${sig}`},body}),f.env);
 assert.equal(response.status,200); assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'review_dispute');
});

test('refund delivered before payment is retried and the paid event records a hold',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; f.charge.amount_refunded=3295;
 const body=JSON.stringify({id:'evt_early_refund',type:'charge.refunded',livemode:false,data:{object:{id:'ch_test_123'}}});
 const ts=Math.floor(Date.now()/1000), sig=createHmac('sha256',f.env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
 const deliver=()=>module.handleCheckout(new Request('https://private.example/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':`t=${ts},v1=${sig}`},body}),f.env);
 assert.equal((await deliver()).status,400);
 assert.equal((await f.event('evt_paid_after_early_refund')).status,200);
 assert.equal((await deliver()).status,200);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'review_refund');
});

test('missing current payment or charge data fails closed',async t=>{
 const f=setup(t); const {orderRef}=await (await f.start()).json(); f.session.payment_status='paid'; f.paymentIntent.latest_charge=null;
 assert.equal((await f.event('evt_no_charge')).status,400);
 assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'awaiting_payment');
});

function christmasCart(fixture) {
  fixture.env.CHRISTMAS_CHECKOUT_ENABLED='true';
  const digest='a'.repeat(64);
  fixture.env.CHRISTMAS_FRONT_FILES=JSON.stringify({'bryan-christmas-hat-2026':{digest,url:'https://assets.example/'+digest+'.png'}});
  const cart=structuredClone(fixture.cart);
  cart[0].prints[0].art='bryan-christmas-hat-2026';
  cart[0].prints[0].artworkVersion='1';
  cart[0].prints[0].ink=null;
  return cart;
}
const christmasEnd=Date.parse('2026-12-26T06:00:00Z');

test('the seasonal checkout ends before Christmas closes and stale carts explain replacement',async t=>{
  const f=setup(t);
  const cart=christmasCart(f);
  f.clock.now=christmasEnd-60*60*1000;
  const result=await f.start(cart);
  assert.equal(result.status,200);
  assert.equal(f.created().get('expires_at'),String(christmasEnd/1000));
  assert.equal(f.created().get('payment_method_types[0]'),'card');
  f.clock.now=christmasEnd-10*60*1000;
  const closing=await f.start(cart);
  assert.equal(closing.status,409);
  assert.match((await closing.json()).error,/Replace/);
  f.clock.now=christmasEnd;
  assert.equal((await f.start(cart)).status,409);
});

test('a delayed seasonal webhook honors a charge made before the cutoff',async t=>{
  const f=setup(t);
  f.clock.now=christmasEnd-60*60*1000;
  const {orderRef}=await (await f.start(christmasCart(f))).json();
  f.charge.created=christmasEnd/1000-1;
  f.session.payment_status='paid';
  assert.equal((await f.event('evt_season_ontime')).status,200);
  assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'paid_pending_draft');
  assert.equal(f.refundKeys.size,0);
});

test('a post-cutoff payment stays held and repeated deliveries use one refund key',async t=>{
  const f=setup(t);
  f.clock.now=christmasEnd-60*60*1000;
  const {orderRef}=await (await f.start(christmasCart(f))).json();
  f.charge.created=christmasEnd/1000;
  f.session.payment_status='paid';
  assert.equal((await f.event('evt_season_late')).status,200);
  assert.equal((await f.event('evt_season_retry')).status,200);
  assert.equal((await module.getOrder(f.env.CHECKOUT_DB,orderRef)).status,'review_seasonal_cutoff');
  assert.equal(f.refundKeys.size,1);
});

test('custom front is priced identically and the paid order stores its immutable print handoff',async t=>{
 const f=setup(t); const token='a'.repeat(64), id='b'.repeat(32);
 const custom=structuredClone(f.cart); custom[0].prints[0]={label:'Front',art:'upload:'+id,geometry:{x:50,y:50,size:50},ink:null};
 const {prepareCustomerPrint}=await import('./customer-print.mjs');
 const runtime={reserve:async(ownerValue,uploadId,orderId)=>ownerValue===token && uploadId===id && /^[a-f0-9]{32}$/.test(orderId),reserveRender:async()=>true,consumeRender:async()=>true,prepare:input=>prepareCustomerPrint({...input,art:{read:async({owner,id:requested})=>owner===token && requested===id?{bytes:new Uint8Array([1]),width:2400,height:3200,contentType:'image/png'}:null},template:{version:'fixture',widthInches:12,heightInches:16,minDpi:150},composite:async()=>new Uint8Array([4]),renders:{put:async()=>{}}})};
 const request=path=>new Request('https://private.example'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://private.example',Cookie:'__Host-customer_art='+token},body:JSON.stringify({cart:custom})});
 const quote=await module.handleCheckout(request('/api/checkout/quote'),f.env,{customPrint:runtime});
 assert.equal(quote.status,200); assert.equal((await quote.json()).amount,3295);
 const start=await module.handleCheckout(request('/api/checkout/start'),f.env,{customPrint:runtime});
 assert.equal(start.status,200); const {orderRef}=await start.json();
 const order=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
 assert.match(order.cart[0].customPrint.renderDigest,/^[a-f0-9]{64}$/);
 assert.equal(order.cart[0].customPrint.snapshot.layers[0].geometry.size,50);
 assert.equal(f.created().get('line_items[0][price_data][product_data][name]'),'Custom Tee — White M');
 f.session.payment_status='paid'; assert.equal((await f.event('evt_custom_paid')).status,200);
 const paid=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
 assert.equal(paid.status,'paid_pending_draft'); assert.deepEqual(paid.cart[0].customPrint,order.cart[0].customPrint);
 const denied=await module.handleCheckout(new Request('https://private.example/api/checkout/start',{method:'POST',headers:{Origin:'https://private.example','Content-Type':'application/json'},body:JSON.stringify({cart:custom})}),f.env,{customPrint:runtime});
 assert.equal(denied.status,400);
});

test('a seasonal session whose expiry cannot be confirmed stays reconcilable',async t=>{
  const f=setup(t);
  f.clock.now=christmasEnd-60*60*1000;
  f.clock.expiryOffset=60;
  const result=await f.start(christmasCart(f));
  assert.equal(result.status,502);
  const orderRef=f.created().get('client_reference_id');
  const held=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
  assert.equal(held.status,'review_seasonal_session');
  assert.equal(held.sessionId,f.session.id);
  assert.match((await (await f.start(christmasCart(f))).json()).error,/checkout is paused/);
  f.env.CHRISTMAS_FRONT_FILES='{}';
  f.charge.created=christmasEnd/1000-1;
  f.session.payment_status='paid';
  assert.equal((await f.event('evt_season_uncertain')).status,200);
  const accepted=await module.getOrder(f.env.CHECKOUT_DB,orderRef);
  assert.equal(accepted.status,'paid_pending_draft');
  assert.equal(accepted.cart[0].seasonalPrint.frontFile.digest,'a'.repeat(64));
});

test('custom checkout cannot start without reserving its source for the new order',async t=>{
 const f=setup(t), token='a'.repeat(64),id='b'.repeat(32),custom=structuredClone(f.cart);
 custom[0].prints[0]={label:'Front',art:'upload:'+id,geometry:{x:50,y:50,size:50},ink:null};
 let prepared=false;const runtime={reserve:async()=>false,prepare:async()=>{prepared=true;throw Error('should not render')}};
 const request=new Request('https://private.example/api/checkout/start',{method:'POST',headers:{Origin:'https://private.example','Content-Type':'application/json',Cookie:'__Host-customer_art='+token},body:JSON.stringify({cart:custom})});
 assert.equal((await module.handleCheckout(request,f.env,{customPrint:runtime})).status,400);assert.equal(prepared,false);
});

test('owner sweatshirt is an immutable, one-order live offer with invoice and replay-safe payment',async t=>{
 const f=setup(t);
 Object.assign(f.env,{CHECKOUT_MODE:'owner-pilot',OWNER_PILOT_POSTAL_CODE:'55113',STAGE_ACCESS_PASSWORD:'fixture-password-more-than-32-characters',STRIPE_SECRET_KEY:'rk_live_fixture',OWNER_SWEATSHIRT_OFFER_JSON:JSON.stringify({enabled:true,unitCents:2800,shippingCents:495,taxCents:0,frontFileId:42,backFileId:43,frontDigest:'a'.repeat(64),backDigest:'b'.repeat(64)})});
 Object.assign(f.session,{id:'cs_live_123',livemode:true,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/test'}); f.paymentIntent.livemode=true; f.charge.livemode=true;
 const cart=[{offerId:'owner-sweatshirt-charcoal-l-v1',quantity:1}],shipping={name:'Buyer',line1:'123 Fixture',city:'Roseville',postalCode:'55113'};
 for (const bad of [[{...cart[0],quantity:2}],[{...cart[0],size:'M'}],[cart[0],cart[0]]]) assert.equal((await f.start(bad,{shipping})).status,400);
 assert.equal((await f.start(cart,{path:'quote'})).status,200);
 const started=await f.start(cart,{shipping}); assert.equal(started.status,200);const {orderRef}=await started.json();
 assert.match(f.created().get('line_items[0][price_data][product_data][name]'),/Gildan 18000.*Charcoal L/);
 const resumed=await f.start(cart,{shipping});assert.equal(resumed.status,200);assert.equal((await resumed.json()).orderRef,orderRef);
 assert.equal((await f.start(cart,{shipping:{...shipping,line1:'124 Fixture'}})).status,409);
 f.sqlite.prepare("UPDATE checkout_orders SET status='expired' WHERE ref=?").run(orderRef);
 assert.equal((await f.start(cart,{shipping})).status,409);
 f.session.payment_status='paid'; assert.equal((await f.event('evt_owner_sweatshirt','checkout.session.completed',{livemode:true})).status,200);
 assert.equal((await f.event('evt_owner_sweatshirt','checkout.session.completed',{livemode:true})).status,200);
 const order=await module.getOrder(f.env.CHECKOUT_DB,orderRef);assert.equal(order.status,'paid_pending_draft');
 assert.deepEqual(order.cart[0].ownerPrint,{variantId:16884,dpi:200,width:2400,height:3200,front:{id:42,digest:'a'.repeat(64)},back:{id:43,digest:'b'.repeat(64)}});
 assert.match(f.sqlite.prepare('SELECT description FROM checkout_invoices WHERE order_ref=?').get(orderRef).description,/Gildan 18000.*Charcoal L/);
 assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM checkout_invoices').get().n,1);
});
