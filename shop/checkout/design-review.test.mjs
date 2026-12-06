import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createStage} from './stage.mjs';
import {createConfiguredCustomerArtRuntime} from './customer-art-runtime.mjs';
const password='a-private-browser-password-fixture-000', token='a-private-operator-auth-fixture-000';
const auth={Authorization:'Basic '+btoa('merch:'+password),Origin:'https://merch.test','Content-Type':'application/json'};
const input={id:'650e8400-e29b-41d4-a716-446655440000',name:'Charcoal',line:{product:'sweatshirt',model:145,color:'Charcoal',size:'L',variantId:16884,prints:[{label:'Front',art:'bp',geometry:{x:50,y:50,size:40},ink:'White',artworkVersion:1},{label:'Back',art:'bryan-portrait',geometry:{x:50,y:50,size:70},ink:null,artworkVersion:1}]}};
function setup(t) { const sql=new DatabaseSync(':memory:');for(const file of ['003-customer-art.sql','007-customer-render-rate.sql','008-customer-orphan-retention.sql','011-design-reviews.sql']) sql.exec(readFileSync(new URL('./'+file,import.meta.url),'utf8'));t.after(()=>sql.close());const db={prepare(s){return {bind(...v){const q=sql.prepare(s);return {first:async()=>q.get(...v),all:async()=>({results:q.all(...v)}),run:async()=>{const before=sql.prepare("SELECT total_changes() AS n").get().n;q.run(...v);return {meta:{changes:sql.prepare("SELECT total_changes() AS n").get().n-before}}}}}}}}; return {sql,env:{CHECKOUT_DB:db,CHECKOUT_ORIGIN:'https://merch.test',CHECKOUT_MODE:'owner-pilot',STAGE_ACCESS_PASSWORD:password,OPERATIONS_TOKEN:token},app:createStage()}; }
const req=(body,headers=auth)=>new Request('https://merch.test/api/design-reviews',{method:'POST',headers,body:JSON.stringify(body)});
test('private same-origin submission snapshots and retries without duplicate or silent overwrite',async t=>{const {env,app,sql}=setup(t);assert.equal((await app.fetch(req(input,{}),env)).status,401);assert.equal((await app.fetch(req(input,{...auth,Origin:'https://evil.test'}),env)).status,403);let r=await app.fetch(req(input),env);assert.equal(r.status,201);assert.deepEqual(await r.json(),{id:input.id,status:'submitted'});r=await app.fetch(req(input),env);assert.equal(r.status,200);r=await app.fetch(req({...input,name:'Changed'}),env);assert.equal(r.status,409);assert.equal(sql.prepare('SELECT count(*) n FROM design_reviews').get().n,1);const url='https://merch.test/private/operations/design-reviews';assert.equal((await app.fetch(new Request(url),env)).status,401);r=await app.fetch(new Request(url,{headers:{Authorization:'Bearer '+token}}),env);assert.equal(r.status,200);assert.deepEqual((await r.json()).reviews[0].line,input.line);});
test('rejects invalid snapshots',async t=>{const {env,app}=setup(t);for(const body of [{...input,name:' '},{...input,id:'wrong'},{...input,line:{...input.line,prints:[]}},{...input,line:{...input.line,prints:[{label:'Front',art:'bp',geometry:{x:999,y:50,size:50}}]}}]) assert.equal((await app.fetch(req(body),env)).status,400);});

test('uploaded artwork is owned, retained after expiry and readable only by staff for the exact review',async t=>{
 const {env,app,sql}=setup(t),objects=new Map();
 env.CUSTOMER_ART_ENABLED='true';env.CUSTOMER_ART_INSPECT_URL='https://inspect.test';env.CUSTOMER_ART_SERVICE_SECRET='x'.repeat(32);
 env.CUSTOMER_ART_BUCKET={async put(k,v,o){objects.set(k,{bytes:new Uint8Array(v),metadata:o.customMetadata});return {}},async get(k){const x=objects.get(k);return x?{customMetadata:x.metadata,arrayBuffer:async()=>x.bytes.buffer}:null},async delete(k){objects.delete(k)}};
 const runtime=createConfiguredCustomerArtRuntime(env,{fetcher:async()=>Response.json({format:'png',width:10,height:10})});
 const owner='a'.repeat(64),other='b'.repeat(64),bytes=new Uint8Array([137,80,78,71]);const file=await runtime.service.upload({owner,bytes,contentType:'image/png',permission:true});
 const draft={...input,line:{...input.line,prints:[{label:'Front',art:'upload:'+file.id,geometry:{x:50,y:50,size:50}}]}};
 const session={...auth,Cookie:'__Host-customer_art='+owner};
 assert.equal((await app.fetch(req(draft,auth),env)).status,401);assert.equal((await app.fetch(req(draft,{...auth,Cookie:'__Host-customer_art='+other}),env)).status,400);
 assert.equal((await app.fetch(req(draft,session),env)).status,201);assert.equal((await app.fetch(req(draft,session),env)).status,200);
 assert.equal((await app.fetch(req(draft,{...auth,Cookie:'__Host-customer_art='+other}),env)).status,409);
 sql.prepare('UPDATE customer_art_objects SET expires_at=0').run();await runtime.retention.cleanup();assert.equal(objects.size,1);
 const url='https://merch.test/private/operations/design-reviews/'+draft.id+'/assets/'+file.id;
 assert.equal((await app.fetch(new Request(url),env)).status,401);
 const res=await app.fetch(new Request(url,{headers:{Authorization:'Bearer '+token}}),env);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/png');assert.deepEqual(new Uint8Array(await res.arrayBuffer()),bytes);
 assert.equal((await app.fetch(new Request(url.replace(file.id,'f'.repeat(32)),{headers:{Authorization:'Bearer '+token}}),env)).status,404);
});

test('source hold insertion is atomic with cleanup claims and rejects expired or deleting sources',async t=>{
 const {sql}=setup(t),key='private-uploads/'+('a'.repeat(64))+'/'+('1'.repeat(32));
 const insert=sql.prepare('INSERT INTO design_reviews(id,name,line_json,owner_hash,source_keys_json,source_checked_at) VALUES (?,?,?,?,?,?)');
 sql.prepare("INSERT INTO customer_art_objects(object_key,expires_at,state) VALUES (?,?,'ready')").run(key,99);
 assert.throws(()=>insert.run(input.id,'test','{}','a'.repeat(64),JSON.stringify([key]),100),/review source unavailable/);
 assert.equal(sql.prepare('SELECT count(*) n FROM design_reviews').get().n,0);
 sql.prepare("UPDATE customer_art_objects SET state='deleting',expires_at=200 WHERE object_key=?").run(key);
 assert.throws(()=>insert.run(input.id,'test','{}','a'.repeat(64),JSON.stringify([key]),100),/review source unavailable/);
 assert.equal(sql.prepare('SELECT count(*) n FROM design_review_sources').get().n,0);
 sql.prepare("UPDATE customer_art_objects SET state='ready' WHERE object_key=?").run(key);
 insert.run(input.id,'test','{}','a'.repeat(64),JSON.stringify([key]),100);
 assert.equal(sql.prepare('SELECT count(*) n FROM design_review_sources').get().n,1);
});

test('shape review preserves independent sizing and rejects invalid heights',async t=>{
 const {env,app,sql}=setup(t);
 const draft=structuredClone(input);
 draft.line.prints[0]={label:'Front',art:'shape-half-ring-v1',artworkVersion:1,ink:'Gold',geometry:{x:50,y:50,size:70,height:31}};
 for(const invalid of [0,-1,601,'31']) {
  assert.equal((await app.fetch(req({...draft,line:{...draft.line,prints:[{...draft.line.prints[0],geometry:{...draft.line.prints[0].geometry,height:invalid}}]}}),env)).status,400);
 }
 assert.equal((await app.fetch(req(draft),env)).status,201);
 assert.deepEqual(JSON.parse(sql.prepare('SELECT line_json FROM design_reviews').get().line_json),draft.line);
});

test('review keeps oversized masked artwork and requires ownership of letter textures',async t=>{
 const {env,app,sql}=setup(t);
 const draft=structuredClone(input);
 const text={kind:'text',id:'l2',art:'designer-text-v1',text:'AB',style:{fontFamily:'sans-serif',color:'#ffffff'},
  artRanges:[{start:0,end:1,art:'bp'}],geometry:{x:50,y:40,size:190,height:190,parentCell:'r1c1'}};
 draft.line.prints[0]={label:'Front',layers:[
  {id:'l1',art:'shape-splash-v1',tint:'#000000',geometry:{x:50,y:50,size:200,parentCell:'area'}},text]};
 const nestedUpload=structuredClone(draft);
 nestedUpload.line.prints[0].layers[1].artRanges[0].art='upload:'+'a'.repeat(32);
 assert.equal((await app.fetch(req(nestedUpload),env)).status,401);
 const invalid=structuredClone(draft);
 invalid.line.prints[0].layers[1].artRanges[0].end=3;
 assert.equal((await app.fetch(req(invalid),env)).status,400);
 assert.equal((await app.fetch(req(draft),env)).status,201);
 assert.deepEqual(JSON.parse(sql.prepare('SELECT line_json FROM design_reviews').get().line_json),draft.line);
});
