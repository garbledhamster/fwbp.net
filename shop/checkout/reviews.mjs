// Review endpoints remain independently disabled until their operational and privacy gates are met.
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status)=>json({error:message},status);
const now=()=>Math.floor(Date.now()/1000);
const id=()=>crypto.randomUUID();
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const text=(v,max)=>typeof v==='string' && v.trim().length>0 && v.trim().length<=max ? v.trim() : null;
const bearer=req=>/^Bearer ([\x21-\x7e]{1,512})$/.exec(req.headers.get('authorization')||'')?.[1];
async function staff(req,env){const v=bearer(req);if(!v || typeof env.OPERATIONS_TOKEN!=='string' || env.OPERATIONS_TOKEN.length<32)return false; const a=await digest(v),b=await digest(env.OPERATIONS_TOKEN);let n=0;for(let i=0;i<a.length;i++) n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function buyer(req,db){
 const value=req.headers.get('x-review-capability')||bearer(req);
 if(!value||!/^[a-f0-9]{64}$/.test(value)) return null;
 return db.prepare(`
  SELECT cap.* FROM review_capabilities cap
  JOIN review_recipients recipient ON recipient.order_ref=cap.order_ref
   AND recipient.line_key=cap.line_key AND recipient.email=cap.email
  WHERE cap.token_hash=? AND cap.expires_at>?
 `).bind(await digest(value),now()).first();
}
async function delivered(db,order){const d=await db.prepare('SELECT state FROM review_delivery WHERE order_ref = ?').bind(order).first();return d?.state==='delivered';}
const audit=(db,review,target,action,reason)=>db.prepare('INSERT INTO review_audit VALUES (?, ?, ?, ?, ?, ?)').bind(id(),review,target,action,reason,now());
const all=async stmt=>(await stmt.all()).results;
async function payload(req){try{if(Number(req.headers.get('content-length')||0)>12000)return null;if(!req.body)return {};const reader=req.body.getReader(),parts=[];let size=0;while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>12000){await reader.cancel();return null;}parts.push(chunk.value);}const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}const value=JSON.parse(new TextDecoder().decode(bytes));return value && typeof value==='object' && !Array.isArray(value)?value:{};}catch{return {};}}
async function limited(db,key,limit,period){const start=Math.floor(now()/period)*period;const bucket=await digest(key+':'+start);await db.prepare('DELETE FROM review_rate_limits WHERE window_start < ?').bind(now()-1200).run();await db.prepare('INSERT INTO review_rate_limits VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET count=count+1').bind(bucket,start).run();const row=await db.prepare('SELECT count FROM review_rate_limits WHERE bucket=?').bind(bucket).first();return row.count>limit;}
async function messageToken(secret,notificationId,recipient){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('review-notice-v1:'+notificationId+':'+recipient))),x=>x.toString(16).padStart(2,'0')).join('');}
async function reviewFor(db,cap,reviewId){return db.prepare('SELECT * FROM reviews WHERE id = ? AND order_ref = ? AND line_key = ?').bind(reviewId,cap.order_ref,cap.line_key).first();}
function reviewMailEnabled(env,sendMail){
 return env.REVIEWS_ENABLED==='true' && env.REVIEW_MAIL_ENABLED==='true' && typeof sendMail==='function'
  && typeof env.REVIEW_LINK_SECRET==='string' && new TextEncoder().encode(env.REVIEW_LINK_SECRET).length>=32;
}

const eligibleReviewNotice=`
 FROM review_notifications n
 JOIN reviews r ON r.id=n.review_id
 JOIN review_delivery d ON d.order_ref=r.order_ref AND d.state='delivered'
 JOIN review_preferences p ON p.order_ref=r.order_ref AND p.line_key=r.line_key AND p.email_enabled=1
 JOIN review_recipients c ON c.order_ref=r.order_ref AND c.line_key=r.line_key AND c.email=n.recipient
 LEFT JOIN review_replies reply ON reply.id=n.reply_id
 LEFT JOIN review_audit event ON event.id=n.id AND n.kind='moderation'
 LEFT JOIN review_replies moderated_reply ON moderated_reply.id=event.target_id
 WHERE (
  (n.kind='reply' AND r.state='approved' AND reply.state='approved') OR
  (n.kind='moderation' AND n.outcome=CASE WHEN event.target_id=r.id THEN r.state ELSE moderated_reply.state END
   AND NOT EXISTS (
    SELECT 1 FROM review_audit newer
    WHERE newer.review_id=r.id AND newer.target_id=event.target_id AND newer.rowid>event.rowid
     AND newer.action IN ('approved','held','hidden','edited')
   )
  )
 )
`;

async function sendReviewNotice(env,nid,sendMail){
 if(!reviewMailEnabled(env,sendMail)) return error('Mail unavailable',503);
 try{
  const origin=new URL(env.REVIEW_PUBLIC_ORIGIN);
  if(origin.protocol!=='https:' || origin.origin!==env.REVIEW_PUBLIC_ORIGIN) throw Error();
 }catch{return error('Mail link unavailable',503);}
 const db=env.CHECKOUT_DB;
 const claim=id();
 const claimed=await db.prepare(`
  UPDATE review_notifications SET state='sending',attempts=attempts+1,claim_until=?,claim_token=?
  WHERE id=? AND (state IN ('pending','failed') OR (state='sending' AND COALESCE(claim_until,0)<?))
   AND (mail_started_at IS NULL OR mail_started_at>?)
   AND EXISTS(SELECT 1 ${eligibleReviewNotice} AND n.id=?)
 `).bind(now()+300,claim,nid,now(),now()-23*60*60,nid).run();
 if(!claimed.meta.changes) return error('Notification is no longer eligible or is already claimed',409);
 const finish=(state,reason)=>db.prepare(`
  UPDATE review_notifications SET state=?,last_error=?,claim_until=NULL,claim_token=NULL
   WHERE id=? AND state='sending' AND claim_token=?
 `).bind(state,reason,nid,claim).run();
 try{
  const notice=await db.prepare(
   'SELECT recipient FROM review_notifications WHERE id=? AND claim_token=?'
  ).bind(nid,claim).first();
  if(!notice) return error('Notification no longer claimed',409);
  const secret=await messageToken(env.REVIEW_LINK_SECRET,nid,notice.recipient);
  const hash=await digest(secret);
  await db.prepare(`
   INSERT OR IGNORE INTO review_capabilities
   SELECT ?,r.order_ref,r.line_key,r.product,n.recipient,?,1
   ${eligibleReviewNotice} AND n.id=? AND n.claim_token=?
  `).bind(hash,now()+604800,nid,claim).run();
  const current=await db.prepare(`
   SELECT n.*,r.product,(SELECT expires_at FROM review_capabilities WHERE token_hash=?) AS expires_at
   ${eligibleReviewNotice}
   AND n.id=? AND n.claim_token=? AND EXISTS(
    SELECT 1 FROM review_capabilities cap
    WHERE cap.token_hash=? AND cap.order_ref=r.order_ref AND cap.line_key=r.line_key
   )
  `)
   .bind(hash,nid,claim,hash).first();
  if(!current){
   await finish('failed','Recipient, delivery or moderation changed');
   return error('Notification no longer eligible',409);
  }
  if(current.expires_at<=now()) throw Error('Link expired');
  const threadUrl=`${env.REVIEW_PUBLIC_ORIGIN}/reviews.html?product=${encodeURIComponent(current.product)}#token=${secret}&review=${current.review_id}`;
  const message={
   to:current.recipient,reviewId:current.review_id,replyId:current.reply_id,
   kind:current.kind,outcome:current.outcome,idempotencyKey:nid,product:current.product,threadUrl
  };
  if(sendMail.prepare){
   const prepared=sendMail.prepare(message),hash=await digest(prepared),started=now();
   const locked=await db.prepare(`UPDATE review_notifications SET mail_started_at=COALESCE(mail_started_at,?),mail_payload_hash=COALESCE(mail_payload_hash,?)
    WHERE id=? AND claim_token=? AND (mail_payload_hash IS NULL OR mail_payload_hash=?)
     AND (mail_started_at IS NULL OR mail_started_at>?)
     AND EXISTS(SELECT 1 ${eligibleReviewNotice} AND n.id=? AND n.claim_token=?)`).bind(started,hash,nid,claim,hash,started-23*60*60,nid,claim).run();
   if(!locked.meta.changes) throw Error('Mail payload changed or retry window expired');
   const saved=await db.prepare('SELECT mail_started_at FROM review_notifications WHERE id=? AND claim_token=?').bind(nid,claim).first();
   if(!saved) throw Error('Notification no longer claimed');
   await sendMail(message,prepared,saved.mail_started_at);
  }else{
   if(current.mail_started_at!==null) throw Error('Configured provider required for retry');
   await sendMail(message);
  }
  await finish('sent',null);
  return json({ok:true});
 }catch{
  await finish('failed','Delivery failed');
  return error('Delivery failed',502);
 }
}

export async function deliverPendingReviewNotices(env,sendMail){
 if(!env.CHECKOUT_DB || !reviewMailEnabled(env,sendMail)) return;
 const queue=await all(env.CHECKOUT_DB.prepare(`
  SELECT n.id ${eligibleReviewNotice}
   AND (n.state='pending' OR (n.state='sending' AND COALESCE(n.claim_until,0)<?))
   AND (n.mail_started_at IS NULL OR n.mail_started_at>?)
  ORDER BY n.rowid LIMIT 5
 `).bind(now(),now()-23*60*60));
 await Promise.all(queue.map(({id})=>sendReviewNotice(env,id,sendMail)));
}

export async function handleReviews(request,env,{sendMail}={}){
 const u=new URL(request.url),p=u.pathname,db=env.CHECKOUT_DB;
 if(!p.startsWith('/api/reviews')&&!p.startsWith('/private/reviews')) return undefined;
 if(env.REVIEWS_ENABLED!=='true'||!db)return error('Reviews unavailable',503);
 const privateRoute=p.startsWith('/private/');
 if(privateRoute&&!await staff(request,env))return error('Unauthorized',401);
 if(!privateRoute && await limited(db,'ip:'+(request.headers.get('cf-connecting-ip')||'unidentified'),120,60))return error('Too many requests',429);
 const b=request.method==='GET'?{}:await payload(request);if(b===null)return error('Request too large',413);
 if(p==='/private/reviews/delivery'&&request.method==='POST'){
  const reason=text(b.reason,500);if(!reason||!['delivered','corrected'].includes(b.state)||!text(b.orderRef,128))return error('Invalid delivery confirmation',400);
  const order=await db.prepare('SELECT status FROM checkout_orders WHERE ref = ?').bind(b.orderRef).first();if(!order || !['paid_pending_draft','draft'].includes(order.status))return error('Eligible paid order required',409);
  await db.batch([db.prepare('INSERT INTO review_delivery VALUES (?, ?, ?, ?) ON CONFLICT(order_ref) DO UPDATE SET state=excluded.state,reason=excluded.reason,updated_at=excluded.updated_at').bind(b.orderRef,b.state,reason,now()),audit(db,null,b.orderRef,'delivery_'+b.state,reason)]);return json({ok:true});
 }
 if(p==='/private/reviews/capabilities'&&request.method==='POST'){
  if(!await delivered(db,b.orderRef))return error('Delivery not confirmed',409);
  const line=text(b.lineKey,80),product=text(b.product,100),email=text(b.email,254);let ttl=b.expiresInSeconds??604800;
  if(!line||!product||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!Number.isInteger(ttl)||ttl<1||ttl>2592000)return error('Invalid capability',400);
  // This stage currently has a single order line. Never let staff invent eligible line keys.
  const order=await db.prepare('SELECT cart_json FROM checkout_orders WHERE ref = ?').bind(b.orderRef).first();let cart;try{cart=JSON.parse(order.cart_json);}catch{return error('Invalid order',409);}
  if(line!=='0' || !Array.isArray(cart) || !cart[0] || cart[0].product!==product)return error('Order line mismatch',409);
  const secret=token(),expiresAt=now()+ttl;await db.batch([db.prepare('INSERT OR IGNORE INTO review_preferences(order_ref,line_key) VALUES (?, ?)').bind(b.orderRef,line),db.prepare('DELETE FROM review_capabilities WHERE order_ref=? AND line_key=?').bind(b.orderRef,line),db.prepare('INSERT INTO review_capabilities VALUES (?, ?, ?, ?, ?, ?, 1)').bind(await digest(secret),b.orderRef,line,product,email,expiresAt),db.prepare('INSERT INTO review_recipients VALUES (?, ?, ?) ON CONFLICT(order_ref,line_key) DO UPDATE SET email=excluded.email').bind(b.orderRef,line,email)]);return json({token:secret,expiresAt},201);
 }
 if(p.match(/^\/private\/reviews\/notifications\/[0-9a-f-]+\/retry$/)&&request.method==='POST'){
  return sendReviewNotice(env,p.split('/')[4],sendMail);
 }
 if(p==='/private/reviews/audit'&&request.method==='GET'){const reviewId=text(u.searchParams.get('review'),100);if(!reviewId)return error('Review required',400);return json({audit:await all(db.prepare('SELECT target_id AS targetId,action,reason,at FROM review_audit WHERE review_id=? ORDER BY at DESC').bind(reviewId))});}
 if(p==='/private/reviews/queue'&&request.method==='GET'){
  const reviews=await all(db.prepare("SELECT id,product,rating,body,display_name,state,created_at,updated_at FROM reviews ORDER BY updated_at DESC LIMIT 200").bind());
  const replies=await all(db.prepare("SELECT id,review_id,author,body,state,created_at FROM review_replies ORDER BY created_at DESC LIMIT 500").bind());
  const notifications=await all(db.prepare("SELECT id,review_id,reply_id,state,attempts,last_error FROM review_notifications WHERE state != 'sent'").bind());return json({reviews,replies,notifications});
 }
 if(p==='/api/reviews'&&request.method==='GET'){
  if(env.REVIEWS_PUBLIC_ENABLED!=='true')return error('Reviews unavailable',503);
  const product=text(u.searchParams.get('product'),100);if(!product)return error('Product required',400);
  const reviews=await all(db.prepare("SELECT r.id,r.rating,r.body,r.display_name AS displayName,r.created_at AS createdAt FROM reviews r JOIN review_delivery d ON d.order_ref=r.order_ref WHERE r.product = ? AND r.state = 'approved' AND d.state = 'delivered' ORDER BY r.created_at DESC LIMIT 50").bind(product));
  for(const r of reviews){r.verified=true;r.replies=await all(db.prepare("SELECT id,author,body,created_at AS createdAt FROM review_replies WHERE review_id = ? AND state = 'approved' ORDER BY created_at LIMIT 100").bind(r.id));}return json({reviews});
 }
 const cap=!privateRoute?await buyer(request,db):null;
 if(!privateRoute&&!cap)return error('Unauthorized',401);
 if(!privateRoute && request.method!=='GET' && await limited(db,'buyer:'+cap.order_ref+':'+cap.line_key,20,600))return error('Too many requests',429);
 if(p==='/api/reviews/mine'&&request.method==='GET'){
  const r=await db.prepare('SELECT id,product,rating,body,display_name AS displayName,state FROM reviews WHERE order_ref=? AND line_key=?').bind(cap.order_ref,cap.line_key).first();
  if(r)r.replies=await all(db.prepare("SELECT id,author,body,state,created_at AS createdAt FROM review_replies WHERE review_id=? AND (state='approved' OR author='buyer') ORDER BY created_at LIMIT 100").bind(r.id));
  const preference=await db.prepare('SELECT email_enabled FROM review_preferences WHERE order_ref=? AND line_key=?').bind(cap.order_ref,cap.line_key).first();return json({review:r||null,emailEnabled:!!preference?.email_enabled,deliveryConfirmed:await delivered(db,cap.order_ref)});
 }
 if(p==='/api/reviews/preferences'&&request.method==='POST'){
  if(typeof b.emailEnabled!=='boolean')return error('Invalid preference',400);
  await db.prepare('UPDATE review_preferences SET email_enabled = ? WHERE order_ref = ? AND line_key = ?').bind(b.emailEnabled?1:0,cap.order_ref,cap.line_key).run();return json({ok:true});
 }
 if(p==='/api/reviews'&&request.method==='POST'){
  if(!await delivered(db,cap.order_ref))return error('Delivery requires review',409);
  const body=text(b.body,5000),name=text(b.displayName,80);if(!body||!name||!Number.isInteger(b.rating)||b.rating<1||b.rating>5)return error('Rating, name and review required',400);
  const rid=id();try{await db.batch([db.prepare("INSERT INTO reviews VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)").bind(rid,cap.order_ref,cap.line_key,cap.product,b.rating,body,name,now(),now()),audit(db,rid,rid,'submitted','Buyer submission')]);}catch{return error('Review already exists',409);}return json({id:rid},201);
 }
 let m=p.match(/^\/api\/reviews\/([0-9a-f-]+)(?:\/(reply))?$/);
 if(m&&request.method==='PATCH'&&!m[2]){
  const r=await reviewFor(db,cap,m[1]);if(!r)return error('Not found',404);if(!await delivered(db,cap.order_ref))return error('Delivery requires review',409);
  const body=text(b.body,5000),name=text(b.displayName,80);if(!body||!name||!Number.isInteger(b.rating)||b.rating<1||b.rating>5)return error('Invalid review',400);
  await db.batch([db.prepare("UPDATE reviews SET body=?,display_name=?,rating=?,state='pending',updated_at=? WHERE id=?").bind(body,name,b.rating,now(),r.id),audit(db,r.id,r.id,'edited',JSON.stringify({previousRating:r.rating,previousBody:r.body,previousDisplayName:r.display_name,previousState:r.state}))]);return json({ok:true});
 }
 if(m&&m[2]&&request.method==='POST'){
  const r=await reviewFor(db,cap,m[1]);const body=text(b.body,5000);if(!r)return error('Not found',404);if(!await delivered(db,cap.order_ref))return error('Delivery requires review',409);if(!body)return error('Reply required',400);
  const rid=id();await db.batch([db.prepare("INSERT INTO review_replies VALUES (?, ?, 'buyer', ?, 'pending', ?)").bind(rid,r.id,body,now()),audit(db,r.id,rid,'submitted','Buyer reply')]);return json({id:rid},201);
 }
 m=p.match(/^\/private\/reviews\/([0-9a-f-]+)\/(reply|moderate)$/);
 if(m&&request.method==='POST'){
  const r=await db.prepare('SELECT * FROM reviews WHERE id = ?').bind(m[1]).first();if(!r)return error('Not found',404);
  if(m[2]==='reply'){
   const body=text(b.body,5000);if(!body)return error('Reply required',400);if(r.state!=='approved')return error('Review must be visible',409);
   const rid=id();const caps=await all(db.prepare('SELECT c.email FROM review_recipients c JOIN review_preferences p ON p.order_ref=c.order_ref AND p.line_key=c.line_key WHERE c.order_ref = ? AND c.line_key = ? AND p.email_enabled = 1 LIMIT 1').bind(r.order_ref,r.line_key));
   const statements=[db.prepare("INSERT INTO review_replies VALUES (?, ?, 'staff', ?, 'approved', ?)").bind(rid,r.id,body,now()),audit(db,r.id,rid,'staff_reply','Staff reply')];
   for(const c of caps)statements.push(db.prepare("INSERT OR IGNORE INTO review_notifications (id,review_id,reply_id,recipient,state,kind) VALUES (?, ?, ?, ?, 'pending', 'reply')").bind(id(),r.id,rid,c.email));
   await db.batch(statements);return json({id:rid},201);
  }
  const reason=text(b.reason,500),target=b.replyId||r.id;if(!reason||!['approved','held','hidden'].includes(b.state))return error('State and reason required',400);
  const reply=b.replyId?await db.prepare('SELECT id,author,state FROM review_replies WHERE id = ? AND review_id = ?').bind(target,r.id).first():null;if(b.replyId&&!reply)return error('Not found',404);
  const stmt=b.replyId?db.prepare('UPDATE review_replies SET state = ? WHERE id = ?').bind(b.state,target):db.prepare('UPDATE reviews SET state = ?, updated_at = ? WHERE id = ?').bind(b.state,now(),target);
  const previous=reply?.state||r.state;if(previous===b.state)return json({ok:true});
  const eventId=id();const source=b.replyId?'review_replies':'reviews';const statements=[db.prepare(`INSERT INTO review_audit SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ${source} WHERE id=? AND state<>?)`).bind(eventId,r.id,target,b.state,reason,now(),target,b.state),stmt];
  if(!reply || reply.author==='buyer'){const recipients=await all(db.prepare('SELECT c.email FROM review_recipients c JOIN review_preferences p ON p.order_ref=c.order_ref AND p.line_key=c.line_key WHERE c.order_ref=? AND c.line_key=? AND p.email_enabled=1 LIMIT 1').bind(r.order_ref,r.line_key));for(const c of recipients)statements.push(db.prepare("INSERT INTO review_notifications (id,review_id,reply_id,recipient,state,kind,outcome) SELECT ?, ?, ?, ?, 'pending', 'moderation', ? WHERE EXISTS (SELECT 1 FROM review_audit WHERE id=?)").bind(eventId,r.id,null,c.email,b.state,eventId));}
  await db.batch(statements);return json({ok:true});
 }
 return error('Not found',404);
}
