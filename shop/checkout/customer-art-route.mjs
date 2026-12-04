const limit=20*1024*1024;
const response=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export function customerArtOwner(request) {
  const matches=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-customer_art='));
  if (matches.length!==1) return null;
  const value=matches[0].slice('__Host-customer_art='.length);
  return /^[a-f0-9]{64}$/.test(value)?value:null;
}
async function boundedBody(request) {
  if (Number(request.headers.get('content-length'))>limit || !request.body) throw Error('File exceeds 20 MB');
  const reader=request.body.getReader(), chunks=[]; let total=0;
  try { while (true) {const {value,done}=await reader.read(); if (done) break; total+=value.byteLength; if (total>limit) throw Error('File exceeds 20 MB'); chunks.push(value);} }
  finally { await reader.cancel().catch(()=>{}); }
  const bytes=new Uint8Array(total); let offset=0; for (const chunk of chunks) {bytes.set(chunk,offset); offset+=chunk.byteLength;} return bytes;
}
// Runtime must provide a trusted decoder and an atomic, bounded consume(owner).
// The stage leaves this route unavailable unless explicitly supplied.
export async function handleCustomerArt(request,{origin,runtime}={}) {
  const path=new URL(request.url).pathname;
  if (!path.startsWith('/api/customer-art/')) return undefined;
  if (!runtime?.service || typeof runtime.consume!=='function') return response({error:'Uploads unavailable'},503);
  if (request.method==='POST' && request.headers.get('origin')!==origin) return response({error:'Invalid origin'},403);
  if (path==='/api/customer-art/session' && request.method==='POST') {
    const token=customerArtOwner(request)||hex(crypto.getRandomValues(new Uint8Array(32)));
    return new Response('{}',{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':`__Host-customer_art=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`}});
  }
  const capability=customerArtOwner(request);
  if (!capability) return response({error:'Session required'},401);
  if (path==='/api/customer-art/uploads' && request.method==='POST') {
    if (request.headers.get('x-print-permission')!=='yes') return response({error:'Confirm permission to print'},400);
    if (!await runtime.consume(capability)) return response({error:'Upload limit reached'},429);
    try {
      const file=await runtime.service.upload({owner:capability,bytes:await boundedBody(request),contentType:request.headers.get('content-type'),permission:true});
      return response(file,201);
    } catch { return response({error:'Use a readable PNG or JPEG under 20 MB'},400); }
  }
  const match=path.match(/^\/api\/customer-art\/uploads\/([a-f0-9]{32})$/);
  if (match && request.method==='GET') {
    const file=await runtime.service.read({owner:capability,id:match[1]});
    if (!file) return response({error:'Not found'},404);
    return new Response(file.bytes,{headers:{'Content-Type':file.contentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  return response({error:'Not found'},404);
}
