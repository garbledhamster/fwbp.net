import assert from 'node:assert/strict';
import test from 'node:test';
import './storefront/placement-layout.js';
import './storefront/canvas-first.js';

const { bound, arrange } = globalThis.TacklePlacement;
const layer = (id,x,y,size) => ({id,geometry:{x,y,size}});

test('overflow dimensions allow twice the prior limits and retain parent cell', () => {
  assert.deepEqual(bound({x:50,y:50,size:200,height:120,parentCell:'r1c2'},0.6,2,true),
    {x:50,y:50,size:200,height:120,parentCell:'r1c2'});
});

test('an explicit parent remains fixed while artwork moves, and area removes the cell clip', () => {
  const view = {grid:'2x2',gaps:new Map(),rowRules:[],shapes:new Map([['2x2:0:1','circle']])};
  const clip = geometry => globalThis.TackleCanvas.clipInView('Front',view,geometry);
  const expected = {x:50,y:0,width:50,height:50,shape:'circle'};
  assert.deepEqual(clip({x:10,y:90,parentCell:'r1c2'}),expected);
  assert.deepEqual(clip({x:90,y:10,parentCell:'r1c2'}),expected);
  assert.equal(clip({x:90,y:10,parentCell:'area'}),null);
});

test('a circle or diamond parent produces a shaped clip even when artwork covers it', () => {
  const {clipPath} = globalThis.TacklePlacement;
  for (const shape of ['circle','diamond']) {
    assert.match(clipPath({x:50,y:50,size:150},1,{x:25,y:25,width:50,height:50,shape}),/^polygon\(/);
    assert.match(clipPath({x:50,y:50,size:150},1,{x:25,y:25,width:50,height:50,shape},true),/^polygon\(evenodd,/);
  }
});

test('bounds clamp the whole artwork in square and wide print areas', () => {
  assert.deepEqual(bound({x:105,y:-20,size:70}),{x:65,y:35,size:70});
  const wide = bound({x:105,y:90,size:27},0.4);
  assert.deepEqual(wide,{x:86.5,y:66.25,size:27});
  assert.deepEqual(bound({x:50,y:50,size:100},0.4),{x:50,y:50,size:40});
});
test('row and column center the group and preserve order and transforms of inputs', () => {
  const input = [layer('a',12,90,20),layer('b',30,55,30),layer('c',70,31,20)];
  const row = arrange(input,'row');
  assert.deepEqual(row.map(mark=>mark.id),['a','b','c']);
  assert.deepEqual(row.map(mark=>mark.geometry),[{x:17,y:50,size:20},{x:50,y:50,size:30},{x:83,y:50,size:20}]);
  assert.notStrictEqual(row[0].geometry,input[0].geometry);
  assert.deepEqual(input[0].geometry,{x:12,y:90,size:20});
  const column=arrange(input,'column');
  assert.deepEqual(column.map(mark=>mark.geometry),[{x:50,y:17,size:20},{x:50,y:50,size:30},{x:50,y:83,size:20}]);
  assert.equal(arrange([layer('a',50,50,65),layer('b',50,50,60)],'row'),null);
  assert.equal(arrange([layer('a',50,50,22),layer('b',50,50,24)],'column',0.4),null);
});
test('edge and center alignment preserve the orthogonal position', () => {
  const input=[layer('a',65,38,20)];
  assert.deepEqual(arrange(input,'left'),[layer('a',10,38,20)]);
  assert.deepEqual(arrange(input,'middle'),[layer('a',65,50,20)]);
  assert.deepEqual(arrange(input,'bottom',0.5),[layer('a',65,80,20)]);
});


test('rotated artwork is clipped against the original guide edge', () => {
  const {clipPath} = globalThis.TacklePlacement;
  assert.match(clipPath({x:90,y:50,size:30,rotation:90},1),/^polygon\(/);
  assert.equal(clipPath({x:50,y:50,size:30,rotation:45},1),'');
});

test('alignment uses the rotated silhouette and keeps the rotation in a cell', () => {
  const {arrangeInCell} = globalThis.TacklePlacement;
  const input = [{id:'a',geometry:{x:25,y:25,size:20,rotation:45}}];
  assert.deepEqual(arrangeInCell(input,'left',1,{x:0,y:0,width:50,height:50}),[
    {id:'a',geometry:{x:14.142,y:25,size:20,rotation:45}}
  ]);
});

test('cell fill keeps rotated artwork within the inset on a wide print area', () => {
  const { fillCell } = globalThis.TacklePlacement;
  const original = {x:21,y:42,size:3,rotation:45,opacity:80};
  const cell = {x:20,y:20,width:31,height:24};
  const filled = fillCell(original,0.4,cell,1);
  assert.equal(filled.rotation,45);
  assert.equal(filled.opacity,80);
  assert.ok(Math.abs(filled.size - 6.788) < .004);
  assert.ok(Math.abs(filled.x - 24.8) < .004);
  assert.ok(Math.abs(filled.y - 32) < .004);
  const quarter = fillCell({...original,x:36,y:34},0.4,cell,.25);
  assert.deepEqual([quarter.x,quarter.y],[36,34],'artwork that fits stays in place');
  assert.ok(Math.abs(quarter.size - 1.697) < .004);
});
