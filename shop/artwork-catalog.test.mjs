import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('versioned catalog keeps archived versions addressable and filters availability and compatibility', () => {
  const context = {window:{TackleChristmasArtwork:[{id:'holiday-2027',version:1,name:'Holiday',thumbnail:'holiday.svg',printAsset:'holiday.svg',category:'Bryan',techniques:['print'],availability:{start:'2027-12-01T06:00:00Z',end:'2027-12-26T06:00:00Z'}}]}};
  vm.runInNewContext(readFileSync(new URL('./storefront/artwork-catalog.js',import.meta.url),'utf8'),context);
  const catalog = context.window.TackleArtworkCatalog;
  catalog.initialize({legacy:{name:'Legacy',src:'legacy.svg',logo:true}});
  assert.equal(catalog.get('legacy',1).printAsset,'legacy.svg');
  assert.equal(catalog.list({now:new Date('2027-12-01T06:00:00Z'),technique:'print'}).some(entry=>entry.id==='holiday-2027'),true);
  assert.equal(catalog.list({now:new Date('2027-12-26T06:00:00Z'),technique:'print'}).some(entry=>entry.id==='holiday-2027'),false);
  assert.equal(catalog.list({now:new Date('2027-12-05T06:00:00Z'),technique:'embroidery'}).some(entry=>entry.id==='holiday-2027'),false);
});
