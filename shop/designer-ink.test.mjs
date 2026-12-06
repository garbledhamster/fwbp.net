import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('./storefront/customizer-state.js',import.meta.url),'utf8');
const context = vm.createContext({TacklePlacement:{bound:g=>g}});
vm.runInContext(source,context);
const run = expression => vm.runInContext(expression,context);
test('base and extra tint survive the editable snapshot and reach rendered layers',()=>{
  const result=run(`(()=>{const s=initial();s.primary='bp';const c=layerContext(s,'Back','primary');s.layerRecords[c.key]={...blankLayers,baseArt:'bp',tints:{base:'#bc3a10',extra:'#123456'},extras:[{id:'extra',art:'bp',geometry:{x:50,y:50,size:20}}]}; const p=printAt(s,'Back','primary');return {snapshot:layerSnapshot(s.layerRecords[c.key]),layers:renderedLayers(p)};})()`);
  assert.equal(result.snapshot.tints.base,'#bc3a10');
  assert.equal(result.layers[0].tint,'#bc3a10');
  assert.equal(result.layers[1].tint,'#123456');
});

test('an original uncolored design keeps its existing paid print representation',()=>{
  const prints=run(`(()=>{const s=initial();s.secondary='fwbp';return positions(s);})()`);
  assert.equal(prints[0].art,'fwbp');
  assert.equal(Object.hasOwn(prints[0],'tint'),false);
  assert.equal(Object.hasOwn(prints[1],'tint'),false);
});
