import {createCustomerArtService,createR2CustomerArtStorage,keyFor} from './customer-art.mjs';
import {readVerifiedRender} from './customer-print.mjs';

// One SQL statement atomically enforces both ceilings, including concurrent requests.
// Only hashed, random session capabilities are stored, never the capability itself.
export function createD1UploadLimiter(db,{now=Date.now,perSession=5,perDay=200,table='customer_art_upload_rate'}={}) {
  if (!['customer_art_upload_rate','customer_art_render_rate'].includes(table) || !db?.prepare || !Number.isSafeInteger(perSession) || perSession<1 || !Number.isSafeInteger(perDay) || perDay<1) throw Error('Invalid upload limiter');
  return async owner=>{
    if (typeof owner!=='string' || !/^[a-f0-9]{64}$/.test(owner)) return false;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner))),b=>b.toString(16).padStart(2,'0')).join('');
    const day=Math.floor(now()/86400000);
    const result=await db.prepare(`INSERT INTO ${table} (day,owner_hash,attempts)
      SELECT ?,?,1 WHERE (SELECT COALESCE(SUM(attempts),0) FROM ${table} WHERE day=?) < ?
      ON CONFLICT(day,owner_hash) DO UPDATE SET attempts=attempts+1
      WHERE attempts < ? AND (SELECT COALESCE(SUM(attempts),0) FROM ${table} WHERE day=?) < ?`)
      .bind(day,hash,day,perDay,perSession,day,perDay).run();
    return result.meta.changes===1;
  };
}

export function createConfiguredCustomerArtRuntime(env,{fetcher=globalThis.fetch}={}) {
  if (env?.CUSTOMER_ART_ENABLED!=='true' || !env.CHECKOUT_DB?.prepare || !env.CUSTOMER_ART_BUCKET?.get || !env.CUSTOMER_ART_BUCKET?.put || !env.CUSTOMER_ART_BUCKET?.delete || typeof env.CUSTOMER_ART_SERVICE_SECRET!=='string' || env.CUSTOMER_ART_SERVICE_SECRET.length<32) return null;
  let endpoint, imageFetch;
  if (env.CUSTOMER_ART_IMAGE !== undefined) {
    if (typeof env.CUSTOMER_ART_IMAGE?.fetch !== 'function') return null;
    endpoint=new URL('http://customer-art.internal/');
    imageFetch=(...args)=>env.CUSTOMER_ART_IMAGE.fetch(...args);
  } else {
    try {endpoint=new URL(env.CUSTOMER_ART_INSPECT_URL);if(endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.hash || endpoint.search) return null;} catch {return null;}
    imageFetch=fetcher;
  }
  const retention=createD1ArtRetention(env.CHECKOUT_DB,env.CUSTOMER_ART_BUCKET);
  const bucketStorage=createR2CustomerArtStorage(env.CUSTOMER_ART_BUCKET);
  const privateStorage={
    async put(key,bytes,metadata) { await retention.register(key,metadata.expiresAt); await bucketStorage.put(key,bytes,metadata); await retention.ready(key); },
    async get(key) { if (!await retention.readable(key)) return null; return bucketStorage.get(key); }
  };
  const inspect=async bytes=>{
    const response=await imageFetch(endpoint.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CUSTOMER_ART_SERVICE_SECRET,'Content-Type':'application/octet-stream'},body:bytes});
    if (!response.ok) throw Error('Image inspection unavailable');
    return response.json();
  };
  const renders={
    async put(digest,bytes) {
      if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid render');
      const key='private-renders/'+digest;
      const existing=await retention.existing(key);
      if (existing) { await readVerifiedRender(renders,digest); return; }
      await retention.register(key,Date.now()+30*86400000);
      const object=await env.CUSTOMER_ART_BUCKET.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'image/png'}});
      if (!object) await readVerifiedRender(renders,digest);
      await retention.ready(key);
    },
    async get(digest) {
      if (!/^[a-f0-9]{64}$/.test(digest)) return null;
      const object=await env.CUSTOMER_ART_BUCKET.get('private-renders/'+digest);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    }
  };
  const composite=async({template,layers})=>{
    if (layers.length<1 || layers.length>3 || !Number.isSafeInteger(template.widthPixels) || !Number.isSafeInteger(template.heightPixels)) throw Error('Verified render template required');
    const density=Math.round(Math.min(template.widthPixels/template.widthInches,template.heightPixels/template.heightInches));
    if (!Number.isSafeInteger(density) || !(density>=template.minDpi)) throw Error('Verified print density required');
    const encoded=layers.map(layer=>{
      let image='';
      for (let offset=0;offset<layer.bytes.length;offset+=24576) image+=btoa(String.fromCharCode(...layer.bytes.subarray(offset,offset+24576)));
      return {image,geometry:layer.geometry};
    });
    const canvas={width:template.widthPixels,height:template.heightPixels,density};
    const body=encoded.length===1 ? {...encoded[0],canvas} : {layers:encoded,canvas};
    const response=await imageFetch(endpoint.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+env.CUSTOMER_ART_SERVICE_SECRET,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if (!response.ok || response.headers.get('content-type')?.split(';')[0]!=='image/png') throw Error('Image rendering unavailable');
    const result=new Uint8Array(await response.arrayBuffer());
    if (!result.length || result.length>40*1024*1024) throw Error('Invalid render');
    return result;
  };
  const readPaidSource=async orderRef=>{
    if (!/^[a-f0-9]{32}$/.test(orderRef||'')) return null;
    const order=await env.CHECKOUT_DB.prepare('SELECT payment_intent,cart_json FROM checkout_orders WHERE ref = ?').bind(orderRef).first();
    if (!order?.payment_intent) return null;
    let layer;try {const layers=JSON.parse(order.cart_json)?.[0]?.customPrint?.snapshot?.layers;const uploads=Array.isArray(layers)?layers.filter(item=>/^upload:[a-f0-9]{32}$/.test(item?.art||'')):[];if(uploads.length!==1) return null;layer=uploads[0];} catch {return null;}
    if (!/^upload:[a-f0-9]{32}$/.test(layer?.art||'') || !/^[a-f0-9]{64}$/.test(layer?.sourceDigest||'')) return null;
    const {results}=await env.CHECKOUT_DB.prepare("SELECT object_key FROM customer_art_order_sources WHERE order_ref=? AND object_key LIKE 'private-uploads/%'").bind(orderRef).all();
    if (results.length!==1 || !results[0].object_key.endsWith('/'+layer.art.slice(7))) return null;
    const object=await bucketStorage.get(results[0].object_key);if (!object) return null;
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',object.value)),b=>b.toString(16).padStart(2,'0')).join('');
    if (actual!==layer.sourceDigest || !['image/png','image/jpeg'].includes(object.metadata.contentType)) return null;
    return {bytes:object.value,contentType:object.metadata.contentType};
  };
  return {service:createCustomerArtService({storage:privateStorage,inspect}),readPaidSource,consume:createD1UploadLimiter(env.CHECKOUT_DB),consumeRender:createD1UploadLimiter(env.CHECKOUT_DB,{perSession:20,perDay:200,table:'customer_art_render_rate'}),composite,renders,retention,async reserveRender(digest,orderRef) { if (!/^[a-f0-9]{64}$/.test(digest||'')) return false; return retention.reserve('private-renders/'+digest,orderRef); },async reserveUpload(owner,id,orderRef) { if (!/^[a-f0-9]{64}$/.test(owner||'') || !/^[a-f0-9]{32}$/.test(id||'')) return false; return retention.reserve(await keyFor(owner,id),orderRef); }};
}

// A reservation and deletion claim are serialized by D1. Keep reservations
// until an order is reconciled; expiration alone must not delete paid files.
export function createD1ArtRetention(db,bucket,{now=Date.now}={}) {
  if (!db?.prepare || typeof bucket?.delete!=='function') throw Error('Retention storage required');
  const valid=key=>typeof key==='string' && /^(?:private-uploads\/[a-f0-9]{64}\/[a-f0-9]{32}|private-renders\/[a-f0-9]{64})$/.test(key);
  return {
    async register(key,expiresAt) {
      if (!valid(key) || !Number.isSafeInteger(expiresAt)) throw Error('Invalid object');
      await db.prepare("INSERT INTO customer_art_objects(object_key,expires_at,state) VALUES (?,?,'pending')").bind(key,expiresAt).run();
    },
    async ready(key) {
      const result=await db.prepare("UPDATE customer_art_objects SET state='ready' WHERE object_key=? AND state='pending'").bind(key).run();
      if(result.meta.changes!==1) throw Error('Object unavailable');
    },
    async existing(key) {
      if (!valid(key)) return false;
      return Boolean(await db.prepare("SELECT 1 FROM customer_art_objects WHERE object_key=? AND state='ready' AND expires_at>?").bind(key,now()).first());
    },
    async readable(key) {
      if (!valid(key)) return false;
      return Boolean(await db.prepare("SELECT 1 FROM customer_art_objects WHERE object_key=? AND state='ready' AND expires_at>?").bind(key,now()).first());
    },
    async reserve(key,orderRef) {
      if (!valid(key) || typeof orderRef!=='string' || !/^[a-z0-9_-]{1,64}$/i.test(orderRef)) return false;
      const result=await db.prepare("INSERT OR IGNORE INTO customer_art_order_sources(order_ref,object_key,reserved_at) SELECT ?,object_key,? FROM customer_art_objects WHERE object_key=? AND state='ready' AND expires_at>?").bind(orderRef,now(),key,now()).run();
      if(result.meta.changes===1) return true;
      return Boolean(await db.prepare('SELECT 1 FROM customer_art_order_sources WHERE order_ref=? AND object_key=?').bind(orderRef,key).first());
    },
    async cleanup() {
      // Older databases have no review table. Once migrated, every cleanup
      // claim checks review holds in the same atomic D1 update.
      const reviewHolds=Boolean(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='design_review_sources'").bind().first());
      const held=reviewHolds ? ' AND NOT EXISTS (SELECT 1 FROM design_review_sources WHERE object_key=customer_art_objects.object_key)' : '';
      const {results}=await db.prepare("SELECT object_key FROM customer_art_objects WHERE expires_at<=? AND state IN ('pending','ready','deleting') AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=customer_art_objects.object_key)"+held+" LIMIT 100").bind(now()).all();
      for (const {object_key:key} of results) {
        const result=await db.prepare("UPDATE customer_art_objects SET state='deleting' WHERE object_key=? AND expires_at<=? AND state IN ('pending','ready','deleting') AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=?)"+held).bind(key,now(),key).run();
        if(result.meta.changes!==1) continue;
        await bucket.delete(key);
        await db.prepare("DELETE FROM customer_art_objects WHERE object_key=? AND state='deleting' AND NOT EXISTS (SELECT 1 FROM customer_art_order_sources WHERE object_key=?)"+held).bind(key,key).run();
      }
      await db.prepare('DELETE FROM customer_art_upload_rate WHERE day < ?').bind(Math.floor(now()/86400000)-1).run();
      await db.prepare('DELETE FROM customer_art_render_rate WHERE day < ?').bind(Math.floor(now()/86400000)-1).run();
    }
  };
}
