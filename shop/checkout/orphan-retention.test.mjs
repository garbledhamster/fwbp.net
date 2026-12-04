import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {insertReservedOrder,pruneOrphanReservations} from './orphan-retention.mjs';
function dbFixture(t){const sql=new DatabaseSync(':memory:');for(const f of ['001-checkout.sql','003-customer-art.sql','007-customer-render-rate.sql','008-customer-orphan-retention.sql'])sql.exec(readFileSync(new URL('./'+f,import.meta.url),'utf8'));t.after(()=>sql.close());return {sql,db:{prepare(query){return{bind(...args){return {run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}}),first:async()=>sql.prepare(query).get(...args)}}}}}};}
const ref='a'.repeat(32),owner='b'.repeat(64),upload='c'.repeat(32),digest='d'.repeat(64);
async function seed(sql,refValue=ref){const {keyFor}=await import('./customer-art.mjs');const source=await keyFor(owner,upload),render='private-renders/'+digest;for(const key of [source,render]){sql.prepare("INSERT INTO customer_art_objects(object_key,expires_at,state) VALUES (?,999999,'ready')").run(key);sql.prepare('INSERT INTO customer_art_order_sources(order_ref,object_key,reserved_at) VALUES (?,?,?)').run(refValue,key,1000);}return {source,render};}
test('atomic insertion rejects an order after expired orphan reservations are pruned',async t=>{
 const {sql,db}=dbFixture(t);await seed(sql);
 await pruneOrphanReservations(db,{now:()=>100000000,graceMs:86400000});
 const inserted=await insertReservedOrder(db,{ref,owner,upload,digest,cart:[],quantity:1,amount:3295,currency:'usd'});
 assert.equal(inserted,false);assert.equal(sql.prepare('SELECT count(*) n FROM checkout_orders').get().n,0);
});
test('an inserted order keeps both references through orphan pruning',async t=>{
 const {sql,db}=dbFixture(t);await seed(sql);
 assert.equal(await insertReservedOrder(db,{ref,owner,upload,digest,cart:[],quantity:1,amount:3295,currency:'usd'}),true);
 await pruneOrphanReservations(db,{now:()=>100000000,graceMs:86400000});
 assert.equal(sql.prepare('SELECT count(*) n FROM customer_art_order_sources').get().n,2);
});
