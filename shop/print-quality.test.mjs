import { test } from 'node:test';
import assert from 'node:assert/strict';
import './storefront/print-quality.js';
const {assess} = globalThis.TacklePrintQuality;
const geometry = {size:50};
const check = (source, overrides={}) => assess({variant:4874,placement:'Front',source,geometry,...overrides});
test('measures image detail against both independently scaled axes', () => {
  assert.equal(check({width:1200,height:600}).status,'adequate');
  assert.equal(check({width:1199,height:600}).status,'low');
  assert.equal(check({width:1200,height:600},{geometry:{size:50,height:70}}).status,'low');
  assert.equal(check({width:600,height:1200},{geometry:{size:50,height:70}}).status,'low');
  assert.equal(check({width:1200,height:600},{geometry:{size:70,height:50}}).status,'low');
});
test('limits template claims to verified variants and placements', () => {
  assert.equal(check({width:2400,height:2400},{variant:4867}).status,'unverified');
  assert.equal(check({vector:true},{placement:'Back'}).status,'unverified');
  assert.equal(check({vector:true},{variant:16884,placement:'Back'}).status,'vector');
  assert.equal(check({width:2400,height:2400},{embroidery:true}).status,'unverified');
  assert.equal(check({width:0,height:2400}).status,'unverified');
});
test('crop cannot raise effective source detail and each scaled axis reaches the floor independently',()=>{
 const source={width:1200,height:600};
 assert.equal(check(source,{geometry:{size:50,height:25,parentCell:'r1c1'}}).status,'adequate');
 assert.equal(check(source,{geometry:{size:50.01,height:25,parentCell:'r1c1'}}).status,'low');
 assert.equal(check(source,{geometry:{size:25,height:50,parentCell:'r1c1'}}).status,'adequate');
 assert.equal(check(source,{geometry:{size:25,height:50.01,parentCell:'r1c1'}}).status,'low');
});
