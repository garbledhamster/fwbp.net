import {customerArtOwner} from './customer-art-route.mjs';
import {keyFor} from './customer-art.mjs';
import {authorizedOperations} from './operations.mjs';
// Private owner-pilot review snapshots only. This route never creates an order.
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const known=new Set(['bp','fwbp','fwbp-classic','original-fwbp-05','original-fwbp-06','original-fwbp-07','original-fwbp-08','bryan-thumbs-up','walleye-catch','northern-pike','kayak-bryan','underwater-camera','keep-on-jigging','over-the-shoulder','on-the-jig','walleye-portrait','bryan-portrait','face-to-face','leaning-in','welcome-bryan','jig','ice-jig-v1','sunburst-spoon-v1','river-stripe-spoon-v1','bryan-ice-outfit-v1','bryan-kayak-outfit-v1','fwbp-dot-net-v1']);
for (const id of ['shape-circle-v1', 'shape-square-v1', 'shape-oval-v1', 'shape-diamond-v1', 'shape-triangle-v1', 'shape-half-circle-v1', 'shape-half-ring-v1', 'shape-rectangle-v1', 'shape-arrow-v1', 'shape-border-v1', 'shape-splash-v1']) known.add(id);
const products=new Set(['tee','sweatshirt','longsleeve','hoodie','hat','beanie','mug','tumbler','bottle','sticker']);
const str=(s,n)=>typeof s==='string' && s.length>0 && s.length<=n && !/[\u0000-\u001f\u007f]/u.test(s);
const num=(x,min,max)=>typeof x==='number' && Number.isFinite(x) && x>=min && x<=max;
const uploadId=/^upload:[a-f0-9]{32}$/;
const validSource=source=>known.has(source) || (typeof source==='string' && uploadId.test(source));
const color=value=>typeof value==='string' && /^#[a-f0-9]{6}$/i.test(value);
function validLetters(x) {
 if (x.art!=='designer-text-v1' || typeof x.text!=='string' || x.text.length>200 || !x.text.trim()
   || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(x.text)
   || !color(x.style?.color) || x.style.fontFamily!=='sans-serif'
   || !Array.isArray(x.artRanges) || x.artRanges.length>40) return false;
 let offset=0;
 const boundaries=new Set([0]);
 for(const character of x.text) { offset+=character.length; boundaries.add(offset); }
 let end=0;
 return x.artRanges.every(range=>{
  if (!range || !boundaries.has(range.start) || !boundaries.has(range.end)
    || range.start<end || range.start>=range.end || !validSource(range.art)) return false;
  end=range.end;
  return true;
 });
}
function layer(x) {
 if (!x || (x.kind==='text' ? !validLetters(x) : x.kind!==undefined || !validSource(x.art))
   || (x.artworkVersion!==undefined && x.artworkVersion!==1) || (x.tint!=null && !color(x.tint))) return false;
 const g=x.geometry;
 // Preserve intentional edge cropping for staff to assess in review.
 return g && num(g.x,-35,135) && num(g.y,-35,135) && num(g.size,0.01,200)
   && (g.height===undefined || num(g.height,0.01,600))
   && (g.parentCell===undefined || g.parentCell==='area' || /^r[1-4]c[1-4]$/.test(g.parentCell))
   && (g.rotation===undefined || num(g.rotation,-360,360)) && (g.opacity===undefined || num(g.opacity,0,100))
   && (x.ink==null || str(x.ink,40)) && (x.id===undefined || str(x.id,80));
}
// Grid metadata is bounded JSON, and cannot carry embedded files or URLs.
function safeGrid(x,depth=0) {
 if (depth>5) return false;
 if (x===null || typeof x==='boolean') return true;
 if (typeof x==='number') return Number.isFinite(x) && Math.abs(x)<=10000;
 if (typeof x==='string') return x.length<=100 && !/[\u0000-\u001f\u007f]/u.test(x) && !/^(?:data:|https?:|upload:)/i.test(x);
 if (Array.isArray(x)) return x.length<=40 && x.every(v=>safeGrid(v,depth+1));
 return x && typeof x==='object' && Object.keys(x).length<=20 && Object.entries(x).every(([k,v])=>/^[a-zA-Z][a-zA-Z0-9]*$/.test(k) && safeGrid(v,depth+1));
}
function valid(input) {
 const l=input?.line;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input?.id||'') || !str(input.name,80) || !input.name.trim() || !l || !products.has(l.product) || !Number.isSafeInteger(l.model) || l.model<1 || !Number.isSafeInteger(l.variantId) || l.variantId<1 || !str(l.color,80) || !str(l.size,40) || !Array.isArray(l.prints) || l.prints.length<1 || l.prints.length>6) return false;
 let count=0;
 for (const p of l.prints) {
  if (!p || !str(p.label,40) || (p.gridSettings!==undefined && !safeGrid(p.gridSettings))) return false;
  const layers=p.layers ?? (p.art ? [p] : []);
  if (!Array.isArray(layers) || layers.length>20 || !layers.every(layer)) return false;
  count+=layers.length;
  if (p.art && !layer(p)) return false;
 }
 return count>0;
}
async function readBody(request) {
 if (!request.body || Number(request.headers.get('content-length'))>32768) throw Error('Invalid');
 const reader=request.body.getReader();let bytes=0,chunks=[];
 try { for (;;) {const {done,value}=await reader.read();if(done) break;bytes+=value.byteLength;if(bytes>32768) throw Error('Invalid');chunks.push(value);} } finally {await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(bytes);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
export async function handleDesignReview(request,env,{operations=false,runtime}={}) {
 if (operations && !await authorizedOperations(request,env.OPERATIONS_TOKEN)) return json({error:'Unauthorized'},401);
 if(env.CHECKOUT_MODE!=='owner-pilot') return json({error:'Not found'},404);
 if(new URL(request.url).search) return json({error:'Not found'},404);
 if (!env.CHECKOUT_DB?.prepare) return json({error:'Review storage unavailable'},503);
 if (operations) {
  if(request.method!=='GET') return json({error:'Method not allowed'},405);
  try {
   const match=/^\/private\/operations\/design-reviews\/([0-9a-f-]{36})\/assets\/([a-f0-9]{32})$/.exec(new URL(request.url).pathname);
   if (match) {
    const row=await env.CHECKOUT_DB.prepare("SELECT s.object_key FROM design_review_sources s JOIN customer_art_objects o ON o.object_key=s.object_key WHERE s.review_id=? AND o.state='ready' AND substr(s.object_key,-32)=?").bind(match[1],match[2]).first();
    if(!row || !env.CUSTOMER_ART_BUCKET?.get) return json({error:'Not found'},404);
    const object=await env.CUSTOMER_ART_BUCKET.get(row.object_key),type=object?.customMetadata?.contentType;
    if(!object || !['image/png','image/jpeg'].includes(type) || (object.size!==undefined && object.size>20*1024*1024)) return json({error:'Not found'},404);
    const bytes=new Uint8Array(await object.arrayBuffer());
    if(!bytes.length || bytes.length>20*1024*1024) return json({error:'Not found'},404);
    return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment'}});
   }
   if(new URL(request.url).pathname!=='/private/operations/design-reviews') return json({error:'Not found'},404);
   const {results}=await env.CHECKOUT_DB.prepare('SELECT id,name,line_json,status,created_at FROM design_reviews ORDER BY created_at DESC,id DESC LIMIT 100').bind().all();return json({reviews:results.map(r=>({id:r.id,name:r.name,line:JSON.parse(r.line_json),status:r.status,createdAt:r.created_at}))});
  } catch {return json({error:'Review storage unavailable'},503);}
 }
 if(request.method!=='POST') return json({error:'Method not allowed'},405);
 if(request.headers.get('origin')!==env.CHECKOUT_ORIGIN) return json({error:'Invalid origin'},403);
 let body;try {body=await readBody(request);}catch{return json({error:'Invalid request'},400);}
 if (!valid(body)) return json({error:'Invalid design'},400);
 const id=body.id.toLowerCase(),name=body.name.trim(),line=JSON.stringify(body.line);
 const uploads=[...new Set(body.line.prints.flatMap(p=>[p.art,...(p.layers ?? []).flatMap(x=>
  [x.art,...(x.kind==='text' ? x.artRanges.map(range=>range.art) : [])])]).filter(a=>uploadId.test(a)))].sort();
 const owner=uploads.length ? customerArtOwner(request) : null;
 if(uploads.length && !owner) return json({error:'Upload session required'},401);
 const ownerHash=owner ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner))),x=>x.toString(16).padStart(2,'0')).join('') : null;
 try {
  let row=await env.CHECKOUT_DB.prepare('SELECT name,line_json,status,owner_hash FROM design_reviews WHERE id=?').bind(id).first();
  if(row) return row.name===name && row.line_json===line && row.owner_hash===ownerHash ? json({id,status:row.status}) : json({error:'Design ID already submitted with different content'},409);
  if(uploads.length && !runtime?.service?.read) return json({error:'Upload review unavailable'},503);
  for(const art of uploads) if(!await runtime.service.read({owner,id:art.slice(7)})) return json({error:'Uploaded artwork unavailable or expired'},400);
  const keys=await Promise.all(uploads.map(art=>keyFor(owner,art.slice(7))));
  const inserted=await env.CHECKOUT_DB.prepare('INSERT INTO design_reviews(id,name,line_json,owner_hash,source_keys_json,source_checked_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id').bind(id,name,line,ownerHash,JSON.stringify(keys),Date.now()).first();
  row=await env.CHECKOUT_DB.prepare('SELECT name,line_json,status,owner_hash FROM design_reviews WHERE id=?').bind(id).first();
  if (!row || row.name!==name || row.line_json!==line || row.owner_hash!==ownerHash) return json({error:'Design ID already submitted with different content'},409);
  return json({id,status:row.status},inserted?201:200);
 } catch {return json({error:'Review storage unavailable'},503);}
}
