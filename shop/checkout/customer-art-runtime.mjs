import {createCustomerArtService,createR2CustomerArtStorage,keyFor} from './customer-art.mjs';
import {readVerifiedRender} from './customer-print.mjs';

// One SQL statement atomically enforces both ceilings, including concurrent requests.
// Only hashed, random session capabilities are stored, never the capability itself.
export function createD1UploadLimiter(db,{now=Date.now,perSession=5,perDay=200}={}) {
  if (!db?.prepare || !Number.isSafeInteger(perSession) || perSession<1 || !Number.isSafeInteger(perDay) || perDay<1) throw Error('Invalid upload limiter');
  return async owner=>{
    if (typeof owner!=='string' || !/^[a-f0-9]{64}$/.test(owner)) return false;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner))),b=>b.toString(16).padStart(2,'0')).join('');
    const day=Math.floor(now()/86400000);
    const result=await db.prepare(`INSERT INTO customer_art_upload_rate (day,owner_hash,attempts)
      SELECT ?,?,1 WHERE (SELECT COALESCE(SUM(attempts),0) FROM customer_art_upload_rate WHERE day=?) < ?
      ON CONFLICT(day,owner_hash) DO UPDATE SET attempts=attempts+1
      WHERE attempts < ? AND (SELECT COALESCE(SUM(attempts),0) FROM customer_art_upload_rate WHERE day=?) < ?`)
      .bind(day,hash,day,perDay,perSession,day,perDay).run();
    return result.meta.changes===1;
  };
}

export function createConfiguredCustomerArtRuntime(env,{fetcher=globalThis.fetch}={}) {
  if (env?.CUSTOMER_ART_ENABLED!=='true' || !env.CHECKOUT_DB?.prepare || !env.CUSTOMER_ART_BUCKET?.get || !env.CUSTOMER_ART_BUCKET?.put || !env.CUSTOMER_ART_BUCKET?.delete || typeof env.CUSTOMER_ART_SERVICE_SECRET!=='string' || env.CUSTOMER_ART_SERVICE_SECRET.length<32) return null;
  let endpoint;
  try {endpoint=new URL(env.CUSTOMER_ART_INSPECT_URL);if(endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.hash || endpoint.search) return null;} catch {return null;}
  const retention=createD1ArtRetention(env.CHECKOUT_DB,env.CUSTOMER_ART_BUCKET);
  const bucketStorage=createR2CustomerArtStorage(env.CUSTOMER_ART_BUCKET);
  const privateStorage={
    async put(key,bytes,metadata) { await retention.register(key,metadata.expiresAt); await bucketStorage.put(key,bytes,metadata); await retention.ready(key); },
    async get(key) { if (!await retention.readable(key)) return null; return bucketStorage.get(key); }
  };
  const inspect=async bytes=>{
    const response=await fetcher(endpoint.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CUSTOMER_ART_SERVICE_SECRET,'Content-Type':'application/octet-stream'},body:bytes});
    if (!response.ok) throw Error('Image inspection unavailable');
    return response.json();
  };
  const renders={
    async put(digest,bytes) {
      if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid render');
      const object=await env.CUSTOMER_ART_BUCKET.put('private-renders/'+digest,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'image/png'}});
      if (!object) await readVerifiedRender(renders,digest);
    },
    async get(digest) {
      if (!/^[a-f0-9]{64}$/.test(digest)) return null;
      const object=await env.CUSTOMER_ART_BUCKET.get('private-renders/'+digest);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    }
  };
  const composite=async({template,layers})=>{
    if (layers.length<1 || layers.length>3 || !Number.isSafeInteger(template.widthPixels) || !Number.isSafeInteger(template.heightPixels)) throw Error('Verified render template required');
    const encoded=layers.map(layer=>{
      let image='';
      for (let offset=0;offset<layer.bytes.length;offset+=24576) image+=btoa(String.fromCharCode(...layer.bytes.subarray(offset,offset+24576)));
      return {image,geometry:layer.geometry};
    });
    const canvas={width:template.widthPixels,height:template.heightPixels};
    const body=encoded.length===1 ? {...encoded[0],canvas} : {layers:encoded,canvas};
    const response=await fetcher(endpoint.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+env.CUSTOMER_ART_SERVICE_SECRET,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if (!response.ok || response.headers.get('content-type')?.split(';')[0]!=='image/png') throw Error('Image rendering unavailable');
    const result=new Uint8Array(await response.arrayBuffer());
    if (!result.length || result.length>40*1024*1024) throw Error('Invalid render');
    return result;
  };
  return {service:createCustomerArtService({storage:privateStorage,inspect}),consume:createD1UploadLimiter(env.CHECKOUT_DB),composite,renders,retention,async reserveUpload(owner,id,orderRef) { if (!/^[a-f0-9]{64}$/.test(owner||'') || !/^[a-f0-9]{32}$/.test(id||'')) return false; return retention.reserve(await keyFor(owner,id),orderRef); }};
}

// A reservation and deletion claim are serialized by D1. Keep reservations
// until an order is reconciled; expiration alone must not delete paid files.
export function createD1ArtRetention(db,bucket,{now=Date.now}={}) {
  if (!db?.prepare || typeof bucket?.delete!=='function') throw Error('Retention storage required');
  const valid=key=>typeof key==='string' && /^private-uploads\/[a-f0-9]{64}\/[a-f0-9]{32}$/.test(key);
  return {
    async register(key,expiresAt) {
      if (!valid(key) || !Number.isSafeInteger(expiresAt)) throw Error('Invalid object');
      await db.prepare("INSERT INTO customer_art_objects(object_key,expires_at,state) VALUES (?,?,'pending')").bind(key,expiresAt).run();
    },
    async ready(key) {
      const result=await db.prepare("UPDATE customer_art_objects SET state='ready' WHERE object_key=? AND state='pending'").bind(key).run();
      if(result.meta.changes!==1) throw Error('Object unavailable');
    },
    async readable(key) {
      if (!valid(key)) return false;
      return Boolean(await db.prepare("SELECT 1 FROM customer_art_objects WHERE object_key=? AND state='ready' AND expires_at>?").bind(key,now()).first());
    },
    async reserve(key,orderRef) {
      if (!valid(key) || typeof orderRef!=='string' || !/^[a-z0-9_-]{1,64}$/i.test(orderRef)) return false;
      const result=await db.prepare("INSERT OR IGNORE INTO customer_art_order_sources(order_ref,object_key) SELECT ?,object_key FROM customer_art_objects WHERE object_key=? AND state='ready' AND expires_at>?").bind(orderRef,key,now()).run();
      if(result.meta.changes===1) return true;
      return Boolean(await db.prepare('SELECT 1 FROM customer_art_order_sources WHERE order_ref=? AND object_key=?').bind(orderRef,key).first());
    },
    async cleanup() {
      const {results}=await db.prepare("SELECT object_key FROM customer_art_objects WHERE expires_at<=? AND state IN ('pending','ready','deleting') AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=customer_art_objects.object_key) LIMIT 100").bind(now()).all();
      for (const {object_key:key} of results) {
        const result=await db.prepare("UPDATE customer_art_objects SET state='deleting' WHERE object_key=? AND expires_at<=? AND state IN ('pending','ready','deleting') AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=?)").bind(key,now(),key).run();
        if(result.meta.changes!==1) continue;
        await bucket.delete(key);
        await db.prepare("DELETE FROM customer_art_objects WHERE object_key=? AND state='deleting' AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=?)").bind(key,key).run();
      }
      await db.prepare('DELETE FROM customer_art_upload_rate WHERE day < ?').bind(Math.floor(now()/86400000)-1).run();
    }
  };
}
