import {authorized, handleFulfillment} from '../../functions/merch-fulfillment.mjs';

// This Worker has no public route. Only the fixed offer is enabled in this slice.
export function createFixedDraftService({fetcher=globalThis.fetch}={}) {
  return {async fetch(request,env) {
    const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
    if (env.FIXED_DRAFT_ENABLED!=='true') return reply({code:'configuration_error'},503);
    if (!authorized(request.headers.get('authorization'),env.MERCH_FULFILLMENT_SECRET)) return reply({code:'unauthorized'},401);
    const url=new URL(request.url);
    if (url.pathname!=='/draft' || !['GET','POST'].includes(request.method)) return reply({code:'invalid_request'},400);
    let body, query;
    if (request.method==='POST') {
      if (url.search || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'') || Number(request.headers.get('content-length')||0)>4096 || !request.body) return reply({code:'invalid_request'},400);
      const reader=request.body.getReader(), chunks=[]; let size=0;
      try {
        while(true) { const part=await reader.read(); if(part.done) break; size+=part.value.length; if(size>4096) {await reader.cancel(); return reply({code:'invalid_request'},400);} chunks.push(part.value); }
        const bytes=new Uint8Array(size); let offset=0; for(const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length;}
        body=JSON.parse(new TextDecoder().decode(bytes));
      } catch {return reply({code:'invalid_request'},400);}
      if (!body || body.offerId!=='classic-white-m') return reply({code:'invalid_order'},400);
    } else {
      if (url.searchParams.size!==1 || !url.searchParams.has('ref')) return reply({code:'invalid_request'},400);
      query={ref:url.searchParams.get('ref')};
    }
    const result=await handleFulfillment({method:request.method,authorization:request.headers.get('authorization'),body,query},
      {secret:env.MERCH_FULFILLMENT_SECRET,token:env.PRINTFUL_TOKEN,storeId:env.PRINTFUL_STORE_ID,frontFile:env.PRINTFUL_FRONT_FILE,allowCustom:false},fetcher);
    return reply(result.body,result.status);
  }};
}
export default createFixedDraftService();
