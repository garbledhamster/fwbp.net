import {createRenderTransfer} from './render-transfer.mjs';
import {readVerifiedRender} from './customer-print.mjs';
function secureUrl(value) {try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password && !u.hash;}catch{return false;}}
export function createConfiguredCustomDraft(env,{runtime,fetcher=globalThis.fetch,now=Date.now}={}) {
  const bound='FULFILLMENT_SERVICE' in (env||{});
  if (bound && (env.BOUND_CUSTOM_DRAFTS_ENABLED!=='true' || typeof env.FULFILLMENT_SERVICE?.fetch!=='function')) return null;
  const filesUrl=bound?'https://fulfillment.internal/files':env.CUSTOMER_ART_FILES_URL;
  const draftUrl=bound?'https://fulfillment.internal/draft':env.FULFILLMENT_URL;
  const send=(url,options)=>bound ? env.FULFILLMENT_SERVICE.fetch(new Request(url,options)) : fetcher(url,options);
  if (env?.CUSTOMER_ART_DRAFTS_ENABLED!=='true' || !env.CHECKOUT_DB?.prepare || !runtime?.renders?.get || typeof env.CUSTOMER_ART_TRANSFER_SECRET!=='string' || env.CUSTOMER_ART_TRANSFER_SECRET.length<32 || typeof env.MERCH_FULFILLMENT_SECRET!=='string' || env.MERCH_FULFILLMENT_SECRET.length<32 || !secureUrl(filesUrl) || !secureUrl(draftUrl)) return null;
  try {if(new URL(env.CHECKOUT_ORIGIN).origin!==env.CHECKOUT_ORIGIN || !secureUrl(env.CHECKOUT_ORIGIN)) return null;} catch {return null;}
  const post=async(url,body)=>{
    const response=await send(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.MERCH_FULFILLMENT_SECRET,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if (!response.ok) throw Error('Provider unavailable');
    return response.json();
  };
  return async ({id,quantity,recipient,customPrint})=>{
    await readVerifiedRender(runtime.renders,customPrint?.renderDigest);
    let row=await env.CHECKOUT_DB.prepare('SELECT custom_transfer_url,custom_file_id,custom_transfer_generation FROM checkout_orders WHERE ref = ?').bind(id).first();
    if (!row) throw Error('Order unavailable');
    if (!row.custom_transfer_url) {
      const url=await createRenderTransfer({origin:env.CHECKOUT_ORIGIN,ref:id,digest:customPrint.renderDigest,secret:env.CUSTOMER_ART_TRANSFER_SECRET,now:now(),ttl:86400,generation:row.custom_transfer_generation??0});
      await env.CHECKOUT_DB.prepare('UPDATE checkout_orders SET custom_transfer_url = ? WHERE ref = ? AND custom_transfer_url IS NULL').bind(url,id).run();
      row=await env.CHECKOUT_DB.prepare('SELECT custom_transfer_url,custom_file_id,custom_transfer_generation FROM checkout_orders WHERE ref = ?').bind(id).first();
    }
    let file;
    if (!row.custom_file_id) {
      file=await post(filesUrl,{action:'create',url:row.custom_transfer_url});
      if (!Number.isSafeInteger(file.id) || file.id<1) throw Error('Invalid file identity');
      await env.CHECKOUT_DB.prepare('UPDATE checkout_orders SET custom_file_id = ? WHERE ref = ? AND custom_file_id IS NULL').bind(String(file.id),id).run();
      row=await env.CHECKOUT_DB.prepare('SELECT custom_transfer_url,custom_file_id,custom_transfer_generation FROM checkout_orders WHERE ref = ?').bind(id).first();
      if (row.custom_file_id!==String(file.id)) throw Error('File identity changed');
    } else {
      const fileId=Number(row.custom_file_id);
      if (!Number.isSafeInteger(fileId) || fileId<1) throw Error('Invalid file identity');
      file=await post(filesUrl,{action:'status',id:fileId});
      if (file.id!==fileId) throw Error('File identity changed');
    }
    if (file.status==='waiting') return {code:'file_processing'};
    if (file.status==='failed') {
      if ((row.custom_transfer_generation??0)>=1) return {code:'artwork_rejected'};
      // A failed file can be replaced only after the order reference is known
      // not to exist. Ambiguous provider responses remain held for review.
      const lookup=new URL(draftUrl);lookup.searchParams.set('ref',id);
      const response=await send(lookup.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.MERCH_FULFILLMENT_SECRET}});
      if (response.status!==404 || (await response.json().catch(()=>({}))).code!=='order_not_found') return {code:'submission_uncertain'};
      const reset=await env.CHECKOUT_DB.prepare("UPDATE checkout_orders SET custom_transfer_url = NULL, custom_file_id = NULL, custom_transfer_generation = custom_transfer_generation + 1 WHERE ref = ? AND custom_file_id = ? AND custom_transfer_generation = 0 AND status = 'paid_pending_draft'").bind(id,row.custom_file_id).run();
      return reset.meta.changes===1 ? {code:'file_processing'} : {code:'submission_uncertain'};
    }
    if (file.status!=='ok') throw Error('Invalid file status');
    return post(draftUrl,{id,offerId:'custom-white-m',fileId:Number(row.custom_file_id),quantity,recipient});
  };
}
