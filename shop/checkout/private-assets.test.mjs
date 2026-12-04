import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

const mod=await import('./build-assets.mjs').catch(error=>{
  if (error.code==='ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

test('checkout assets are built into the private copy while the public source stays a preview', async t=>{
  assert.equal(typeof mod.buildAssets,'function','private asset builder exists');
  const output=mkdtempSync(join(tmpdir(),'merch-assets-'));
  t.after(()=>rmSync(output,{recursive:true,force:true}));
  const publicBefore=readFileSync(new URL('../storefront/customizer.html',import.meta.url),'utf8');
  await mod.buildAssets(output);
  const privatePage=readFileSync(join(output,'customizer.html'),'utf8');
  assert.match(privatePage,/Sandbox checkout/);
  assert.match(privatePage,/href="reviews\.html\?product=tee">Read tee reviews/);
  assert.doesNotMatch(publicBefore,/href="reviews\.html/);
  assert.match(privatePage,/connect-src 'self'/);
  assert.match(readFileSync(join(output,'checkout.html'),'utf8'),/Payment status/);
  assert.doesNotMatch(publicBefore,/Sandbox checkout/);
  assert.equal(readFileSync(new URL('../storefront/customizer.html',import.meta.url),'utf8'),publicBefore);
});
