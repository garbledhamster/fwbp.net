import {authorized} from './merch-fulfillment.mjs';
export async function handleCustomFiles(request,config,fetcher=fetch) {
  if (!authorized(request.authorization,config.secret)) return {status:401,body:{code:'unauthorized'}};
  const bad=()=>({status:400,body:{code:'invalid_request'}});
  if (typeof config.token!=='string' || !config.token || !/^\d+$/.test(config.storeId||'')) return {status:503,body:{code:'configuration_error'}};
  const body=request.body;let target,options={};
  if (body?.action==='create' && Object.keys(body).sort().join(',')==='action,url') {
    try {
      const url=new URL(body.url),origin=new URL(config.transferOrigin);
      if(origin.protocol!=='https:' || origin.origin!==config.transferOrigin || url.username || url.password || url.hash || url.origin!==origin.origin || !/^\/private\/render-transfer\/[a-f0-9]{32}\/[a-f0-9]{64}$/.test(url.pathname) || url.searchParams.size!==3 || !/^\d{1,12}$/.test(url.searchParams.get('expires')||'') || !/^[01]$/.test(url.searchParams.get('generation')||'') || !/^[a-f0-9]{64}$/.test(url.searchParams.get('sig')||'')) return bad();
    } catch {return bad();}
    target='https://api.printful.com/files';options={method:'POST',body:JSON.stringify({url:body.url,visible:false})};
  } else if (body?.action==='status' && Object.keys(body).sort().join(',')==='action,id' && Number.isSafeInteger(body.id) && body.id>0) {
    target=`https://api.printful.com/files/${body.id}`;
  } else return bad();
  try {
    const response=await fetcher(target,{...options,headers:{Authorization:`Bearer ${config.token}`,'X-PF-Store-Id':config.storeId,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!response.ok) return {status:503,body:{code:'provider_unavailable'}};
    const file=(await response.json()).result;
    if (!Number.isSafeInteger(file?.id) || file.id<1 || !['waiting','ok','failed'].includes(file.status) || (body.action==='status' && file.id!==body.id) || (body.action==='create' && file.url!==body.url)) return {status:503,body:{code:'provider_invalid_response'}};
    return {status:200,body:{id:file.id,status:file.status}};
  } catch {return {status:503,body:{code:'provider_unavailable'}};}
}
