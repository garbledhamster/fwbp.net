import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {extname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {buildAssets} from './build-assets.mjs';
import {createStage,operationsStore} from './stage.mjs';
import {createCustomerArtService,keyFor} from './customer-art.mjs';
import {createD1ArtRetention} from './customer-art-runtime.mjs';
import {insertReservedOrder} from './orphan-retention.mjs';
import {prepareCustomerPrint,readVerifiedRender} from './customer-print.mjs';
import {approvedTemplate} from './custom-template.mjs';
import {readStockPrint} from './print-stock.mjs';
import {inspectImage,composeImage} from '../../functions/customer-art-image.mjs';
import {handleFulfillment} from '../../functions/merch-fulfillment.mjs';

const target='https://merch.test';
const buyerPassword='fixture-private-browser-authentication';
const secret='fixture-worker-to-firebase-secret-2026';
const webhookSecret='whsec_not_a_real_stripe_secret';
const browserAuth={Authorization:'Basic '+btoa('merch:'+buyerPassword)};
const operatorAuth={Authorization:'Bearer fixture-operator-secret-over-32-characters'};
const contentTypes={'.png':'image/png','.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg'};
const fulfillmentConfig={secret,token:'fixture-only',storeId:'123',frontFileUrl:'https://files.example/classic.png'};

function stripeFixture(sessions, url, init, live) {
  if (url.pathname==='/v1/checkout/sessions' && init.method==='POST') {
    const form=new URLSearchParams(init.body);
    const id=`cs_${live?'live':'test'}_fixture_${sessions.size+1}`;
    const amount=Number(form.get('line_items[0][quantity]'))*Number(form.get('line_items[0][price_data][unit_amount]'))+Number(form.get('line_items[1][price_data][unit_amount]') ?? form.get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'));
    const row={id,mode:'payment',livemode:live,client_reference_id:form.get('client_reference_id'),payment_status:'unpaid',status:'open',
      amount_total:amount,currency:'usd',success:form.get('success_url'),cancel:form.get('cancel_url'),
      url:'https://checkout.stripe.com/c/pay/'+id};
    sessions.set(id,row);
    return Response.json(row);
  }
  const amount=[...sessions.values()].find(row=>row.payment_intent==='pi_fixture_paid')?.amount_total ?? 3295;
  if (url.pathname==='/v1/payment_intents/pi_fixture_paid') return Response.json({
    id:'pi_fixture_paid',livemode:live,status:'succeeded',amount,amount_received:amount,currency:'usd',latest_charge:'ch_fixture_paid'
  });
  if (url.pathname==='/v1/charges/ch_fixture_paid') return Response.json({
    id:'ch_fixture_paid',livemode:live,payment_intent:'pi_fixture_paid',amount,currency:'usd',paid:true,captured:true,amount_refunded:0,disputed:false
  });
  const session=sessions.get(url.pathname.split('/').at(-1));
  if (session) return Response.json(session);
  throw Error('Unexpected Stripe fixture request');
}

function printFixture(drafts,url,init={}) {
  const request=new URL(url);
  if (request.pathname.startsWith('/orders/@')) {
    const draft=drafts.get(request.pathname.slice('/orders/@'.length));
    return draft ? Response.json({result:draft}) : new Response(null,{status:404});
  }
  assert.equal(request.pathname+request.search,'/orders?confirm=false');
  assert.equal(init.method,'POST');
  const order=JSON.parse(init.body);
  const draft={...order,id:drafts.size+1,status:'draft'};
  if (draft.items[0].variant_id===16884) draft.items[0].files=draft.items[0].files.map(file=>({...file,status:'ok',width:2400,height:3200,dpi:200}));
  assert.equal(drafts.has(order.external_id),false,'one printed draft per verified order');
  drafts.set(order.external_id,draft);
  return Response.json({result:draft});
}

async function setup(t,{custom=false,live=false,sweatshirt=false}={}) {
  const root=mkdtempSync(join(tmpdir(),'fwbp-checkout-journey-'));
  let sql;
  t.after(()=>{
    sql?.close();
    rmSync(root,{recursive:true,force:true});
  });
  await buildAssets(root,{ownerPilot:live});
  sql=new DatabaseSync(join(root,'private-orders.sqlite'));
  for (const migration of ['001-checkout.sql','002-fulfillment.sql',...(custom ? ['003-customer-art.sql','007-customer-render-rate.sql','008-customer-orphan-retention.sql'] : [])]) sql.exec(readFileSync(new URL(migration,import.meta.url),'utf8'));
  if (live) sql.exec(readFileSync(new URL('./010-invoices.sql',import.meta.url),'utf8'));
  const db={
    prepare(source) { return {bind(...params) {
      const stmt=sql.prepare(source);
      const execute=()=>({meta:{changes:Number(stmt.run(...params).changes)}});
      return {execute,run:async()=>execute(),first:async()=>stmt.get(...params),all:async()=>({results:stmt.all(...params)})};
    }}; },
    async batch(statements) {
      sql.exec('BEGIN');
      try {const results=statements.map(s=>s.execute()); sql.exec('COMMIT'); return results;}
      catch (error) {sql.exec('ROLLBACK'); throw error;}
    }
  };
  const sessions=new Map(),drafts=new Map(),pending=[];
  const fetcher=async (address,init={})=>{
    const url=new URL(address);
    if (url.hostname==='api.stripe.com') return stripeFixture(sessions,url,init,live);
    if (url.origin==='https://fulfillment.test' && url.pathname==='/draft') {
      const result=await handleFulfillment({method:init.method,authorization:init.headers.Authorization,
        query:Object.fromEntries(url.searchParams),body:init.body?JSON.parse(init.body):undefined},
        sweatshirt?{...fulfillmentConfig,allowOwnerSweatshirt:true,ownerSweatshirtFiles:'{"front":101,"back":202}'}:fulfillmentConfig,(provider,options)=>printFixture(drafts,provider,options));
      return Response.json(result.body,{status:result.status});
    }
    throw Error('Unexpected outbound target '+url.hostname);
  };
  const env={CHECKOUT_DB:db,CHECKOUT_ORIGIN:target,CHECKOUT_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_fixture_only',
    STRIPE_WEBHOOK_SECRET:webhookSecret,STAGE_ACCESS_PASSWORD:buyerPassword,OPERATIONS_TOKEN:operatorAuth.Authorization.slice(7),
    FULFILLMENT_URL:'https://fulfillment.test/draft',MERCH_FULFILLMENT_SECRET:secret,
    ASSETS:{fetch(request) {
      const path=new URL(request.url).pathname;
      const allowed=/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]*$/.test(path) && !path.includes('..');
      if (!allowed || path.endsWith('.sqlite')) return new Response(null,{status:404});
      const name=path==='/'?'index.html':path;
      try {return new Response(readFileSync(join(root,name)),{headers:{'Content-Type':contentTypes[extname(name)] ?? 'application/octet-stream'}});}
      catch {return new Response(null,{status:404});}
    }}
  };
  if (live) Object.assign(env,{CHECKOUT_MODE:'owner-pilot',OWNER_PILOT_POSTAL_CODE:'55113',STRIPE_SECRET_KEY:'rk_live_fixture_only'});
  if (sweatshirt) Object.assign(env,{OWNER_SWEATSHIRT_ONLY:'true',OWNER_SWEATSHIRT_OFFER_JSON:JSON.stringify({enabled:true,unitCents:2512,shippingCents:919,taxCents:0,frontFileId:101,backFileId:202,frontDigest:'a'.repeat(64),backDigest:'b'.repeat(64)})});
  const store=operationsStore(db);
  await store.setOrderIntakeOpen(true);
  await store.setDraftsPaused(false);
  const options={fetcher};
  const documents=new Map(),renders=new Map(),reservations=new Set();
  if (custom) {
    const retention=createD1ArtRetention(db,{async delete(key){documents.delete(key);renders.delete(key.replace('private-renders/',''));}});
    const service=createCustomerArtService({storage:{async put(key,value,metadata){await retention.register(key,metadata.expiresAt);documents.set(key,{value,metadata});await retention.ready(key);},async get(key){return documents.get(key);}},inspect:bytes=>inspectImage(Buffer.from(bytes))});
    const artifacts={async put(digest,value){const key='private-renders/'+digest;await retention.register(key,Date.now()+86400000);renders.set(digest,value);await retention.ready(key);},async get(key){return renders.get(key);}};
    options.customerArtRuntime={service,consume:async()=>true};
    options.customPrint={insertOrder:data=>insertReservedOrder(db,data),reserve:async(owner,id,ref)=>retention.reserve(await keyFor(owner,id),ref),consumeRender:async()=>true,reserveRender:async(digest,ref)=>{
      const allowed=await retention.reserve('private-renders/'+digest,ref);
      if (allowed) reservations.add(digest);
      return allowed;
    },
      prepare:input=>prepareCustomerPrint({...input,art:service,stock:id=>readStockPrint(id,env),template:{...approvedTemplate,version:'fixture-verified'},
        composite:({template,layers})=>composeImage({canvas:{width:template.widthPixels,height:template.heightPixels},layers:layers.map(layer=>({bytes:Buffer.from(layer.bytes),geometry:layer.geometry}))}),renders:artifacts})};
    options.customDraft=async({id,quantity,recipient,customPrint})=>{
      const existing=drafts.get(id);
      if (existing) return {id:existing.id,status:'draft',externalId:id};
      assert.equal(reservations.has(customPrint.renderDigest),true);
      const bytes=await readVerifiedRender(artifacts,customPrint.renderDigest);
      assert.deepEqual(await inspectImage(Buffer.from(bytes)),{format:'png',width:2400,height:3200});
      const draft={id:1,status:'draft',file:'custom',quantity,recipient,digest:customPrint.renderDigest,layers:customPrint.snapshot.layers};
      drafts.set(id,draft);
      return {id:draft.id,status:'draft',externalId:id};
    };
  }
  const stage=createStage(options);
  const dispatch=(request)=>stage.fetch(request,env,{waitUntil(work){pending.push(work);}});
  async function signedPayment(session) {
    const body=JSON.stringify({id:'evt_paid_'+session.id,type:'checkout.session.completed',livemode:live,data:{object:{id:session.id}}});
    const timestamp=Math.floor(Date.now()/1000);
    const sig=createHmac('sha256',webhookSecret).update(timestamp+'.'+body).digest('hex');
    const res=await dispatch(new Request(target+'/api/checkout/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+sig},body}));
    assert.equal(res.status,200);
    await Promise.all(pending.splice(0));
  }
  return {sessions,drafts,dispatch,signedPayment,renders};
}

test('editor, canceled checkout, signed payment and one draft use the same durable order contract',async t=>{
  const {dispatch,sessions,drafts,signedPayment}=await setup(t);
  const engine=process.env.REHEARSAL_BROWSER ?? 'chromium';
  const viewport=process.env.REHEARSAL_DESKTOP ? {width:1440,height:900} : {width:390,height:844};
  const playwright=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const browser=await playwright[engine].launch(engine==='chromium' ? {executablePath:process.env.CHROME_PATH} : {});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport,isMobile:viewport.width<700,hasTouch:true});
  page.setDefaultTimeout(7000);
  await page.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if (url.origin===target) {
      const response=await dispatch(new Request(req.url(),{method:req.method(),headers:{...req.headers(),...browserAuth},body:req.postDataBuffer() ?? undefined}));
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    if (url.origin==='https://checkout.stripe.com') {
      const session=sessions.get(url.pathname.split('/').at(-1));
      assert.ok(session);
      const body='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
        +'<style>a{display:flex;align-items:center;min-height:44px}</style><main><h1>Simulated Stripe Checkout</h1>'
        +'<p>Test total $32.95</p><a href="'+session.cancel+'">Cancel test checkout</a>'
        +'<a href="'+session.success+'">Return after test payment</a></main>';
      return route.fulfill({contentType:'text/html; charset=utf-8',body});
    }
    return route.abort();
  });
  await page.goto(target+'/');
  await page.getByRole('link',{name:/FWBP Classic/}).first().click();
  await page.getByRole('button',{name:'Edit',exact:true}).tap();
  await page.getByRole('button',{name:'Size',exact:true}).tap();
  await page.getByRole('button',{name:'Remove selected layer'}).tap();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/^Front/}).tap();
  await page.getByRole('group',{name:'Editing dock'}).getByRole('button',{name:'Add Artwork',exact:true}).tap();
  await page.locator('#canvas-art-gallery [data-artwork="fwbp-classic"]').tap();
  await page.getByRole('button',{name:'Add artwork',exact:true}).tap();
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  await page.getByRole('link',{name:/Preview cart 1/}).tap();
  await page.getByRole('button',{name:'Review test total'}).tap();
  await page.getByText('$32.95',{exact:true}).waitFor({timeout:6000});
  const evidence=process.env.REHEARSAL_EVIDENCE_DIR;
  if (evidence) await page.screenshot({path:join(evidence,'checkout-'+engine+'-'+viewport.width+'.png')});
  await page.getByRole('button',{name:'Continue to Stripe Sandbox'}).tap();
  await page.getByRole('heading',{name:'Simulated Stripe Checkout'}).waitFor();
  await page.getByRole('link',{name:'Cancel test checkout'}).tap();
  await page.getByText('You left test checkout.',{exact:false}).waitFor();
  await page.getByRole('link',{name:'Return to preview cart'}).tap();
  await page.getByRole('dialog',{name:'Preview cart'}).waitFor();
  await page.getByText('1 item',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Review test total'}).tap();
  await page.getByRole('button',{name:'Continue to Stripe Sandbox'}).tap();
  await page.getByRole('heading',{name:'Simulated Stripe Checkout'}).waitFor();
  const session=[...sessions.values()].at(-1);
  await page.getByRole('link',{name:'Return after test payment'}).tap();
  await page.getByText('Awaiting a signed Stripe Sandbox payment update.').waitFor();
  assert.equal(drafts.size,0);
  Object.assign(session,{payment_status:'paid',payment_intent:'pi_fixture_paid',collected_information:{shipping_details:{name:'Test Buyer',address:{
    line1:'123 Test',city:'Austin',state:'TX',postal_code:'78701',country:'US'}}}});
  await signedPayment(session);
  await signedPayment(session);
  await page.getByText('Test payment verified. The Printful draft is unconfirmed.').waitFor();
  if (evidence) await page.screenshot({path:join(evidence,'return-'+engine+'-'+viewport.width+'.png')});
  assert.equal(drafts.size,1);
  const reference=session.client_reference_id;
  const lookup=await dispatch(new Request(target+'/private/operations/orders/'+reference,{headers:operatorAuth}));
  const {order}=await lookup.json();
  assert.equal(order.draftId,'1');
  assert.equal(order.paymentIntent,'pi_fixture_paid');
  assert.equal(order.status,'draft');
  assert.ok(!JSON.stringify(order).includes('123 Test'));
});

for (const live of [false,true]) test(`shopper uploads art and places it with a shop spoon through ${live?'owner':'sandbox'} checkout`,async t=>{
  const {dispatch,sessions,drafts,signedPayment,renders}=await setup(t,{custom:true,live});
  const playwright=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const browser=await playwright.chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7000);
  await page.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if (url.origin===target) {
      const response=await dispatch(new Request(req.url(),{method:req.method(),headers:{...await req.allHeaders(),...browserAuth},body:req.postDataBuffer() ?? undefined}));
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    if (url.origin==='https://checkout.stripe.com') {
      const session=sessions.get(url.pathname.split('/').at(-1));
      return route.fulfill({contentType:'text/html',body:'<!doctype html><a href="'+session.success+'">Return after test payment</a>'});
    }
    return route.abort();
  });
  await page.goto(target+'/customizer.html');
  await page.getByRole('button',{name:/^Front/}).tap();
  const dock=page.getByRole('group',{name:'Editing dock'});
  await dock.getByRole('button',{name:'Add Artwork',exact:true}).tap();
  await page.getByText('Upload my design',{exact:true}).tap();
  const upload=readFileSync(new URL('./private/print-stock/sunburst-spoon.png',import.meta.url));
  await page.locator('#canvas-upload-mount input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:upload});
  await page.getByText('I have permission to print this design.').tap();
  await page.getByRole('button',{name:'Add my design',exact:true}).tap();
  await page.getByText('Your design was added privately.',{exact:true}).waitFor();
  const privateImage=page.locator('figure:not([hidden]) .print[data-art^="upload:"] img').first();
  if (await privateImage.count()) await privateImage.evaluate(img=>img.decode());
  await page.getByText('Upload my design',{exact:true}).tap();
  await page.locator('[data-artwork="river-stripe-spoon-v1"]').tap();
  await page.getByRole('button',{name:'Add artwork',exact:true}).tap();
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  await page.getByRole('link',{name:/Preview cart 1/}).tap();
  await page.getByRole('button',{name:live?'Review order total':'Review test total'}).tap();
  await page.getByText('$32.95',{exact:true}).waitFor();
  assert.equal(renders.size,0);
  if (live) {
    assert.equal((await dispatch(new Request(target+'/customizer.html'))).status,401);
    await page.getByLabel('Full name').fill('Pilot Buyer');
    await page.getByLabel('Street address').fill('123 Fixture Road');
    await page.getByLabel('City',{exact:true}).fill('Roseville');
    await page.getByLabel('ZIP code').fill('78701');
    await page.getByRole('button',{name:'Continue to payment'}).tap();
    await page.getByRole('status').filter({hasText:'Enter a complete Minnesota shipping address'}).waitFor();
    assert.equal(sessions.size,0);
    await page.getByLabel('ZIP code').fill('55113');
  }
  await page.getByRole('button',{name:live?'Continue to payment':'Continue to Stripe Sandbox'}).tap();
  await page.getByRole('link',{name:'Return after test payment'}).waitFor();
  const session=[...sessions.values()].at(-1);
  await page.getByRole('link',{name:'Return after test payment'}).tap();
  await page.getByText(live?'Waiting for Stripe to confirm your payment.':'Awaiting a signed Stripe Sandbox payment update.').waitFor();
  Object.assign(session,{payment_status:'paid',payment_intent:'pi_fixture_paid',collected_information:{shipping_details:{name:'Test Buyer',address:{line1:'123 Test',city:'Austin',state:'TX',postal_code:'78701',country:'US'}}}});
  await signedPayment(session);
  await signedPayment(session);
  await page.getByText(live?'Payment received. Your order is awaiting print approval.':'Test payment verified. The Printful draft is unconfirmed.').waitFor();
  assert.equal(drafts.size,1);
  assert.equal(renders.size,1);
  const accepted=[...drafts.values()][0];
  assert.match(accepted.layers[0].art,/^upload:/);
  assert.equal(accepted.layers[1].art,'river-stripe-spoon-v1');
  if (live) {
    assert.equal(accepted.recipient.zip,'55113');
    const endpoint=target+'/private/operations/orders/'+session.client_reference_id+'/invoice';
    assert.equal((await dispatch(new Request(endpoint,{headers:browserAuth}))).status,401);
    const response=await dispatch(new Request(endpoint,{headers:operatorAuth}));
    assert.equal(response.status,200);
    const billing=await response.json();
    assert.equal(billing.invoice.total_cents,3295);
    assert.equal(billing.invoice.stripe_session,session.id);
    assert.deepEqual(billing.adjustments,[]);
    assert.equal(JSON.stringify(billing).includes('Fixture Road'),false);
  }
});

test('prepared 200 dpi sweatshirt uses one checkout, one invoice and one two-sided draft',async t=>{
  const {dispatch,sessions,drafts,signedPayment}=await setup(t,{sweatshirt:true,live:true});
  const playwright=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const browser=await playwright.chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7000);
  await page.route('**/*',async route=>{
    const intercepted=route.request();
    const url=new URL(intercepted.url());
    if (url.origin===target) {
      const request=new Request(intercepted.url(),{method:intercepted.method(),headers:{...await intercepted.allHeaders(),...browserAuth},body:intercepted.postDataBuffer() ?? undefined});
      const response=await dispatch(request);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    if (url.origin==='https://checkout.stripe.com') {
      const session=sessions.get(url.pathname.split('/').at(-1));
      return route.fulfill({contentType:'text/html',body:'<!doctype html><a href="'+session.success+'">Return after test payment</a>'});
    }
    return route.abort();
  });
  assert.equal((await dispatch(new Request(target+'/owner-sweatshirt.html'))).status,401);
  await page.goto(target+'/customizer.html#preview-cart');
  await page.getByRole('link',{name:'Review the prepared Charcoal L sweatshirt'}).click();
  await page.getByRole('img',{name:'Front and back proof of the sweatshirt artwork'}).waitFor();
  await page.getByRole('button',{name:'Review order total'}).click();
  await page.getByText('$34.31',{exact:true}).waitFor();
  for (const [label,value] of Object.entries({'Full name':'Sweatshirt Test','Street address':'123 Fixture Road','City':'Roseville','ZIP code':'55113'})) {
    await page.getByLabel(label,{exact:true}).fill(value);
  }
  await page.getByRole('button',{name:'Continue to payment'}).click();
  await page.getByRole('link',{name:'Return after test payment'}).click();
  await page.getByText('Waiting for Stripe to confirm your payment.').waitFor();
  assert.equal(sessions.size,1);
  const session=[...sessions.values()][0];
  Object.assign(session,{payment_status:'paid',payment_intent:'pi_fixture_paid'});
  await signedPayment(session);
  await signedPayment(session);
  await page.getByText('Payment received. Your order is awaiting print approval.').waitFor();
  assert.equal(drafts.size,1);
  const draft=[...drafts.values()][0];
  assert.equal(draft.items[0].variant_id,16884);
  assert.equal(draft.items[0].quantity,1);
  assert.deepEqual(draft.items[0].files.map(({type,id,dpi})=>({type,id,dpi})),[{type:'front',id:101,dpi:200},{type:'back',id:202,dpi:200}]);
  const billing=await dispatch(new Request(target+'/private/operations/orders/'+session.client_reference_id+'/invoice',{headers:operatorAuth}));
  assert.equal(billing.status,200);
  const invoice=(await billing.json()).invoice;
  assert.equal(invoice.total_cents,3431);
  assert.match(invoice.description,/Gildan 18000.*Charcoal L/);
});
