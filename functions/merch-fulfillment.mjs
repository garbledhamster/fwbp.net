import { createHash, timingSafeEqual } from 'node:crypto';

export class FulfillmentError extends Error {
  constructor(code, retryable = false, status = 409) { super(code); this.code = code; this.retryable = retryable; this.status = status; }
}
const fail = (code, retryable = false, status = 409) => { throw new FulfillmentError(code, retryable, status); };
const requiredAddress = ['name','address1','city','state_code','country_code','zip'];
const addressFields = [...requiredAddress,'address2','email','phone'];
const validString = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 200 && !/[\r\n]/.test(value);

const christmasOfferIds = new Set(['bryan-christmas-hat-2026','bryan-christmas-sweater-2026']);
const ownerSweatshirtOffer = 'owner-sweatshirt-charcoal-l-v1';

function frontFile(reference) {
  if (typeof reference === 'string' && /^[1-9]\d*$/.test(reference) && providerId(Number(reference))) {
    return {type:'front',id:Number(reference)};
  }
  let url;
  try { url = new URL(reference); } catch { fail('configuration_error', false, 503); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) fail('configuration_error', false, 503);
  return {type:'front',url:reference};
}

function validate(order, config) {
  if (!validString(config.token) || !/^\d+$/.test(config.storeId ?? '') || !validString(config.secret) || config.secret.length < 32) fail('configuration_error', false, 503);
  const operation=order?.offerId;
  const seasonal=christmasOfferIds.has(operation);
  const owner=config.allowOwnerSweatshirt===true && operation===ownerSweatshirtOffer;
  const custom=config.allowCustom===true && operation==='custom-white-m' && providerId(order.fileId);
  const keys=seasonal ? 'id,offerId,quantity,recipient,seasonalFrontFile' : custom ? 'fileId,id,offerId,quantity,recipient' : owner ? 'id,offerId,pinnedFiles,quantity,recipient' : 'id,offerId,quantity,recipient';
  if (!order || Object.keys(order).sort().join(',') !== keys || typeof order.id !== 'string' || !/^[a-z\d_-]{1,32}$/i.test(order.id) ||
    (operation !== 'classic-white-m' && !seasonal && !custom && !owner) || !Number.isInteger(order.quantity) || order.quantity < 1 || order.quantity > 5 || (owner && order.quantity!==1)) fail('invalid_order', false, 400);
  const address = order.recipient;
  if (!address || typeof address !== 'object' || Array.isArray(address) || Object.keys(address).some(k => !addressFields.includes(k)) ||
    !requiredAddress.every(k => validString(address[k])) || Object.values(address).some(v => !validString(v)) || address.country_code !== 'US') fail('invalid_recipient', false, 400);
  if (owner) {
    let ids;
    try { ids=JSON.parse(config.ownerSweatshirtFiles); } catch { fail('configuration_error', false, 503); }
    if (!ids || typeof ids!=='object' || Array.isArray(ids) || Object.keys(ids).sort().join(',')!=='back,front' || !providerId(ids.front) || !providerId(ids.back) || ids.front===ids.back) fail('configuration_error', false, 503);
    if (order.pinnedFiles?.front!==ids.front || order.pinnedFiles?.back!==ids.back || Object.keys(order.pinnedFiles).length!==2) fail('configuration_error', false, 503);
    return {variant:16884,files:[{type:'front',id:ids.front},{type:'back',id:ids.back}]};
  }
  if (custom) return {variant:4874,files:[{type:'front',id:order.fileId}]};
  const file=frontFile(seasonal ? order.seasonalFrontFile?.url : config.frontFile ?? config.frontFileUrl);
  if (seasonal) {
    const url=file.url && new URL(file.url);
    if (!url || url.origin !== config.seasonalAssetOrigin || !/^[a-f0-9]{64}$/.test(order.seasonalFrontFile?.digest || '') ||
      !url.pathname.endsWith('/'+order.seasonalFrontFile.digest+'.png')) fail('configuration_error', false, 503);
  }
  return {variant:4874,files:[file]};
}

function verifyDraft(draft, order, spec) {
  const item = draft?.items?.[0];
  const printFiles=Array.isArray(item?.files) ? item.files.filter(candidate=>candidate?.type!=='preview') : [];
  const matchesFiles=spec.files.every(file => printFiles.some(artwork =>
    (artwork?.type===file.type || (file.type==='front' && artwork?.type==='default')) &&
    (file.id ? artwork?.id===file.id : artwork?.url===file.url)));
  if (!providerId(draft?.id) || draft.external_id!==order.id || draft.status!=='draft' || draft.items?.length!==1 ||
    item?.variant_id!==spec.variant || item.quantity!==order.quantity || printFiles.length!==spec.files.length || !matchesFiles ||
    Object.entries(order.recipient).some(([key,value])=>draft.recipient?.[key]!==value)) fail('draft_mismatch');
  if (item.discontinued || item.out_of_stock) fail('variant_unavailable');
  if (printFiles.some(artwork=>artwork.status==='failed')) fail('artwork_rejected');
  if (spec.variant===16884 && printFiles.some(artwork=>artwork.status!=='ok' || artwork.width!==2400 || artwork.height!==3200 || artwork.dpi<200 || !Number.isFinite(artwork.dpi))) fail('artwork_rejected');
  return {id:draft.id,status:'draft',externalId:order.id};
}

async function verifySeasonalFile(file, fetcher) {
  let response;
  try { response=await fetcher(file.url,{redirect:'error',signal:AbortSignal.timeout(8000)}); }
  catch { fail('provider_unavailable', true, 503); }
  if (!response.ok || !response.body) fail('provider_unavailable', true, 503);
  if (!/^image\/png(?:;|$)/i.test(response.headers.get('Content-Type') || '')) fail('artwork_rejected');
  const hash=createHash('sha256');
  const reader=response.body.getReader();
  let length=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      length+=value.byteLength;
      if (length>20*1024*1024) { await reader.cancel(); fail('artwork_rejected'); }
      hash.update(value);
    }
  } catch (error) {
    if (error instanceof FulfillmentError) throw error;
    fail('provider_unavailable', true, 503);
  } finally { reader.releaseLock(); }
  if (length===0 || hash.digest('hex')!==file.digest) fail('artwork_rejected');
}

export async function fulfill(order, config, fetcher = fetch) {
  const spec = validate(order, config);
  const headers = { Authorization:`Bearer ${config.token}`, 'X-PF-Store-Id':config.storeId, 'Content-Type':'application/json' };
  const lookup = async () => {
    let response;
    try { response = await fetcher(`https://api.printful.com/orders/@${order.id}`, {headers, signal:AbortSignal.timeout(10000)}); }
    catch { fail('provider_unavailable', true, 503); }
    if (response.status === 404) return null;
    if (!response.ok) fail(response.status >= 500 || response.status === 429 ? 'provider_unavailable' : 'provider_access_error', response.status >= 500 || response.status === 429, 503);
    let body;
    try { body = await response.json(); } catch { fail('provider_invalid_response', true, 503); }
    if (!body?.result || typeof body.result !== 'object') fail('provider_invalid_response', true, 503);
    return body.result;
  };
  const existing = await lookup();
  if (existing) return verifyDraft(existing, order, spec);
  if (order.seasonalFrontFile) await verifySeasonalFile(order.seasonalFrontFile,fetcher);
  let response;
  try {
    response = await fetcher('https://api.printful.com/orders?confirm=false', {method:'POST',headers,signal:AbortSignal.timeout(10000),body:JSON.stringify({external_id:order.id,recipient:order.recipient,items:[{variant_id:spec.variant,quantity:order.quantity,files:spec.files}]})});
  } catch { fail('submission_uncertain', true, 503); }
  if (!response.ok) {
    // A duplicate reference can result from concurrent submissions; never update or confirm it.
    if (response.status === 400 || response.status === 409) {
      const found = await lookup();
      if (found) return verifyDraft(found, order, spec);
      fail('provider_rejected', false);
    }
    fail('submission_uncertain', true, 503);
  }
  let result;
  try { result = (await response.json()).result; } catch { fail('submission_uncertain', true, 503); }
  if (!result || typeof result !== 'object') fail('submission_uncertain', true, 503);
  return verifyDraft(result, order, spec);
}

export function authorized(header, secret) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof header !== 'string') return false;
  const expected = Buffer.from(`Bearer ${secret}`); const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const providerStatuses = new Set(['draft','pending','failed','canceled','onhold','inprocess','partial','fulfilled']);
function safeTrackingUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}
function providerId(value) { return Number.isSafeInteger(value) && value > 0; }

async function readStatus(query, config, fetcher) {
  if (!query || Object.keys(query).length !== 1 || typeof query.ref !== 'string' || !/^[a-z\d_-]{1,32}$/i.test(query.ref)) fail('invalid_reference', false, 400);
  if (!validString(config.token) || !/^\d+$/.test(config.storeId ?? '')) fail('configuration_error', false, 503);
  let response;
  try { response = await fetcher(`https://api.printful.com/orders/@${query.ref}`, {headers:{Authorization:`Bearer ${config.token}`, 'X-PF-Store-Id':config.storeId},signal:AbortSignal.timeout(10000)}); }
  catch { fail('provider_unavailable', true, 503); }
  if (response.status === 404) fail('order_not_found', false, 404);
  if (!response.ok) fail(response.status >= 500 || response.status === 429 ? 'provider_unavailable' : 'provider_access_error', response.status >= 500 || response.status === 429, 503);
  let result;
  try { result = (await response.json()).result; } catch { fail('provider_invalid_response', true, 503); }
  if (!result || !providerId(result.id) || result.external_id !== query.ref) fail('draft_mismatch');
  if (result.shipments !== undefined && !Array.isArray(result.shipments)) fail('provider_invalid_response', true, 503);
  const shipments = (result.shipments || []).filter(shipment => providerId(shipment?.id)).map(shipment => ({
    id:shipment.id,
    tracking:typeof shipment.tracking_number === 'string' && /^[a-z\d -]{1,100}$/i.test(shipment.tracking_number) ? shipment.tracking_number : null,
    trackingUrl:safeTrackingUrl(shipment.tracking_url),
    status:shipment.shipped_at || shipment.ship_date ? 'shipped' : 'unknown'
  }));
  return {id:result.id,externalId:query.ref,status:providerStatuses.has(result.status) ? result.status : 'unknown',shipments};
}

export async function handleFulfillment(request, config, fetcher = fetch) {
  if (!authorized(request.authorization, config.secret)) return {status:401,body:{code:'unauthorized',retryable:false}};
  if (!['GET','POST'].includes(request.method)) return {status:405,body:{code:'method_not_allowed',retryable:false}};
  try { return {status:200,body:request.method === 'GET' ? await readStatus(request.query,config,fetcher) : await fulfill(request.body,config,fetcher)}; }
  catch (error) {
    if (error instanceof FulfillmentError) return {status:error.status,body:{code:error.code,retryable:error.retryable}};
    return {status:503,body:{code:'service_error',retryable:true}};
  }
}
