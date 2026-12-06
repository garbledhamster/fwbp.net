import { customerArtOwner } from './customer-art-route.mjs';
import { cartChristmasDrop, christmasCheckoutWindow, christmasPaymentStatus, christmasProductionFile } from './christmas-art.mjs';
import { invoiceLedgerAvailable, recordInvoice, recordInvoiceAdjustment, snapshotInvoicePrice } from './invoices.mjs';

const json = (value, status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const failure = (message,status=400) => json({error:message},status);
const paidTypes = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);
const sessionTypes = new Set([...paidTypes,'checkout.session.expired','checkout.session.async_payment_failed']);
const offer = Object.freeze({name:'FWBP Classic Tee', style:'Next Level 3600', color:'White',
  size:'M', artwork:'FWBP Classic · Front', unitCents:2800, shippingCents:495, taxCents:0, currency:'usd'});
const ownerOfferId='owner-sweatshirt-charcoal-l-v1';
function ownerSweatshirt(cart,env) {
  if (!Array.isArray(cart) || cart.length!==1 || !cart[0] || Object.keys(cart[0]).sort().join(',')!=='offerId,quantity' || cart[0].offerId!==ownerOfferId || cart[0].quantity!==1) throw Error('Unsupported cart');
  let c; try { c=JSON.parse(env.OWNER_SWEATSHIRT_OFFER_JSON); } catch { throw Error('Offer unavailable'); }
  if (c?.enabled!==true || ![c.unitCents,c.shippingCents,c.taxCents].every(n=>Number.isSafeInteger(n) && n>=0 && n<=100000) || c.unitCents<1 || ![c.frontFileId,c.backFileId].every(n=>Number.isSafeInteger(n) && n>0) || c.frontFileId===c.backFileId || ![c.frontDigest,c.backDigest].every(s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s))) throw Error('Offer unavailable');
  const price={name:'Fishing with Bryan Sweatshirt',style:'Gildan 18000',color:'Charcoal',size:'L',artwork:'Bryan portrait front · FWBP back',quantity:1,unitCents:c.unitCents,shippingCents:c.shippingCents,taxCents:c.taxCents,currency:'usd',amount:c.unitCents+c.shippingCents+c.taxCents};
  const print={variantId:16884,dpi:200,width:2400,height:3200,front:{id:c.frontFileId,digest:c.frontDigest},back:{id:c.backFileId,digest:c.backDigest}};
  return {price,print};
}
const holdTypes = new Map([['charge.refunded','review_refund'],['charge.dispute.created','review_dispute']]);

// The paid paths only understand this legacy representation. Reject unfamiliar
// composition fields before extracting the legacy subset, rather than silently
// charging for a different design than the editor displayed.
const onlyKeys=(value,allowed)=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(key=>allowed.includes(key));
const legacyGeometry=g=>g == null || onlyKeys(g,['x','y','size','rotation','opacity']);
const legacyLayer=layer=>onlyKeys(layer,['id','art','geometry','ink','thread','artworkVersion']) && !layer.thread && legacyGeometry(layer.geometry);
const legacyPrint=print=>onlyKeys(print,['label','art','geometry','ink','layers','artworkVersion']) && legacyGeometry(print.geometry) && (print.layers===undefined || (Array.isArray(print.layers) && print.layers.every(legacyLayer)));

function quote(cart, seasonal = null) {
  const line=cart?.[0];
  if (!Array.isArray(cart) || cart.length!==1 || !line || line.product!=='tee' || line.model!==108 || line.color!=='White' || line.size!=='M' || line.variantId!==4874 || !Number.isInteger(line.quantity) || line.quantity<1 || line.quantity>5 || !Array.isArray(line.prints) || line.prints.length!==2) throw Error('Unsupported cart');
  const front=line.prints.find(p=>p.label==='Front'), back=line.prints.find(p=>p.label==='Back');
  if (!legacyPrint(front) || !legacyPrint(back)) throw Error('Design requires print review');
  const validGeometry=g=>g && g.height === undefined && (g.rotation === undefined || g.rotation === 0) && (g.opacity === undefined || g.opacity === 100) && ['x','y','size'].every((key,i)=>typeof g[key]==='number' && Number.isFinite(g[key]) && Math.abs(g[key]-[83.333,16.667,16][i])<0.01);
  const clean=p=>p && !p.gridSettings;
  if (!clean(front) || !clean(back) || back.art || back.geometry || back.ink || back.layers?.length) throw Error('Unsupported cart');
  let detail = offer;
  if (seasonal) {
    const piece = seasonal.artwork[0];
    const placement = geometry => validGeometry(geometry);
    if (seasonal.artwork.length !== 1 || front.art !== piece.id || front.ink || !placement(front.geometry) ||
      (front.layers && (front.layers.length !== 1 || front.layers[0].art !== piece.id || front.layers[0].ink || !placement(front.layers[0].geometry)))) throw Error('Unsupported cart');
    detail = {...offer, name: 'Christmas Bryan Tee', artwork: piece.name + ' · Front'};
  } else if (front.art !== 'fwbp-classic' || front.ink !== 'Black' || !validGeometry(front.geometry) ||
    (front.layers && (front.layers.length !== 1 || front.layers[0].art !== 'fwbp-classic' || front.layers[0].ink !== 'Black' || !validGeometry(front.layers[0].geometry)))) throw Error('Unsupported cart');
  return {...detail,quantity:line.quantity,amount:line.quantity*offer.unitCents+offer.shippingCents+offer.taxCents};
}
function ref() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join(''); }
function isOwnerPilot(env) { return env.CHECKOUT_MODE==='owner-pilot'; }
function config(env) {
  if (!env.CHECKOUT_DB || !env.STRIPE_WEBHOOK_SECRET) return false;
  const key=env.STRIPE_SECRET_KEY || '';
  if (isOwnerPilot(env)) {
    if (!/^rk_live_[A-Za-z0-9_]+$/.test(key) || (env.STAGE_ACCESS_PASSWORD?.length ?? 0)<32 || !/^\d{5}$/.test(env.OWNER_PILOT_POSTAL_CODE || '')) return false;
  } else if (env.CHECKOUT_MODE || !/^(sk|rk)_test_[A-Za-z0-9_]+$/.test(key)) return false;
  try { const u=new URL(env.CHECKOUT_ORIGIN); return u.protocol==='https:' && u.origin===env.CHECKOUT_ORIGIN; } catch { return false; }
}
function pilotShipping(value,postalCode) {
  const field=(key,max=100)=>typeof value?.[key]==='string' && value[key].length<=max && !/[\u0000-\u001f\u007f]/u.test(value[key]) ? value[key].trim() : '';
  const name=field('name'),line1=field('line1'),line2=field('line2'),city=field('city'),zip=field('postalCode',5);
  if (!name || !line1 || !city || zip!==postalCode || (value.line2 && !line2)) return null;
  return {name,address:{line1,...(line2?{line2}:{}),city,state:'MN',postal_code:zip,country:'US'}};
}
async function stripe(env,fetcher,path,options={}) {
  const response=await fetcher(`https://api.stripe.com/v1/${path}`,{...options,headers:{Authorization:`Bearer ${env.STRIPE_SECRET_KEY}`,...options.headers}});
  if (!response.ok) throw Error('Stripe unavailable');
  return response.json();
}
async function resumeOwnerPayment(db,env,fetcher,shipping) {
  const existing=await db.prepare("SELECT ref,session_id,amount,currency FROM checkout_orders WHERE status='awaiting_payment' AND address_json=? AND json_extract(cart_json,'$[0].offerId')=?")
    .bind(JSON.stringify(shipping),ownerOfferId).first();
  if (!/^cs_live_[A-Za-z0-9_]+$/.test(existing?.session_id || '')) return null;
  const session=await stripe(env,fetcher,'checkout/sessions/'+encodeURIComponent(existing.session_id));
  if (session.id!==existing.session_id || session.client_reference_id!==existing.ref || session.livemode!==true || session.status!=='open' || session.payment_status!=='unpaid' || session.amount_total!==existing.amount || session.currency!==existing.currency || !/^https:\/\/checkout\.stripe\.com\//.test(session.url || '')) return null;
  return json({orderRef:existing.ref,checkoutUrl:session.url});
}
export async function getOrder(db, id) {
  const row=await db.prepare('SELECT * FROM checkout_orders WHERE ref = ?').bind(id).first();
  return row && {ref:row.ref,sessionId:row.session_id,paymentIntent:row.payment_intent,cart:JSON.parse(row.cart_json),address:row.address_json ? JSON.parse(row.address_json):null,quantity:row.quantity,amount:row.amount,currency:row.currency,status:row.status,createdAt:row.created_at,updatedAt:row.updated_at};
}
async function customQuote(cart,request,runtime,orderRef) {
  if (!runtime || typeof runtime.prepare!=='function' || !customerArtOwner(request)) throw Error('Custom uploads unavailable');
  const line=cart?.[0];
  if (!Array.isArray(cart) || cart.length!==1 || !line || !Array.isArray(line.prints) || line.prints.length!==2) throw Error('Unsupported cart');
  const front=line.prints.find(p=>p.label==='Front'), back=line.prints.find(p=>p.label==='Back');
  if (!legacyPrint(front) || !legacyPrint(back)) throw Error('Design requires print review');
  if (!front || !back || front.gridSettings || back.gridSettings || back.art || back.geometry || back.ink || back.layers?.length || front.placement || back.placement) throw Error('Unsupported cart');
  const layers=front.layers || (front.art ? [{art:front.art,geometry:front.geometry,ink:front.ink,artworkVersion:front.artworkVersion}] : []);
  if (layers.length<1 || layers.length>3 || layers.some(layer=>!layer?.geometry || typeof layer.art!=='string')) throw Error('Unsupported cart');
  const uploads=layers.filter(layer=>/^upload:[a-f0-9]{32}$/.test(layer.art));
  if (uploads.length!==1) throw Error('Unsupported cart');
  if (layers.some(layer=>layer.geometry.height !== undefined)) throw Error('Stretched artwork requires print review');
  const owner=customerArtOwner(request);
  if (orderRef && (typeof runtime.reserve!=='function' || !await runtime.reserve(owner,uploads[0].art.slice(7),orderRef))) throw Error('Artwork reservation unavailable');
  if (orderRef && (typeof runtime.consumeRender!=='function' || !await runtime.consumeRender(owner))) throw Error('Render limit reached');
  const artwork=layers.map(({art,ink,artworkVersion,geometry:g})=>({art,ink,artworkVersion,geometry:{x:g.x,y:g.y,size:g.size,rotation:g.rotation??0,opacity:g.opacity??100}}));
  const prepared=await runtime.prepare({owner,validateOnly:!orderRef,line:{product:line.product,model:line.model,color:line.color,size:line.size,variantId:line.variantId,quantity:line.quantity,placement:'front',layers:artwork}});
  if (orderRef && (!prepared || !/^[a-f0-9]{64}$/.test(prepared.layoutDigest||'') || !/^[a-f0-9]{64}$/.test(prepared.renderDigest||'') || prepared.snapshot?.variantId!==4874 || prepared.snapshot?.placement!=='front' || prepared.snapshot?.quantity!==line.quantity)) throw Error('Invalid custom print');
  if (orderRef && (typeof runtime.reserveRender!=='function' || !await runtime.reserveRender(prepared.renderDigest,orderRef))) throw Error('Render reservation unavailable');
  return {prepared,q:{...offer,name:'Custom Tee',artwork:'Custom artwork · Front',quantity:line.quantity,amount:line.quantity*offer.unitCents+offer.shippingCents+offer.taxCents}};
}
async function checkout(request,env,fetcher,now,customPrint) {
  if (env.CHECKOUT_ENABLED!=='true' || !config(env)) return failure('Checkout unavailable',503);
  const live=isOwnerPilot(env);
  const origin=request.headers.get('Origin');
  if ((origin || live) && origin!==env.CHECKOUT_ORIGIN) return failure('Invalid origin',403);
  if (live && !await invoiceLedgerAvailable(env.CHECKOUT_DB)) return failure('Checkout records are unavailable',503);
  let cart, q, seasonal, window, seasonalFile, prepared, shipping, ownerSweatshirtOrder=false;
  const isQuote=new URL(request.url).pathname.endsWith('/quote');
  const id=ref();
  try {
    const input=await request.json();
    cart=input.cart;
    if (live) {
      ownerSweatshirtOrder=cart?.[0]?.offerId===ownerOfferId;
      if (!ownerSweatshirtOrder && env.OWNER_SWEATSHIRT_ONLY==='true') return failure('Only the prepared Charcoal L sweatshirt can be ordered in this private checkout.',409);
      if (!ownerSweatshirtOrder && (cart?.[0]?.quantity!==1 || typeof customPrint?.insertOrder!=='function')) return failure('This checkout is for one tee with your uploaded artwork.');
      if (!isQuote) {
        shipping=pilotShipping(input.shipping,env.OWNER_PILOT_POSTAL_CODE);
        if (!shipping) return failure('Enter a complete Minnesota shipping address in ZIP '+env.OWNER_PILOT_POSTAL_CODE+'.');
      }
      if (ownerSweatshirtOrder) {
        const selected=ownerSweatshirt(cart,env);
        q=selected.price;
        cart[0].ownerPrint=selected.print;
      }
      else ({q,prepared}=await customQuote(cart,request,customPrint,isQuote ? null : id));
    } else seasonal=cartChristmasDrop(cart);
    if (seasonal) {
      window=christmasCheckoutWindow(seasonal, now());
      if (window.state !== 'active') return failure(window.state === 'checkout_closed'
        ? 'Christmas Bryan checkout has closed. Replace the seasonal artwork in your cart.'
        : 'Christmas Bryan artwork is unavailable. Replace it in your cart or select another artwork.', 409);
      seasonalFile=christmasProductionFile(seasonal.artwork[0].id,env.CHRISTMAS_FRONT_FILES);
      if (env.CHRISTMAS_CHECKOUT_ENABLED !== 'true' || !seasonalFile) return failure('Christmas Bryan is currently available for design previews.', 409);
      const unresolved=await env.CHECKOUT_DB.prepare("SELECT ref FROM checkout_orders WHERE status = 'review_seasonal_session' LIMIT 1").bind().first();
      if (unresolved) return failure('Christmas Bryan checkout is paused. The shop is reconciling a prior session.',409);
    }
    if (seasonal) q=quote(cart,seasonal);
    else if (!live) {
      try { q=quote(cart); } catch { ({q,prepared}=await customQuote(cart,request,customPrint,isQuote ? null : id)); }
    }
    delete cart[0].seasonalPrint;
    if (seasonal) cart[0].seasonalPrint={...seasonal,frontFile:seasonalFile};
    delete cart[0].customPrint;
    delete cart[0].invoicePrice;
    if (prepared) cart[0].customPrint=prepared;
    if (live) cart[0].invoicePrice=snapshotInvoicePrice(q);
  } catch { return failure(ownerSweatshirtOrder?'This sweatshirt offer is unavailable or the selection was changed.':live?'Use one white medium tee with your upload entirely inside the front print area and at least 200 dpi at the selected print size.':'Unsupported cart'); }
  if (isQuote) return json({...q,...(window ? {checkoutDeadline:window.deadline} : {})});
  if (prepared && customPrint.insertOrder) {
    const upload=prepared.snapshot.layers.find(layer=>layer.art.startsWith('upload:'))?.art.slice(7);
    const inserted=await customPrint.insertOrder({ref:id,owner:customerArtOwner(request),upload,digest:prepared.renderDigest,
      cart,quantity:q.quantity,amount:q.amount,currency:q.currency,shipping});
    if (!inserted) return failure(live ? 'This checkout could not start. If you already opened Stripe, return to that session before trying again.' : 'The printable design needs to be prepared again. Your preview is still in your cart.',409);
  } else if (ownerSweatshirtOrder) {
    const inserted=await env.CHECKOUT_DB.prepare("INSERT INTO checkout_orders (ref,cart_json,address_json,quantity,amount,currency,status) SELECT ?,?,?,?,?,?,'awaiting_payment' WHERE NOT EXISTS (SELECT 1 FROM checkout_orders WHERE json_extract(cart_json,'$[0].offerId') = ?)")
      .bind(id,JSON.stringify(cart),JSON.stringify(shipping),q.quantity,q.amount,q.currency,ownerOfferId).run();
    if (inserted.meta.changes!==1) {
      try {
        const previous=await resumeOwnerPayment(env.CHECKOUT_DB,env,fetcher,shipping);
        if (previous) return previous;
      } catch { return failure('The existing sweatshirt checkout is temporarily unavailable.',502); }
      return failure('An order for this sweatshirt already exists. Return to the existing checkout or contact the shop.',409);
    }
  } else {
    await env.CHECKOUT_DB.prepare("INSERT INTO checkout_orders (ref, cart_json, quantity, amount, currency, status) VALUES (?, ?, ?, ?, ?, 'awaiting_payment')")
      .bind(id,JSON.stringify(cart),q.quantity,q.amount,q.currency).run();
  }
  const body=new URLSearchParams({mode:'payment',client_reference_id:id,success_url:`${env.CHECKOUT_ORIGIN}/checkout.html?order=${id}&return=success${ownerSweatshirtOrder?'&offer=sweatshirt':''}`,cancel_url:`${env.CHECKOUT_ORIGIN}/checkout.html?order=${id}&return=cancel${ownerSweatshirtOrder?'&offer=sweatshirt':''}`,
    'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(q.unitCents),'line_items[0][price_data][product_data][name]':ownerSweatshirtOrder ? q.name+' — '+q.style+' '+q.color+' '+q.size : (prepared?'Custom Tee':q.name)+' — White M','line_items[0][quantity]':String(q.quantity)});
  const shippingParams=live ? {
    'line_items[1][price_data][currency]':'usd','line_items[1][price_data][unit_amount]':String(q.shippingCents),
    'line_items[1][price_data][product_data][name]':'Standard shipping','line_items[1][quantity]':'1'
  } : {
    'shipping_address_collection[allowed_countries][0]':'US','shipping_options[0][shipping_rate_data][type]':'fixed_amount',
    'shipping_options[0][shipping_rate_data][fixed_amount][amount]':String(q.shippingCents),'shipping_options[0][shipping_rate_data][fixed_amount][currency]':'usd',
    'shipping_options[0][shipping_rate_data][display_name]':'Rehearsal shipping'
  };
  for (const [key,value] of Object.entries(shippingParams)) body.set(key,value);
  if (live && q.taxCents>0) { body.set('line_items[2][price_data][currency]','usd'); body.set('line_items[2][price_data][unit_amount]',String(q.taxCents)); body.set('line_items[2][price_data][product_data][name]','Tax'); body.set('line_items[2][quantity]','1'); }
  if (live) body.set('expires_at',String(Math.floor(now()/1000)+45*60));
  if (window) {
    body.set('expires_at', String(window.expiresAt));
    body.set('payment_method_types[0]', 'card');
  }
  try {
    const session=await stripe(env,fetcher,'checkout/sessions',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':id},body});
    const sessionPattern=live?/^cs_live_[A-Za-z0-9_]+$/:/^cs_test_[A-Za-z0-9_]+$/;
    if (session.livemode!==live || !sessionPattern.test(session.id || '') || session.client_reference_id!==id || !/^https:\/\/checkout\.stripe\.com\//.test(session.url || '')) throw Error('Invalid session');
    const unsafeExpiry=window && (!Number.isInteger(session.expires_at) || session.expires_at > window.expiresAt);
    await env.CHECKOUT_DB.prepare('UPDATE checkout_orders SET session_id = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE ref = ?')
      .bind(session.id,unsafeExpiry ? 'review_seasonal_session' : 'awaiting_payment',id).run();
    if (unsafeExpiry) {
      try {
        const expired=await stripe(env,fetcher,'checkout/sessions/'+encodeURIComponent(session.id)+'/expire',{method:'POST'});
        if (expired.id===session.id && expired.status==='expired') {
          await env.CHECKOUT_DB.prepare("UPDATE checkout_orders SET status = 'expired' WHERE ref = ? AND status = 'review_seasonal_session'").bind(id).run();
        }
      } catch { /* Keep seasonal intake paused while the recorded session is unresolved. */ }
      return failure('Christmas checkout could not verify its expiry. Your cart is still available.',502);
    }
    if (live && (session.amount_total!==q.amount || session.currency!==q.currency)) throw Error('Incorrect pilot total');
    return json({orderRef:id,checkoutUrl:session.url});
  } catch { return failure('Checkout could not start',502); }
}
async function signature(raw, header, secret) {
  const fields=String(header || '').split(',').map(x=>x.trim());
  const t=Number(fields.find(x=>x.startsWith('t='))?.slice(2));
  if (!Number.isInteger(t) || Math.abs(Date.now()/1000-t)>300) return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const data=new TextEncoder().encode(`${t}.${raw}`);
  for (const field of fields) if (/^v1=[0-9a-f]{64}$/i.test(field)) {
    const bytes=new Uint8Array(field.slice(3).match(/../g).map(x=>parseInt(x,16)));
    if (await crypto.subtle.verify('HMAC',key,bytes,data)) return true;
  }
  return false;
}
async function webhook(request,env,fetcher) {
  if (!config(env)) return failure('Checkout unavailable',503);
  const live=isOwnerPilot(env);
  const raw=await request.text();
  if (!(await signature(raw,request.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET))) return failure('Invalid event');
  let event; try { event=JSON.parse(raw); } catch { return failure('Invalid event'); }
  if (event.livemode!==live || typeof event.id!=='string' || !/^evt_[A-Za-z0-9_]+$/.test(event.id)) return failure('Invalid event');
  if (!sessionTypes.has(event.type) && !holdTypes.has(event.type)) return json({received:true});
  try {
    let order, status, lateCharge, invoice, adjustment, address=null, payment=null;
    if (sessionTypes.has(event.type)) {
      const sid=event.data?.object?.id;
      if (!/^cs_(test|live)_[A-Za-z0-9_]+$/.test(sid || '') || !sid.startsWith(live?'cs_live_':'cs_test_')) throw Error('Invalid session');
      const session=await stripe(env,fetcher,`checkout/sessions/${encodeURIComponent(sid)}`);
      if (session.id!==sid || session.livemode!==live || session.mode!=='payment' || !/^[a-f0-9]{32}$/.test(session.client_reference_id || '')) throw Error('Invalid session');
      order=await getOrder(env.CHECKOUT_DB,session.client_reference_id);
      if (!order || session.amount_total!==order.amount || session.currency!==order.currency) throw Error('Mismatched order');
      const seasonal=order.cart?.[0]?.seasonalPrint;
      if (live && (seasonal || (!order.cart?.[0]?.customPrint && order.cart?.[0]?.offerId!==ownerOfferId) || order.quantity!==1)) throw Error('Invalid pilot order');
      if (!order.sessionId && seasonal && order.status==='awaiting_payment') {
        await env.CHECKOUT_DB.prepare("UPDATE checkout_orders SET session_id = ? WHERE ref = ? AND session_id IS NULL AND status = 'awaiting_payment'").bind(sid,order.ref).run();
        order=await getOrder(env.CHECKOUT_DB,order.ref);
      }
      if (order.sessionId!==sid) throw Error('Mismatched order');
      if (paidTypes.has(event.type) && session.payment_status==='paid') {
        const shipping=live ? order.address : session.collected_information?.shipping_details || session.shipping_details;
        if (!shipping?.name || !shipping.address?.line1 || !shipping.address?.city || !shipping.address?.state || !shipping.address?.postal_code || shipping.address?.country!=='US' || !/^pi_[A-Za-z0-9_]+$/.test(session.payment_intent || '')) throw Error('Missing shipping or payment');
        if (live && (shipping.address.state!=='MN' || shipping.address.postal_code!==env.OWNER_PILOT_POSTAL_CODE)) throw Error('Invalid pilot shipping');
        payment=session.payment_intent;
        const intent=await stripe(env,fetcher,`payment_intents/${encodeURIComponent(payment)}`);
        if (intent.id!==payment || intent.livemode!==live || intent.status!=='succeeded' || intent.amount!==order.amount || intent.amount_received!==order.amount || intent.currency!==order.currency || !/^ch_[A-Za-z0-9_]+$/.test(intent.latest_charge || '')) throw Error('Invalid payment');
        const charge=await stripe(env,fetcher,`charges/${encodeURIComponent(intent.latest_charge)}`);
        if (charge.id!==intent.latest_charge || charge.livemode!==live || charge.payment_intent!==payment || charge.amount!==order.amount || charge.currency!==order.currency || charge.paid!==true || charge.captured!==true || !Number.isInteger(charge.amount_refunded) || charge.amount_refunded<0 || charge.amount_refunded>charge.amount || typeof charge.disputed!=='boolean') throw Error('Invalid charge');
        if (live) {
          invoice=recordInvoice(env.CHECKOUT_DB,{order,session,charge,event});
          if (charge.amount_refunded>0 || charge.disputed) adjustment=recordInvoiceAdjustment(env.CHECKOUT_DB,{order,event,charge,disputed:charge.disputed});
        }
        address=JSON.stringify(shipping);
        // For the card-only seasonal offer use the Stripe completion event time, not when the webhook arrives.
        const paymentStatus=seasonal ? christmasPaymentStatus(seasonal,event.created) : 'paid_pending_draft';
        status=charge.disputed ? 'review_dispute' : charge.amount_refunded>=charge.amount ? 'review_refund'
          : seasonal && paymentStatus==='review_seasonal_cutoff' ? paymentStatus
          : charge.amount_refunded>0 ? 'review_refund' : 'paid_pending_draft';
        if (status==='review_seasonal_cutoff') lateCharge=charge;
      } else if (event.type==='checkout.session.expired' && session.payment_status!=='paid' && (!live || session.status==='expired')) status='expired';
      else if (event.type==='checkout.session.async_payment_failed' && session.payment_status!=='paid') status='payment_failed';
    } else {
      const object=event.data?.object;
      const kind=event.type==='charge.refunded'?'charges':'disputes';
      const prefix=kind==='charges'?'ch_':'du_';
      if (typeof object?.id!=='string' || !object.id.startsWith(prefix) || !/^[A-Za-z0-9_]+$/.test(object.id)) throw Error('Invalid event object');
      const verified=await stripe(env,fetcher,`${kind}/${encodeURIComponent(object.id)}`);
      if (verified.id!==object.id || verified.livemode!==live) throw Error('Invalid event object');
      let charge=verified;
      if (kind==='disputes') { if (!/^ch_[A-Za-z0-9_]+$/.test(verified.charge || '')) throw Error('Invalid charge'); charge=await stripe(env,fetcher,`charges/${encodeURIComponent(verified.charge)}`); }
      if (charge.livemode!==live || !/^pi_[A-Za-z0-9_]+$/.test(charge.payment_intent || '') || (kind==='charges' && !(charge.amount_refunded>0))) throw Error('Invalid charge');
      const row=await env.CHECKOUT_DB.prepare('SELECT ref FROM checkout_orders WHERE payment_intent = ?').bind(charge.payment_intent).first();
      if (!row) throw Error('Unknown payment');
      order=await getOrder(env.CHECKOUT_DB,row.ref);
      if (charge.amount!==order.amount || charge.currency!==order.currency) throw Error('Mismatched charge');
      if (live) {
        if (!Number.isInteger(charge.amount_refunded) || charge.amount_refunded<0 || charge.amount_refunded>charge.amount) throw Error('Invalid adjustment');
        const invoiceMatch=await env.CHECKOUT_DB.prepare('SELECT order_ref FROM checkout_invoices WHERE order_ref=? AND stripe_charge=?').bind(order.ref,charge.id).first();
        if (!invoiceMatch) throw Error('Mismatched invoice charge');
        adjustment=recordInvoiceAdjustment(env.CHECKOUT_DB,{order,event,charge,disputed:kind==='disputes' || charge.disputed===true});
      }
      status=holdTypes.get(event.type);
    }
    const statements=[env.CHECKOUT_DB.prepare('INSERT OR IGNORE INTO checkout_events (id) VALUES (?)').bind(event.id)];
    if (invoice) statements.push(invoice);
    if (adjustment) statements.push(adjustment);
    if (status==='paid_pending_draft') statements.push(env.CHECKOUT_DB.prepare("UPDATE checkout_orders SET status = 'paid_pending_draft', payment_intent = ?, address_json = ?, updated_at = CURRENT_TIMESTAMP WHERE ref = ? AND status IN ('awaiting_payment','expired','payment_failed','review_seasonal_session')").bind(payment,address,order.ref));
    else if (status?.startsWith('review_')) statements.push(env.CHECKOUT_DB.prepare('UPDATE checkout_orders SET status = ?, payment_intent = COALESCE(?, payment_intent), address_json = COALESCE(?, address_json), updated_at = CURRENT_TIMESTAMP WHERE ref = ?').bind(status,payment,address,order.ref));
    else if (status) statements.push(env.CHECKOUT_DB.prepare("UPDATE checkout_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE ref = ? AND status IN ('awaiting_payment','payment_failed','expired','review_seasonal_session')").bind(status,order.ref));
    await env.CHECKOUT_DB.batch(statements);
    if (lateCharge) {
      const refund=await stripe(env,fetcher,'refunds',{
        method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'christmas-cutoff-'+order.ref},
        body:new URLSearchParams({charge:lateCharge.id})
      });
      if (!/^re_[A-Za-z0-9_]+$/.test(refund.id || '') || refund.charge!==lateCharge.id ||
        !['succeeded','pending'].includes(refund.status)) throw Error('Seasonal refund requires operator review');
    }
    return json({received:true});
  } catch { return failure('Event could not be reconciled'); }
}
export async function handleCheckout(request,env,{fetcher=globalThis.fetch,now=Date.now,customPrint}={}) {
  const path=new URL(request.url).pathname;
  if (['/api/checkout/quote','/api/checkout/start'].includes(path) && request.method==='POST') return checkout(request,env,fetcher,now,customPrint);
  if (path==='/api/checkout/stripe-webhook' && request.method==='POST') return webhook(request,env,fetcher);
  const match=path.match(/^\/api\/checkout\/orders\/([a-f0-9]{32})$/);
  if (match && request.method==='GET') {
    if (!env.CHECKOUT_DB) return failure('Checkout unavailable',503);
    const order=await getOrder(env.CHECKOUT_DB,match[1]);
    if (!order) return failure('Order not found',404);
    return json({orderRef:order.ref,status:order.status,quantity:order.quantity,totalCents:order.amount,currency:order.currency});
  }
  return undefined;
}
