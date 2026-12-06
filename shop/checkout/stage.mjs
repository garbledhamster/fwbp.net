import {pruneOrphanReservations} from './orphan-retention.mjs';
import { deliverPendingReviewNotices, handleReviews } from './reviews.mjs';
import { createConfiguredReviewMail } from './review-mail.mjs';
import { handleCheckout, getOrder } from './worker.mjs';
import { handleOperations } from './operations.mjs';
import { handleCustomerArt } from './customer-art-route.mjs';
import { createConfiguredCustomerArtRuntime } from './customer-art-runtime.mjs';
import { handleRenderTransfer } from './render-transfer.mjs';
import { createConfiguredCustomDraft } from './custom-draft.mjs';
import { createConfiguredCustomPrint } from './custom-template.mjs';
import { getInvoice } from './invoices.mjs';
import { handleDesignReview } from './design-review.mjs';

const draftTimeout = 20_000;
const stageHeaders = {
  'Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'X-Robots-Tag':'noindex, nofollow'
};
const exceptions = new Set([
  'artwork_rejected', 'configuration_error', 'draft_mismatch', 'provider_unavailable',
  'invalid_order', 'invalid_recipient', 'provider_rejected', 'provider_access_error', 'custom_render_unavailable',
  'provider_invalid_response', 'submission_uncertain', 'variant_unavailable', 'file_processing'
]);

async function hasBrowserAccess(request,password) {
  if (typeof password !== 'string' || password.length < 32) return false;
  const header=request.headers.get('authorization') || '';
  const expected='Basic '+btoa('merch:'+password);
  if (header.length !== expected.length) return false;
  const bytes = new TextEncoder();
  const algorithm = {name:'HMAC',hash:'SHA-256'};
  const key = await crypto.subtle.importKey('raw',bytes.encode(password),algorithm,false,['sign','verify']);
  const proof = await crypto.subtle.sign('HMAC',key,bytes.encode(expected));
  return crypto.subtle.verify('HMAC',key,proof,bytes.encode(header));
}

export function operationsStore(db,readFulfillment) {
  async function getControls() {
    const row=await db.prepare('SELECT order_intake_open, drafts_paused FROM checkout_controls WHERE id = ?').bind(1).first();
    return {orderIntakeOpen:row?.order_intake_open===1,draftsPaused:row?.drafts_paused!==0};
  }
  async function getOrderView(id) {
    const row=await db.prepare('SELECT ref,session_id,payment_intent,status,draft_id,fulfillment_reason,fulfillment_status FROM checkout_orders WHERE ref = ?').bind(id).first();
    if (!row) return null;
    const holdReason = row.status.startsWith('review_') ? row.status.slice(7) : undefined;
    const order={ref:row.ref,sessionId:row.session_id,paymentIntent:row.payment_intent,status:row.status,
      draftId:row.draft_id,reason:row.fulfillment_reason,holdReason,fulfillmentStatus:row.fulfillment_status};
    if (order.draftId && readFulfillment) {
      const provider=await readFulfillment(order);
      if (provider) return {...order,fulfillmentStatus:provider.status,shipments:provider.shipments};
      return {...order,providerLookup:'unavailable'};
    }
    return order;
  }
  return {
    getControls,
    getOrder:getOrderView,
    getInvoice:id=>getInvoice(db,id),
    async setOrderIntakeOpen(open) {
      await db.prepare('UPDATE checkout_controls SET order_intake_open = ? WHERE id = ?').bind(Number(open),1).run();
      return getControls();
    },
    async setDraftsPaused(paused) {
      await db.prepare('UPDATE checkout_controls SET drafts_paused = ? WHERE id = ?').bind(Number(paused),1).run();
      return getControls();
    },
    async holdOrder(id,reason) {
      await db.prepare("UPDATE checkout_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE ref = ? AND status IN ('paid_pending_draft','draft','fulfillment_exception')")
        .bind('review_'+reason,id).run();
      return getOrderView(id);
    }
  };
}

function recipientDetails(shipping) {
  const address=shipping.address;
  return {name:shipping.name,address1:address.line1,
    ...(address.line2?.trim() ? {address2:address.line2} : {}),
    city:address.city,state_code:address.state,zip:address.postal_code,country_code:address.country};
}

function fulfillmentTarget(env) {
  if (typeof env.MERCH_FULFILLMENT_SECRET!=='string' || env.MERCH_FULFILLMENT_SECRET.length<32) return null;
  // An explicitly configured binding is authoritative, even if broken.
  if ('FULFILLMENT_SERVICE' in env) return typeof env.FULFILLMENT_SERVICE?.fetch === 'function' ? new URL('https://fulfillment.internal/draft') : null;
  if (!env.FULFILLMENT_URL) return null;
  const target=new URL(env.FULFILLMENT_URL);
  if (target.protocol!=='https:' || target.username || target.password || target.hash) throw Error('Invalid fulfillment endpoint');
  return target;
}

function fulfillmentFetch(env,fetcher,target,options) {
  return 'FULFILLMENT_SERVICE' in env ? env.FULFILLMENT_SERVICE.fetch(new Request(target,options)) : fetcher(target,options);
}

async function lookupFulfillment(env,fetcher,order) {
  try {
    const target=fulfillmentTarget(env);
    if (!target) return null;
    target.searchParams.set('ref',order.ref);
    const response=await fulfillmentFetch(env,fetcher,target,{method:'GET',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{Authorization:'Bearer '+env.MERCH_FULFILLMENT_SECRET}});
    if (!response.ok) return null;
    const result=await response.json();
    if (result.externalId!==order.ref || String(result.id)!==order.draftId || typeof result.status!=='string' || !Array.isArray(result.shipments)) return null;
    return result;
  } catch { return null; }
}

export async function dispatchDraft(env,id,fetcher=fetch,{manual=false,customDraft}={}) {
  const db=env.CHECKOUT_DB;
  const target=fulfillmentTarget(env);
  if (!db || !target) return null;
  const claim = crypto.randomUUID();
  const now = Date.now();
  const claimed = await db.prepare(`
    UPDATE checkout_orders SET draft_claim = ?, draft_claim_until = ?
    WHERE ref = ? AND payment_intent IS NOT NULL AND address_json IS NOT NULL AND draft_id IS NULL
    AND (status = 'paid_pending_draft' OR (? = 1 AND status = 'fulfillment_exception'))
    AND (draft_claim_until IS NULL OR draft_claim_until < ?)
    AND EXISTS (SELECT 1 FROM checkout_controls WHERE id = 1 AND drafts_paused = 0)
  `).bind(claim,now+3*draftTimeout,id,Number(manual),now).run();
  if (claimed.meta.changes!==1) return null;

  let draftId=null, reason=null;
  try {
    const order = await getOrder(db,id);
    if (!['paid_pending_draft','fulfillment_exception'].includes(order?.status)) return null;
    const controls=await operationsStore(db).getControls();
    if (controls.draftsPaused) return null;
    let draft,ok;
    if (order.cart?.[0]?.customPrint) {
      if (('FULFILLMENT_SERVICE' in env && env.BOUND_CUSTOM_DRAFTS_ENABLED!=='true') || typeof customDraft!=='function') { reason='custom_render_unavailable'; return null; }
      // Only a trusted injected handler may transfer the immutable render.
      draft=await customDraft({id,quantity:order.quantity,recipient:recipientDetails(order.address),customPrint:order.cart[0].customPrint});
      ok=true;
    } else {
      const seasonal=order.cart?.[0]?.seasonalPrint;
      if (seasonal && 'FULFILLMENT_SERVICE' in env && env.BOUND_SEASONAL_DRAFTS_ENABLED!=='true') {reason='configuration_error';return null;}
      const offerId=order.cart?.[0]?.offerId === 'owner-sweatshirt-charcoal-l-v1' ? order.cart[0].offerId : seasonal?.artwork[0]?.id ?? 'classic-white-m';
      const ownerPrint=order.cart?.[0]?.ownerPrint;
      const owner=offerId==='owner-sweatshirt-charcoal-l-v1';
      if (owner && (!ownerPrint || ownerPrint.variantId!==16884 || ownerPrint.dpi!==200)) {reason='configuration_error';return null;}
      const response=await fulfillmentFetch(env,fetcher,target,{method:'POST',redirect:'error',signal:AbortSignal.timeout(draftTimeout),
        headers:{Authorization:'Bearer '+env.MERCH_FULFILLMENT_SECRET,'Content-Type':'application/json'},
        body:JSON.stringify({id,offerId,quantity:order.quantity,recipient:recipientDetails(order.address),...(seasonal ? {seasonalFrontFile:seasonal.frontFile} : {}),...(owner ? {pinnedFiles:{front:ownerPrint.front.id,back:ownerPrint.back.id}} : {})})});
      draft=await response.json(); ok=response.ok;
    }
    if (ok && draft?.status==='draft' && draft.externalId===id && /^\d+$/.test(String(draft.id))) {
      draftId=String(draft.id);
    } else {
      reason=exceptions.has(draft?.code)?draft.code:'provider_unavailable';
    }
  } catch {
    reason='provider_unavailable';
  } finally {
    await db.prepare(`
      UPDATE checkout_orders SET draft_id = COALESCE(?,draft_id),
      fulfillment_status = CASE WHEN ? IS NOT NULL THEN 'draft' ELSE fulfillment_status END,
      fulfillment_reason = ?, draft_claim = NULL, draft_claim_until = NULL, updated_at = CURRENT_TIMESTAMP,
      status = CASE
        WHEN status LIKE 'review_%' THEN status
        WHEN ? IS NOT NULL THEN 'draft'
        WHEN ? = 'file_processing' THEN 'paid_pending_draft'
        WHEN ? IS NOT NULL THEN 'fulfillment_exception' ELSE status END
      WHERE ref = ? AND draft_claim = ?
    `).bind(draftId,draftId,reason,draftId,reason,reason,id,claim).run();
  }
  if (reason==='file_processing' && manual) return {status:reason};
  if (reason && manual) throw Error(reason);
  return draftId ? {id:draftId,status:'draft',externalId:id} : null;
}

async function processPending(env,fetcher,customDraft) {
  if (!env.CHECKOUT_DB || !fulfillmentTarget(env)) return;
  const controls=await operationsStore(env.CHECKOUT_DB).getControls();
  if (controls.draftsPaused) return;
  const {results} = await env.CHECKOUT_DB.prepare(`
    SELECT ref FROM checkout_orders
    WHERE status = 'paid_pending_draft' AND (draft_claim_until IS NULL OR draft_claim_until < ?)
    ORDER BY created_at LIMIT 5
  `).bind(Date.now()).all();
  await Promise.all(results.map(({ref})=>dispatchDraft(env,ref,fetcher,{customDraft})));
}

export function createStage({fetcher=globalThis.fetch,customerArtRuntime,customPrint,customDraft,sendReviewMail}={}) {
  return {
    async fetch(request,env,ctx) {
      const reviewSender=sendReviewMail ?? createConfiguredReviewMail(env,{fetcher});
      const url=new URL(request.url);
      const runtime=customerArtRuntime ?? createConfiguredCustomerArtRuntime(env,{fetcher});
      const draftHandler='FULFILLMENT_SERVICE' in env ? createConfiguredCustomDraft(env,{runtime,fetcher}) : (customDraft ?? createConfiguredCustomDraft(env,{runtime,fetcher}));
      const printHandler='FULFILLMENT_SERVICE' in env ? (draftHandler ? createConfiguredCustomPrint(env,runtime) : null) : (customPrint ?? (draftHandler ? createConfiguredCustomPrint(env,runtime) : null));
      if (url.pathname === '/api/checkout/stripe-webhook' && request.method === 'POST') {
        const response=await handleCheckout(request,env,{fetcher});
        if (response.ok) ctx?.waitUntil(processPending(env,fetcher,draftHandler));
        return response;
      }
      if (url.pathname.startsWith('/private/reviews/')) return handleReviews(request,env,{sendMail:reviewSender});
      if (url.pathname.startsWith('/private/render-transfer/')) {
        return await handleRenderTransfer(request,{db:env.CHECKOUT_DB,renders:runtime?.renders,secret:env.CUSTOMER_ART_TRANSFER_SECRET}) ?? new Response('Not found',{status:404});
      }
      const store=env.CHECKOUT_DB && operationsStore(env.CHECKOUT_DB);
      if (url.pathname === '/private/operations/design-reviews' || url.pathname.startsWith('/private/operations/design-reviews/')) return handleDesignReview(request,env,{operations:true});
      if (url.pathname.startsWith('/private/operations/')) {
        const readableStore=env.CHECKOUT_DB && operationsStore(env.CHECKOUT_DB,order=>lookupFulfillment(env,fetcher,order));
        return handleOperations(request,env,{store:readableStore,retryDraft:id=>dispatchDraft(env,id,fetcher,{manual:true,customDraft:draftHandler}),readSource:runtime?.readPaidSource});
      }
      if (!await hasBrowserAccess(request,env.STAGE_ACCESS_PASSWORD)) {
        return new Response('Private merch rehearsal',{status:401,headers:{...stageHeaders,'WWW-Authenticate':'Basic realm="Private merch rehearsal", charset="UTF-8"'}});
      }
      if (url.pathname === '/api/design-reviews') {
        const response=await handleDesignReview(request,env,{runtime});
        const privateResponse=new Response(response.body,response);
        for (const [name,value] of Object.entries(stageHeaders)) privateResponse.headers.set(name,value);
        return privateResponse;
      }
      const uploadResponse=await handleCustomerArt(request,{origin:env.CHECKOUT_ORIGIN,runtime});
      if (uploadResponse) {
        const privateResponse=new Response(uploadResponse.body,uploadResponse);
        for (const [name,value] of Object.entries(stageHeaders)) privateResponse.headers.set(name,value);
        return privateResponse;
      }
      let handlerEnv=env;
      if (['/api/checkout/quote','/api/checkout/start'].includes(url.pathname)) {
        const controls=await store?.getControls();
        handlerEnv={...env,CHECKOUT_ENABLED:controls?.orderIntakeOpen ? env.CHECKOUT_ENABLED : 'false',...('FULFILLMENT_SERVICE' in env && env.BOUND_SEASONAL_DRAFTS_ENABLED!=='true' ? {CHRISTMAS_CHECKOUT_ENABLED:'false'} : {})};
      }
      const response=await handleReviews(request,handlerEnv,{sendMail:reviewSender}) ?? await handleCheckout(request,handlerEnv,{fetcher,customPrint:printHandler}) ?? (url.pathname.startsWith('/api/')
        ? new Response('Not found',{status:404}) : await env.ASSETS?.fetch(request) ?? new Response('Not found',{status:404}));
      const privateResponse=new Response(response.body,response);
      for (const [name,value] of Object.entries(stageHeaders)) privateResponse.headers.set(name,value);
      return privateResponse;
    },
    scheduled(_event,env,ctx) {
      const reviewSender=sendReviewMail ?? createConfiguredReviewMail(env,{fetcher});
      const runtime=customerArtRuntime ?? createConfiguredCustomerArtRuntime(env,{fetcher});
      const draftHandler='FULFILLMENT_SERVICE' in env ? createConfiguredCustomDraft(env,{runtime,fetcher}) : (customDraft ?? createConfiguredCustomDraft(env,{runtime,fetcher}));
      ctx.waitUntil(processPending(env,fetcher,draftHandler));
      if (reviewSender) ctx.waitUntil(deliverPendingReviewNotices(env,reviewSender));
      if (runtime?.retention) ctx.waitUntil(pruneOrphanReservations(env.CHECKOUT_DB).then(()=>runtime.retention.cleanup()));
    }
  };
}

export default createStage();
