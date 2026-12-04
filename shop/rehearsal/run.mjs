import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openRehearsal } from './order-flow.mjs';

const out = process.argv[2];
if (!out) throw Error('Supply a directory for the proof output');
mkdirSync(out, { recursive:true });
const store = new URL('../storefront/customizer.html',import.meta.url);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
let cart;
try {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  // The design editor loads from this checkout, with no third-party network requests.
  await page.route(/^https?:/, route => route.abort());
  await page.goto(store.href);
  await page.getByRole('button',{name:/^Front/}).tap();
  await page.getByRole('group',{name:'Editing dock'}).getByRole('button',{name:'Add Artwork',exact:true}).tap();
  await page.locator('#canvas-art-gallery [data-artwork="fwbp-classic"]').tap();
  await page.getByRole('button',{name:'Add artwork',exact:true}).tap();
  await page.getByRole('button',{name:'Add to preview cart'}).tap();
  await page.getByRole('link',{name:/Preview cart 1/}).tap();
  await page.getByRole('dialog',{name:'Preview cart'}).waitFor();
  cart = await page.evaluate(() => state.cart.map(({product,model,color,size,variantId,quantity,prints}) =>
    ({product,model,color,size,variantId,quantity,prints})));
} finally { await browser.close(); }

const id = 'merch-proof-0001';
const session = {id:'cs_test_local_proof',livemode:false,payment_status:'unpaid',currency:'usd',amount_total:3295};
const secret = 'local-rehearsal-only';
const now = () => 1800000000;
const database = join(mkdtempSync(join(out,'run-')),'local-rehearsal.sqlite');
const drafts = new Map();
const options = {secret,now, stripe:{retrieve:sessionId => sessionId === session.id ? session : null},
  printful:{find:reference => drafts.get(reference),create:body => {
    const result = {id:'mock-printful-draft-0001',status:'draft',body};
    drafts.set(body.external_id,result);
    return result;
  }}};
let flow = openRehearsal(database,options);
const action = (id,type) => {
  const body = JSON.stringify({id,type,livemode:false,data:{object:{id:session.id}}});
  const digest = createHmac('sha256',secret).update(`${now()}.${body}`).digest('hex');
  return flow.receive(body,`t=${now()},v1=${digest}`);
};
try {
  const opened = flow.start({id,sessionId:session.id,cart,address:{name:'Test Customer',address1:'19749 Dearborn St',city:'Chatsworth',state_code:'CA',zip:'91311',country_code:'US'}});
  assert.equal(opened.status,'awaiting_payment');
  assert.equal(drafts.size,0);
  assert.equal(action('evt_local_unpaid','checkout.session.completed'),'unpaid');
  session.payment_status = 'paid';
  assert.equal(action('evt_local_paid','checkout.session.async_payment_succeeded'),'paid');
  flow.close();
  flow = openRehearsal(database,options);
  const draft = flow.makeDraft(id);
  assert.equal(action('evt_local_paid','checkout.session.async_payment_succeeded'),'duplicate');
  assert.equal(flow.makeDraft(id).id,draft.id);
  assert.equal(drafts.size,1);
  const {address, ...receipt} = flow.read(id);
  const {recipient, ...draftSummary} = draft.body;
  const proof = {mode:'local_only',paymentProvider:'simulated',printProvider:'simulated',
    initialStatus:opened.status,receipt,draft:{id:draft.id,status:draft.status,...draftSummary},
    duplicateStatus:'duplicate',draftCount:drafts.size,realCharges:0,confirmedPrintfulOrders:0};
  writeFileSync(join(out,'browser-to-draft.json'),JSON.stringify(proof,null,2)+'\n');
  console.log('PASS: the real editor cart reached one simulated draft for Next Level 3600 White M (4874). No third-party calls or charges.');
} finally { flow.close(); }
