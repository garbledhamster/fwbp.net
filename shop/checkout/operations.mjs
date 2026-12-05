// Private operations API. The caller supplies a durable store and a retry function
// that atomically rechecks payment and holds, then reconciles before creating.
const prefix = '/private/operations';
const headers = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store', 'x-content-type-options':'nosniff' };
const json = (status, body) => new Response(JSON.stringify(body), {status, headers});

export async function authorizedOperations(request, secret) {
  if (typeof secret !== 'string' || new TextEncoder().encode(secret).length < 32) return false;
  const match = /^Bearer ([\x21-\x7e]{1,512})$/.exec(request.headers.get('authorization') || '');
  if (!match) return false;
  const bytes = new TextEncoder();
  const algorithm = {name:'HMAC', hash:'SHA-256'};
  const expectedKey = await crypto.subtle.importKey('raw', bytes.encode(secret), algorithm, false, ['sign']);
  const candidateKey = await crypto.subtle.importKey('raw', bytes.encode(match[1]), algorithm, false, ['verify']);
  const message = bytes.encode('tackle-counter-operations-auth-v1');
  const signature = await crypto.subtle.sign('HMAC', expectedKey, message);
  return crypto.subtle.verify('HMAC', candidateKey, signature, message);
}

function controlView(controls) {
  return {orderIntakeOpen:controls.orderIntakeOpen === true, draftsPaused:controls.draftsPaused !== false, confirmationPaused:true};
}

function publicOrder(order) {
  const fields = ['id','ref','sessionId','paymentId','paymentIntent','status','draftId','reason','holdReason','fulfillmentStatus','providerLookup'];
  const result = Object.fromEntries(fields.filter(key => order[key] !== undefined).map(key => [key, order[key]]));
  if (Array.isArray(order.shipments)) result.shipments = order.shipments.map(({id, tracking, trackingUrl, status}) => ({id, tracking, trackingUrl, status}));
  return result;
}

function nextAction(order) {
  if (/production|transit|shipped|fulfilled|partial/i.test(`${order.status} ${order.fulfillmentStatus || ''}`)) return 'Review fulfillment and payment status before taking action; contact the provider if necessary.';
  if (/refund|dispute/i.test(`${order.status} ${order.reason || ''} ${order.holdReason || ''}`)) return 'Review the payment and unconfirmed fulfillment; decide whether to cancel or reconcile.';
  if (order.reason || order.holdReason) return 'Review the reason and resolve the provider or file issue before a controlled retry.';
  if (order.providerLookup === 'unavailable') return 'Check Printful for the saved fulfillment reference before acting.';
  if (order.draftId) return 'Inspect the unconfirmed draft and reconcile its reference before any further action.';
  return 'Review the payment and fulfillment status before retrying.';
}

async function parseBody(request) {
  const raw = await request.text();
  if (raw.length > 1024) throw Error('Body too large');
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid body');
  return value;
}

export async function handleOperations(request, env, {store, retryDraft, readSource} = {}) {
  if (!await authorizedOperations(request, env?.OPERATIONS_TOKEN)) return json(401, {error:'Unauthorized'});
  const url = new URL(request.url);
  if (url.search || !url.pathname.startsWith(`${prefix}/`)) return json(404, {error:'Not found'});
  if (!store) return json(503, {error:'Operations storage unavailable'});
  const path = url.pathname.slice(prefix.length);
  try {
    const invoiceMatch=path.match(/^\/orders\/([a-f0-9]{32})\/invoice$/);
    if (invoiceMatch && request.method==='GET') {
      const invoice=await store.getInvoice?.(invoiceMatch[1]);
      return invoice ? json(200,invoice) : json(404,{error:'Invoice not found'});
    }
    const sourceMatch=path.match(/^\/orders\/([a-f0-9]{32})\/source$/);
    if (sourceMatch && request.method==='GET') {
      const source=await readSource?.(sourceMatch[1]);
      if (!source || !(source.bytes instanceof Uint8Array) || !['image/png','image/jpeg'].includes(source.contentType)) return json(404,{error:'Not found'});
      return new Response(source.bytes,{headers:{'Content-Type':source.contentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }
    if (path === '/controls' && request.method === 'GET') {
      const controls = await store.getControls();
      return json(200, controlView(controls));
    }
    if ((path === '/controls/checkout' || path === '/controls/drafts') && request.method === 'POST') {
      let body;
      try { body = await parseBody(request); } catch { return json(400, {error:'Invalid request'}); }
      const key = path === '/controls/checkout' ? 'open' : 'paused';
      if (typeof body[key] !== 'boolean' || Object.keys(body).length !== 1) return json(400, {error:'Expected boolean control state'});
      const controls = key === 'open' ? await store.setOrderIntakeOpen(body.open) : await store.setDraftsPaused(body.paused);
      return json(200, controlView(controls));
    }
    const match = /^\/orders\/([A-Za-z0-9_-]{1,80})(?:\/(hold|retry))?$/.exec(path);
    if (!match) return json(404, {error:'Not found'});
    const [, id, action] = match;
    const order = await store.getOrder(id);
    if (!order) return json(404, {error:'Order not found'});
    if (!action && request.method === 'GET') return json(200, {order:publicOrder(order), nextAction:nextAction(order)});
    if (action === 'hold' && request.method === 'POST') {
      let body;
      try { body = await parseBody(request); } catch { return json(400, {error:'Invalid request'}); }
      if (!['refund','dispute'].includes(body.reason) || Object.keys(body).length !== 1) return json(400, {error:'Expected refund or dispute'});
      const held = await store.holdOrder(id, body.reason);
      if (!held) return json(404, {error:'Order not found'});
      return json(200, {order:publicOrder(held), nextAction:nextAction(held)});
    }
    if (action === 'retry' && request.method === 'POST') {
      if (!['paid_pending_draft','fulfillment_exception'].includes(order.status) || order.holdReason || /refund|dispute/i.test(order.reason || '')) return json(409, {error:'Order is not eligible for retry'});
      if ((await store.getControls()).draftsPaused !== false) return json(409, {error:'Draft creation is paused'});
      if (typeof retryDraft !== 'function') return json(503, {error:'Retry unavailable'});
      const result = await retryDraft(id);
      if (result?.status==='file_processing') return json(202, {status:result.status,draftId:null});
      return json(200, {draftId:result?.id ?? null});
    }
    return json(405, {error:'Method not allowed'});
  } catch {
    return json(503, {error:'Operation unavailable; review the durable order and provider before retrying'});
  }
}
