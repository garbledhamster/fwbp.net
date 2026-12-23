import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname,join} from 'node:path';
import {buildAssets} from './build-assets.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const liveOrigin=process.env.FWBP_DESIGNER_LIVE === '1' ? 'https://order.fwbp.net' : null;
const olderAssets=process.env.FWBP_OLDER_OWNER_ASSETS;
const files=await mkdtemp(join(tmpdir(),'designer-hotfix-test-'));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
let useOlderAssets=false;
const server=createServer(async (request,response)=>{
  try {
    const path=new URL(request.url,'http://localhost').pathname;
    const source=await readFile(join(useOlderAssets ? olderAssets : files,path === '/customizer' ? 'customizer.html' : path));
    response.writeHead(200,{'content-type':mime[extname(path)] ?? (path === '/customizer' ? 'text/html' : 'application/octet-stream')});
    response.end(source);
  } catch {
    response.writeHead(404).end();
  }
});

async function saveDraft(page,name) {
  const saved=page.locator('.design-drafts');
  if (await saved.getAttribute('open') === null) await saved.locator('summary').click();
  await saved.getByRole('textbox',{name:'Design name'}).fill(name);
  await saved.getByRole('button',{name:'Save current design'}).click();
  await saved.getByText(name+' saved in this browser.').waitFor();
  await saved.getByRole('button',{name:'Close saved designs'}).click();
}

async function addArtwork(page,key) {
  await page.getByRole('button',{name:'Add Artwork',exact:true}).click();
  await page.locator('#canvas-art-gallery [data-artwork="'+key+'"]').click();
  await page.locator('#canvas-art-controls').getByRole('button',{name:'Add artwork',exact:true}).click();
}

function pngDensity(bytes) {
  for(let at=8;at+12<=bytes.length;at+=bytes.readUInt32BE(at)+12) {
    if(bytes.toString('ascii',at+4,at+8)==='pHYs') return [bytes.readUInt32BE(at+8),bytes.readUInt32BE(at+12),bytes[at+16]];
  }
  throw Error('Missing print density');
}

let browser;
try {
  if (!liveOrigin) {
    await buildAssets(files,{ownerPilot:true});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
  }
  const origin=liveOrigin ?? 'http://127.0.0.1:'+server.address().port;
  const password=liveOrigin && execFileSync('swift', [
    '/private/tmp/fwbp-owner-pilot.O4rs1h/keychain-read.swift','net.fwbp.owner-pilot','STAGE_ACCESS_PASSWORD'
  ],{encoding:'utf8'}).trim();
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  for (const width of [1440,390]) {
    const mobile=width<500;
    const context=await browser.newContext({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile,
      ...(liveOrigin ? {httpCredentials:{username:'merch',password,origin}} : {})});
    const attemptedWrites=[];
    await context.route(origin+'/**',route=>{
      const request=route.request();
      if (!['GET','HEAD'].includes(request.method())) {
        attemptedWrites.push(request.method()+' '+new URL(request.url()).pathname);
        return route.abort();
      }
      const version=liveOrigin && process.env.FWBP_DESIGNER_VERSION;
      return route.continue(version ? {headers:{...request.headers(),'cloudflare-workers-version-overrides':'fwbp-merch-owner-pilot="'+version+'"'}} : {});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    assert.equal((await page.goto(origin+'/customizer')).status(),200);
    await page.locator('#canvas-product').click();
    await page.locator('#product-picker').selectOption('sweatshirt');
    await page.locator('#product-color').selectOption('Charcoal',{force:true});
    await page.locator('#size').selectOption('L');
    await page.locator('#canvas-product-dialog').getByRole('button',{name:'Done'}).click();
    assert.equal(await page.evaluate(()=>variant(state)),16884);

    await page.locator('[data-side="Back"]').click();
    await addArtwork(page,'shape-border-v1');
    await page.locator('[data-side="Front"]').click();
    await page.getByRole('button',{name:'Grid',exact:true}).click();
    await page.locator('#canvas-grid').getByRole('button',{name:'3 × 3',exact:true}).click();
    await page.locator('#canvas-grid-cell').selectOption('2:2');
    await page.getByLabel('Cell shape').selectOption('circle');
    await page.locator('#canvas-grid-color').fill('#000000');
    if (!await page.locator('.grid-cell-fill').count()) await page.locator('#canvas-grid-use-color').click();
    await addArtwork(page,'shape-splash-v1');
    const edit=page.getByRole('region',{name:'Edit artwork'});
    if (!await edit.isVisible()) await page.locator('#canvas-edit-art').click();
    await edit.getByLabel('Parent cell').selectOption('r1c1');
    await page.locator('#canvas-add-text').click();
    const onBoard=page.getByRole('textbox',{name:'Edit text on canvas'});
    if (!await onBoard.isVisible()) await edit.getByRole('button',{name:'Edit on canvas'}).click();
    await onBoard.fill('AB');
    await onBoard.press('Escape');
    await edit.getByLabel('Text on design').evaluate(input=>{
      input.focus();
      input.setSelectionRange(0,1);
      input.dispatchEvent(new Event('select'));
    });
    await edit.getByLabel('Artwork for selected letters').selectOption('fwbp-dot-net-v1');
    await edit.getByRole('button',{name:'Fill selected letters'}).click();
    const snapshot=()=>page.evaluate(()=>JSON.stringify(formattedPrints()));
    await page.waitForFunction(()=>formattedPrints()[0].layers?.some(layer=>layer.text==='AB' && layer.artRanges?.length===1));
    const design=await snapshot();

    await saveDraft(page,'Council design');
    if(!await page.locator('#canvas-grid').isVisible()) await page.getByRole('button',{name:'Grid',exact:true}).click();
    await page.locator('#canvas-grid').getByRole('button',{name:'2 × 2',exact:true}).click();
    const [front,back]=JSON.parse(await snapshot());
    assert.equal(front.layers?.length ?? Number(Boolean(front.art)),0);
    assert.deepEqual(back,JSON.parse(design)[1]);
    const closeGrid=page.getByRole('button',{name:'Close Grid'});
    if (await closeGrid.isVisible()) await closeGrid.click();
    await page.getByRole('button',{name:/^Undo/}).click();
    assert.equal(await snapshot(),design);

    await page.reload();
    await page.locator('.design-drafts summary').click();
    await page.getByRole('button',{name:'Open Council design'}).click();
    await page.getByText('Council design opened. Save it again after making changes.').waitFor();
    assert.equal(await snapshot(),design);
    await page.getByRole('button',{name:'Close saved designs'}).click();
    const [download]=await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button',{name:'Download print proof'}).click()
    ]).catch(async error=>{
      const status=await page.locator('.designer-print-proof [role=status]').textContent();
      throw new Error('Print proof did not download. '+status,{cause:error});
    });
    const png=await readFile(await download.path());
    assert.equal(download.suggestedFilename(),'fwbp-front-print-proof.png');
    assert.equal(png.readUInt32BE(16),2400);
    assert.equal(png.readUInt32BE(20),3200);
    assert.deepEqual(pngDensity(png),[7874,7874,1]);
    const pixels=await page.evaluate(async base64=>{
      const data=Uint8Array.from(atob(base64),value=>value.charCodeAt(0));
      const image=await createImageBitmap(new Blob([data],{type:'image/png'}));
      const canvas=new OffscreenCanvas(image.width,image.height);
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      return [[0,3199],[2000,2667]].map(([x,y])=>[...ctx.getImageData(x,y,1,1).data]);
    },png.toString('base64'));
    assert.equal(pixels[0][3],0);
    assert.deepEqual(pixels[1],[0,0,0,255]);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(attemptedWrites,[]);
    assert.deepEqual(errors,[]);
    if(process.env.FWBP_DESIGNER_EVIDENCE) await page.screenshot({path:join(process.env.FWBP_DESIGNER_EVIDENCE,'designer-'+width+'.png'),fullPage:true});
    console.log('PASS '+width+' px: composed sides, exact Undo, draft reopen, and 200 DPI PNG transparency');
    if (olderAssets && !liveOrigin) {
      try {
        useOlderAssets=true;
        await page.reload();
        const openCandidate=page.getByRole('button',{name:'Open Council design'});
        assert.equal(await openCandidate.count(),0,'the older editor cannot overwrite an advanced draft');
        await saveDraft(page,'Council design');
      } finally { useOlderAssets=false; }
      await page.reload();
      await page.locator('.design-drafts summary').click();
      await page.getByRole('button',{name:'Open Council design'}).click();
      await page.getByText('Council design opened. Save it again after making changes.').waitFor();
      assert.equal(await snapshot(),design);
      console.log('PASS '+width+' px: the candidate reopens after rollback and a legacy same-name save');
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
  await rm(files,{recursive:true,force:true});
}
