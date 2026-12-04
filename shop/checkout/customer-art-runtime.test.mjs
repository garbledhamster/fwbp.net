import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createD1UploadLimiter,createConfiguredCustomerArtRuntime} from './customer-art-runtime.mjs';

function database(t){
 const sql=new DatabaseSync(':memory:'); sql.exec(readFileSync(new URL('./003-customer-art.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('./007-customer-render-rate.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('./008-customer-orphan-retention.sql',import.meta.url),'utf8'));t.after(()=>sql.close());
 return {sql,db:{prepare(query){return {bind(...args){return {run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}}),first:async()=>sql.prepare(query).get(...args),all:async()=>({results:sql.prepare(query).all(...args)})}}}}}};
}
test('atomic session and total limits reject concurrent overuse and reset next day',async t=>{
 const {db}=database(t);let now=0; const limiter=createD1UploadLimiter(db,{now:()=>now,perSession:3,perDay:4});
 const a='a'.repeat(64),b='b'.repeat(64);
 assert.equal((await Promise.all(Array.from({length:8},()=>limiter(a)))).filter(Boolean).length,3);
 assert.equal(await limiter(b),true); assert.equal(await limiter(b),false);
 now=86400000; assert.equal(await limiter(a),true);
});
test('configured runtime fails closed unless private bucket, D1 and protected decoder are all configured',async t=>{
 const {db}=database(t);const bucket={put:async()=>({}),get:async()=>null,delete:async()=>{}};
 assert.equal(createConfiguredCustomerArtRuntime({}),null);
 assert.equal(createConfiguredCustomerArtRuntime({CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket}),null);
 const env={CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_INSPECT_URL:'https://inspect.fixture/',CUSTOMER_ART_SERVICE_SECRET:'a'.repeat(32)};
 const runtime=createConfiguredCustomerArtRuntime(env,{fetcher:async(_url,options)=>{assert.equal(options.headers.Authorization,'Bearer '+env.CUSTOMER_ART_SERVICE_SECRET);return Response.json({format:'png',width:3000,height:3600})}});
 assert.ok(runtime); const file=await runtime.service.upload({owner:'a'.repeat(64),bytes:new Uint8Array([137]),contentType:'image/png',permission:true}); assert.equal(file.width,3000);
});

test('configured bridge sends real raster through protected inspection and composition',async t=>{
 const {db}=database(t);const objects=new Map();
 const bucket={async delete(k){objects.delete(k)},async put(k,v,o){objects.set(k,{v:new Uint8Array(v),o});return {etag:'fixture'}},async get(k){const obj=objects.get(k);return obj?{customMetadata:obj.o.customMetadata,arrayBuffer:async()=>obj.v.buffer}:null}};
 const env={CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_INSPECT_URL:'https://inspect.fixture/',CUSTOMER_ART_SERVICE_SECRET:'a'.repeat(32)};
 const sharp=createRequire(new URL('../../functions/package.json',import.meta.url))('sharp');
 const {handleArtworkImage}=await import('../../functions/customer-art-image.mjs');
 const png=await sharp({create:{width:600,height:600,channels:4,background:{r:20,g:80,b:30,alpha:.5}}}).png().toBuffer();
 const fetcher=async(_url,options)=>{
  const type=options.headers['Content-Type'];const body=type==='application/json'?JSON.parse(options.body):Buffer.from(options.body);
  const result=await handleArtworkImage({authorization:options.headers.Authorization,contentType:type,body},env.CUSTOMER_ART_SERVICE_SECRET);
  return result.contentType?new Response(result.body,{status:result.status,headers:{'content-type':result.contentType}}):Response.json(result.body,{status:result.status});
 };
 const runtime=createConfiguredCustomerArtRuntime(env,{fetcher}); const owner='a'.repeat(64);
 const upload=await runtime.service.upload({owner,bytes:new Uint8Array(png),contentType:'image/png',permission:true});
 const {prepareCustomerPrint}=await import('./customer-print.mjs');
 const prepared=await prepareCustomerPrint({owner,line:{product:'tee',model:108,color:'White',size:'M',variantId:4874,quantity:1,placement:'front',layers:[{art:'upload:'+upload.id,geometry:{x:50,y:50,size:50,rotation:0,opacity:100}}]},art:runtime.service,template:{version:'fixture',widthInches:2,heightInches:2,minDpi:150,widthPixels:300,heightPixels:300},composite:runtime.composite,renders:runtime.renders});
 assert.match(prepared.renderDigest,/^[a-f0-9]{64}$/);
 const output=await runtime.renders.get(prepared.renderDigest);assert.equal((await sharp(output).metadata()).format,'png');
});

test('retention claims expired unreferenced files and never deletes a reserved source',async t=>{
 const {db,sql}=database(t);let now=100;const deleted=[];
 const {createD1ArtRetention}=await import('./customer-art-runtime.mjs');
 const retention=createD1ArtRetention(db,{delete:async key=>deleted.push(key)},{now:()=>now});
 const one='private-uploads/'+('a'.repeat(64))+'/'+('1'.repeat(32)),two='private-uploads/'+('a'.repeat(64))+'/'+('2'.repeat(32));
 await retention.register(one,150);await retention.ready(one);
 await retention.register(two,150);await retention.ready(two);
 assert.equal(await retention.reserve(one,'order-one'),true);
 now=151;assert.equal(await retention.reserve(two,'late-order'),false);
 await retention.cleanup();
 assert.deepEqual(deleted,[two]);
 assert.equal(sql.prepare('SELECT count(*) n FROM customer_art_objects').get().n,1);
 assert.equal(await retention.reserve(two,'order-two'),false);
});

test('configured private stage uploads and retrieves a real JPEG through its route',async t=>{
 const {db}=database(t),objects=new Map();
 const bucket={async delete(k){objects.delete(k)},async put(k,v,o){objects.set(k,{v:new Uint8Array(v),o});return {etag:'fixture'}},async get(k){const x=objects.get(k);return x?{customMetadata:x.o.customMetadata,arrayBuffer:async()=>x.v.buffer}:null}};
 const password='fixture-browser-password-1234567890';const env={STAGE_ACCESS_PASSWORD:password,CHECKOUT_ORIGIN:'https://stage.test',CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_INSPECT_URL:'https://inspect.fixture/',CUSTOMER_ART_SERVICE_SECRET:'a'.repeat(32)};
 const sharp=createRequire(new URL('../../functions/package.json',import.meta.url))('sharp');
 const {handleArtworkImage}=await import('../../functions/customer-art-image.mjs');
 const app=(await import('./stage.mjs')).createStage({fetcher:async(_url,options)=>{
  const result=await handleArtworkImage({authorization:options.headers.Authorization,contentType:options.headers['Content-Type'],body:Buffer.from(options.body)},env.CUSTOMER_ART_SERVICE_SECRET);
  return Response.json(result.body,{status:result.status});
 }});
 const auth='Basic '+btoa('merch:'+password),headers={Authorization:auth,Origin:'https://stage.test'};
 const session=await app.fetch(new Request('https://stage.test/api/customer-art/session',{method:'POST',headers}),env);
 const cookie=session.headers.get('set-cookie').split(';')[0];
 const image=await sharp({create:{width:32,height:16,channels:3,background:'#597038'}}).jpeg().toBuffer();
 const upload=await app.fetch(new Request('https://stage.test/api/customer-art/uploads',{method:'POST',headers:{...headers,Cookie:cookie,'Content-Type':'image/jpeg','X-Print-Permission':'yes'},body:image}),env);
 assert.equal(upload.status,201);const result=await upload.json();assert.deepEqual([result.width,result.height],[32,16]);
 const preview=await app.fetch(new Request('https://stage.test/api/customer-art/uploads/'+result.id,{headers:{Authorization:auth,Cookie:cookie}}),env);
 assert.equal(preview.status,200);assert.deepEqual(Buffer.from(await preview.arrayBuffer()),image);
});

test('unreserved renders expire while a paid order reservation protects its immutable render',async t=>{
 const {db,sql}=database(t);let now=1;const deleted=[];
 const {createD1ArtRetention}=await import('./customer-art-runtime.mjs');
 const retention=createD1ArtRetention(db,{delete:async key=>deleted.push(key)},{now:()=>now});
 const paid='private-renders/'+('1'.repeat(64)),abandoned='private-renders/'+('2'.repeat(64));
 await retention.register(paid,10);await retention.ready(paid);await retention.reserve(paid,'paid-order');
 await retention.register(abandoned,10);await retention.ready(abandoned);now=11;await retention.cleanup();
 assert.deepEqual(deleted,[abandoned]);assert.equal(sql.prepare('SELECT count(*) n FROM customer_art_objects').get().n,1);
});

test('staff can recover a reserved paid source after the shopper preview expires',async t=>{
 const {db,sql}=database(t);sql.exec(readFileSync(new URL('./001-checkout.sql',import.meta.url),'utf8'));
 const objects=new Map(),bucket={async delete(k){objects.delete(k)},async put(k,v,o){objects.set(k,{v:new Uint8Array(v),o});return {etag:'fixture'}},async get(k){const x=objects.get(k);return x?{customMetadata:x.o.customMetadata,arrayBuffer:async()=>x.v.buffer}:null}};
 const env={CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_INSPECT_URL:'https://inspect.fixture/',CUSTOMER_ART_SERVICE_SECRET:'a'.repeat(32)};
 const runtime=createConfiguredCustomerArtRuntime(env,{fetcher:async()=>Response.json({format:'png',width:3000,height:3600})});
 const owner='a'.repeat(64),bytes=new Uint8Array([137,80,78,71]);const file=await runtime.service.upload({owner,bytes,contentType:'image/png',permission:true});
 const orderRef='1'.repeat(32);assert.equal(await runtime.reserveUpload(owner,file.id,orderRef),true);
 const sourceDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 sql.prepare("INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,status,payment_intent) VALUES (?,?,1,1,'usd','draft','pi_test')").run(orderRef,JSON.stringify([{customPrint:{snapshot:{layers:[{sourceDigest,art:'upload:'+file.id}]}}}]));
 sql.prepare('UPDATE customer_art_objects SET expires_at=0').run();
 assert.equal(await runtime.service.read({owner,id:file.id}),null);
 const recovered=await runtime.readPaidSource(orderRef);assert.deepEqual(recovered.bytes,bytes);assert.equal(recovered.contentType,'image/png');
 const key=[...objects.keys()].find(k=>k.startsWith('private-uploads/'));objects.get(key).v=new Uint8Array([9]);
 assert.equal(await runtime.readPaidSource(orderRef),null);
});

test('render attempts have a separate atomic budget from uploads',async t=>{
 const {db}=database(t),owner='a'.repeat(64);
 const upload=createD1UploadLimiter(db,{perSession:1,perDay:1,now:()=>0});
 const render=createD1UploadLimiter(db,{perSession:2,perDay:2,now:()=>0,table:'customer_art_render_rate'});
 assert.equal(await upload(owner),true);assert.equal(await upload(owner),false);
 const attempts=await Promise.all([render(owner),render(owner),render(owner)]);
 assert.equal(attempts.filter(result=>result===true).length,2);
 assert.equal(await render(owner),false);
});

test('optional VPC binding is preferred and malformed binding fails closed',async t=>{
 const {db}=database(t);const bucket={put:async()=>({}),get:async()=>null,delete:async()=>{}};
 const base={CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_INSPECT_URL:'https://inspect.fixture/',CUSTOMER_ART_SERVICE_SECRET:'a'.repeat(32)};
 assert.equal(createConfiguredCustomerArtRuntime({...base,CUSTOMER_ART_IMAGE:{}}),null);
 let calls=0;
 const runtime=createConfiguredCustomerArtRuntime({...base,CUSTOMER_ART_IMAGE:{async fetch(url,options){calls++;assert.equal(url,'http://customer-art.internal/');assert.equal(options.headers.Authorization,'Bearer '+base.CUSTOMER_ART_SERVICE_SECRET);return Response.json({format:'png',width:3000,height:3600});}}},{fetcher:()=>{throw Error('HTTPS should not be used')}});
 await runtime.service.upload({owner:'a'.repeat(64),bytes:new Uint8Array([137]),contentType:'image/png',permission:true});
 assert.equal(calls,1);
});

test('VPC adapter reaches a real loopback service for inspection and composition',async t=>{
 const {createArtworkServer,listenArtworkServer}=await import('../../functions/customer-art-server.mjs');
 const secret='a'.repeat(32),server=createArtworkServer({secret});
 await new Promise(resolve=>listenArtworkServer(server,0).once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url=`http://127.0.0.1:${server.address().port}/`;
 const {db}=database(t),objects=new Map();
 const bucket={async delete(k){objects.delete(k)},async put(k,v,o){objects.set(k,{v:new Uint8Array(v),o});return {etag:'fixture'}},async get(k){const x=objects.get(k);return x?{customMetadata:x.o.customMetadata,arrayBuffer:async()=>x.v.buffer}:null}};
 const binding={fetch(_url,options){return fetch(url,options)}};
 const runtime=createConfiguredCustomerArtRuntime({CUSTOMER_ART_ENABLED:'true',CHECKOUT_DB:db,CUSTOMER_ART_BUCKET:bucket,CUSTOMER_ART_IMAGE:binding,CUSTOMER_ART_SERVICE_SECRET:secret});
 const sharp=createRequire(new URL('../../functions/package.json',import.meta.url))('sharp');
 const png=await sharp({create:{width:600,height:600,channels:4,background:'#446633'}}).png().toBuffer();
 const upload=await runtime.service.upload({owner:'b'.repeat(64),bytes:png,contentType:'image/png',permission:true});
 assert.deepEqual([upload.width,upload.height],[600,600]);
 const template={widthPixels:1800,heightPixels:2400,widthInches:12,heightInches:16,minDpi:150};
 const render=await runtime.composite({template,layers:[{bytes:png,geometry:{x:50,y:50,size:20,rotation:37,opacity:80}}]});
 const {width,height,density}=await sharp(render).metadata();
 assert.deepEqual({width,height,density},{width:1800,height:2400,density:150});
});
