import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';
await withBrowser(async browser => {
 const q=await practicePage(browser,{viewport:{width:720,height:320}});
 const {page,enter,findFish,waitForBite,tick,reelToHole,closeDialog}=q;
 try {
   await page.emulateMedia({reducedMotion:'reduce'});
   await enter('Campaign'); await findFish({species:'perch'}); await page.keyboard.press('j'); await waitForBite(); await tick(700); await page.keyboard.press('r');
   await page.getByRole('meter',{name:'Reel feedback'}).waitFor(); await reelToHole({keyboard:true,keepLandingOpen:true});
   const receipt=page.locator('.fishing-catch-popup[open]'); await receipt.waitFor();
   const collect=receipt.getByRole('button',{name:/Collect Coins/i});
   assert.equal(await collect.count(),1,'unpaid catch offers direct collection');
   for (const [w,h] of [[390,844],[568,320],[1440,900]]) {
     await page.setViewportSize({width:w,height:h});
     const visibility=await collect.evaluate(el=>{const r=el.getBoundingClientRect(); const d=el.closest('dialog').getBoundingClientRect(); return {top:r.top,bottom:r.bottom,visible:r.top>=Math.max(0,d.top) && r.bottom<=Math.min(innerHeight,d.bottom)};});
     console.log(`initial collect visibility ${w}x${h}: ${JSON.stringify(visibility)}`);
     if (process.env.CATCH_PROOF_DIR) await page.screenshot({path:`${process.env.CATCH_PROOF_DIR}/catch-${w}x${h}.png`});
   }
   const fish=await page.evaluate(async()=>Object.entries((await (await import('./game/profile.mjs')).loadProfile()).landedFish)); assert.equal(fish.length,1);
   assert.equal(await receipt.locator('.pike-plaque div').count(), 4);
   assert.deepEqual(await receipt.locator('.pike-plaque dt').allTextContents(), ['Size', 'Age', 'Quality', 'Grade']);
   // Exercise real labels and values plus a longer grade without changing the saved fish.
   for (const [w,h,zoom] of [[568,320,100],[390,844,100],[1440,900,100],[720,320,200],[160,568,100]]) {
     await page.setViewportSize({width:w,height:h});
     await page.evaluate(zoom => { document.documentElement.style.zoom=zoom+'%'; },zoom);
     const background = await receipt.locator('.pike-plaque').evaluate(el => getComputedStyle(el).backgroundImage);
     if (zoom === 200 || w === 160 || (w === 568 && h === 320)) assert.equal(background, 'none', 'compact and reflow layouts omit baked dividers');
     else assert.match(background, /plaque-(desktop|phone)\.png/, 'standard sizes retain painted plate');
     if (w === 568 && h === 320) assert.equal((await receipt.locator('.pike-plaque').evaluate(el => getComputedStyle(el).gridTemplateColumns)).split(' ').length, 4, 'compact landscape retains four columns');
     for (const grade of ['Standard','Trophy','Record','Exceptional Trophy']) {
       await receipt.locator('.pike-plaque div:last-child dd').evaluate((el,value)=>el.textContent=value,grade);
       const failures=await receipt.locator('.pike-plaque').evaluate(el=>{
         const box=el.getBoundingClientRect(); const errors=[];
         for (const cell of el.querySelectorAll('div')) for (const item of cell.querySelectorAll('dt,dd')) {
           const r=document.createRange(); r.selectNodeContents(item); const c=cell.getBoundingClientRect();
           for (const t of r.getClientRects()) if (t.left<c.left-0.5 || t.right>c.right+0.5 || t.top<box.top-0.5 || t.bottom>box.bottom+0.5) errors.push({text:item.textContent,cell:[c.left,c.right],textBox:[t.left,t.right,t.top,t.bottom],plate:[box.top,box.bottom]});
         }
         return errors;
       });
       assert.deepEqual(failures,[],`clipping at ${w}x${h} zoom ${zoom}, grade ${grade}`);
     }
     await receipt.locator('.pike-plaque div:last-child dd').evaluate(el=>el.textContent='Standard');

   }
   console.log('PASS geometry: all four labels and values, real grades and longer grade, desktop, portrait, landscape and 200%');
   await page.setViewportSize({width:720,height:320}); await page.evaluate(()=>{document.documentElement.style.zoom='200%'});
   const view=receipt.locator('[data-reward-lake]'); await view.scrollIntoViewIfNeeded(); await view.focus(); await page.keyboard.press('Enter');
   const lake=page.getByRole('dialog',{name:'My Lake',exact:true}); await lake.waitFor();
   await closeDialog(lake,lake.getByRole('button',{name:'Back to catch',exact:true})); await receipt.waitFor();
   assert.equal(await view.evaluate(el=>el===document.activeElement),true,'focus returns to My Lake');
   assert.deepEqual(await page.evaluate(async()=>Object.entries((await (await import('./game/profile.mjs')).loadProfile()).landedFish)),fish);
   const before=await page.evaluate(async()=>{const p=await (await import('./game/profile.mjs')).loadProfile(); const [key,receipt]=Object.entries(p.campaignCatchRewards)[0]; return {key,receipt,coins:p.coins};});
   await collect.scrollIntoViewIfNeeded(); await collect.focus(); await page.keyboard.press('Enter');
   await receipt.locator('.fishing-catch-reward').filter({hasText:/collected/}).waitFor();
   const after=await page.evaluate(async()=>{const p=await (await import('./game/profile.mjs')).loadProfile(); return {coins:p.coins,rewards:p.campaignCatchRewards};});
   assert.equal(after.coins,before.coins+before.receipt.coins,'collect credits only this catch');
   assert.equal(after.rewards[before.key].claimed,true);
   assert.equal(await collect.isVisible(),false,'paid catch cannot be collected again');
   const repeat=await page.evaluate(async key=>(await (await import('./game/profile.mjs')).applyProfile({type:'collect-catch',key})).status,before.key);
   assert.equal(repeat,'nothing-to-claim');
   assert.equal(await page.evaluate(async()=>(await (await import('./game/profile.mjs')).loadProfile()).coins),after.coins);
   assert.deepEqual(q.errors,[]); console.log('PASS catch, zoom, My Lake return, focus, same saved fish');
 } finally {await page.close();}
});
