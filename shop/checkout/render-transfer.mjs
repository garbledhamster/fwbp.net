import {readVerifiedRender} from './customer-print.mjs';
const text=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const valid=(ref,digest,secret)=>/^[a-f0-9]{32}$/.test(ref||'') && /^[a-f0-9]{64}$/.test(digest||'') && typeof secret==='string' && secret.length>=32;
async function key(secret){return crypto.subtle.importKey('raw',text.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
function message(ref,digest,expires,generation){return text.encode(`customer-render-v1\n${ref}\n${digest}\n${expires}\n${generation}`);}
export async function createRenderTransfer({origin,ref,digest,secret,now=Date.now(),ttl=3600,generation=0}) {
  const base=new URL(origin);
  if (base.protocol!=='https:' || base.origin!==origin || !valid(ref,digest,secret) || !Number.isInteger(ttl) || ttl<1 || ttl>86400 || !Number.isInteger(generation) || generation<0 || generation>1) throw Error('Invalid transfer configuration');
  const expires=Math.floor(now/1000)+ttl;
  const signature=hex(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),message(ref,digest,expires,generation))));
  return `${origin}/private/render-transfer/${ref}/${digest}?expires=${expires}&generation=${generation}&sig=${signature}`;
}
export async function handleRenderTransfer(request,{db,renders,secret,now=Date.now}={}) {
  const url=new URL(request.url),match=url.pathname.match(/^\/private\/render-transfer\/([a-f0-9]{32})\/([a-f0-9]{64})$/);
  if (!match) return undefined;
  const denied=()=>new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  if (request.method!=='GET' || !db?.prepare || !renders?.get || !valid(match[1],match[2],secret) || url.searchParams.size!==3) return denied();
  const [ref,digest]=match.slice(1), expiry=url.searchParams.get('expires'),sig=url.searchParams.get('sig'),generation=url.searchParams.get('generation');
  if (!/^\d{1,12}$/.test(expiry||'') || !/^[a-f0-9]{64}$/.test(sig||'') || !/^[01]$/.test(generation||'')) return denied();
  const expires=Number(expiry), current=Math.floor(now()/1000);
  if (expires<=current || expires>current+86400) return denied();
  const signature=new Uint8Array(sig.match(/../g).map(v=>parseInt(v,16)));
  if (!await crypto.subtle.verify('HMAC',await key(secret),signature,message(ref,digest,expires,Number(generation)))) return denied();
  try {
    const row=await db.prepare('SELECT ref,payment_intent,status,cart_json FROM checkout_orders WHERE ref = ?').bind(ref).first();
    if (!row || !row.payment_intent || !['paid_pending_draft','fulfillment_exception','draft'].includes(row.status) || JSON.parse(row.cart_json)?.[0]?.customPrint?.renderDigest!==digest) return denied();
    const bytes=await readVerifiedRender(renders,digest);
    return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  } catch {return denied();}
}
