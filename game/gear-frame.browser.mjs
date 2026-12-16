import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';
const evidence=process.env.FISHING_EVIDENCE;
if(evidence) await mkdir(evidence,{recursive:true});
await withBrowser(async browser=>{
  for(const viewport of [{width:1200,height:720},{width:320,height:720},{width:720,height:320}]){
    const fixture=await practicePage(browser,{viewport,mobile:viewport.width<800});
    const {page,press,closeDialog,enter,tray,errors}=fixture;
    if (new URL(process.env.FISHING_QA_URL ?? page.url()).pathname.endsWith('/play/')) await page.waitForURL(/play=1/);
    await page.evaluate(async()=>{
      const {loadProfile}=await import('./game/profile.mjs?v=connected-rpg');
      const p=await loadProfile();
      p.owned.push('stronger-line','waxworm-bait');
      await new Promise((resolve,reject)=>{const r=indexedDB.open('fwbp-campaign',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('profile','readwrite');t.objectStore('profile').put(p,'campaign');t.oncomplete=()=>{db.close();resolve();};t.onerror=()=>reject(t.error);};});
    });
    if (new URL(page.url()).searchParams.has('play')) {
      await page.locator('[data-start-game]').click();
      await page.locator('[data-mode="campaign"]').waitFor();
      const { chooseMode } = fixture;
      await chooseMode('Campaign');
    } else await enter('Campaign');
    // Simulate a legacy purchase in another tab while this outing is active.
    await page.evaluate(async()=>{
      const {loadProfile}=await import('./game/profile.mjs?v=connected-rpg'); const p=await loadProfile();p.owned.push('live-minnow');
      await new Promise(resolve=>{const r=indexedDB.open('fwbp-campaign',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('profile','readwrite');t.objectStore('profile').put(p,'campaign');t.oncomplete=()=>{db.close();resolve();};};});
    });
    await press(tray.locator('[data-exit]'));
    const gear=page.locator('.fishing-pause');
    await press(gear.locator('[data-action="gear"]'));
    const grid=gear.locator('[data-gear-grid]');
    await grid.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const slots=await gear.locator('.fishing-active-tackle dl > div').evaluateAll(cards => cards.map(card => {
      const art=card.querySelector('img, svg');
      const label=card.querySelector('dd');
      const bounds=card.getBoundingClientRect();
      const artRect=art.getBoundingClientRect();
      const name=label.getBoundingClientRect();
      return { art: artRect.width, name: parseFloat(getComputedStyle(label).fontSize),
        nameBesideArt: artRect.right < name.left, fits: name.left >= bounds.left && name.right <= bounds.right };
    }));
    assert.equal(slots.length,4);
    for(const slot of slots) assert.ok(slot.art>=38 && slot.name>=17.4 && slot.nameBesideArt && slot.fits, JSON.stringify(slot));
    const inventorySizes=await gear.locator('[data-gear-select] strong').evaluateAll(labels => labels.map(el => parseFloat(getComputedStyle(el).fontSize)));
    assert.ok(inventorySizes.every(size => size >= 17.7));
    const compare = gear.locator('[data-compare-gear]');
    await press(compare);
    const popup = gear.locator('[data-gear-loadouts]');
    assert.ok(await popup.evaluate(el => el.matches(':modal') && el.scrollWidth <= el.clientWidth));
    if (evidence) await page.screenshot({ path: evidence + '/gear-' + viewport.width + '.png' });
    assert.match(await gear.locator('[data-gear-active-bait]').textContent(),/Waxworm bait/);
    assert.doesNotMatch(await gear.locator('[data-gear-active-bait]').textContent(),/Hot dog/);
    assert.match(await gear.locator('[data-gear-next-bait]').textContent(),/Waxworm bait.*Hot dog/);
    await page.keyboard.press('Escape');
    assert.ok(await compare.evaluate(el => el === document.activeElement));
    const tile=id=>gear.locator(`[data-gear-select="${id}"]`);
    assert.match(await tile('octopus-hook').textContent(), /Octopus hook/);
    assert.doesNotMatch(await tile('octopus-hook').textContent(), /minnow/i);
    if(evidence)await page.screenshot({path:`${evidence}/inventory-${viewport.width}x${viewport.height}.png`});
    await tile('waxworm-bait').focus();
    await page.keyboard.press('End');
    assert.equal(await tile('starter-license').evaluate(el=>el===document.activeElement),true,'End reaches the final inventory tile');
    await page.keyboard.press('Home');
    assert.equal(await grid.locator('[data-gear-select]').first().evaluate(el=>el===document.activeElement),true,'Home returns to the first inventory tile');
    await press(tile('live-minnow'));
    assert.match(await gear.locator('[data-gear-inspector]').textContent(), /Hot dog.*250 ms/s);
    assert.match(await tile('live-minnow').locator('img').getAttribute('src'), /hotdog\.webp$/);
    assert.match(await gear.locator('[data-gear-inspector]').textContent(),/Equipped/);
    if(viewport.width<600) await press(gear.locator('[data-gear-grid-back]'));
    await tile('starter-license').scrollIntoViewIfNeeded();
    const scroll=gear.locator('[data-gear-content]');
    const offset=await scroll.evaluate(el=>el.scrollTop);
    await press(tile('starter-license'));
    if(viewport.width<600){
      await press(gear.locator('[data-gear-grid-back]'));
      assert.equal(await scroll.evaluate(el=>el.scrollTop),offset);
      assert.equal(await tile('starter-license').evaluate(el=>el===document.activeElement),true);
    }
    await press(tile('stronger-line'));
    const selected=gear.locator('[data-gear-inspector]');
    await press(selected.locator('[data-item-details]'));
    const details=page.locator('.fishing-item-details');
    await details.waitFor();
    await closeDialog(details, details.getByRole('button', {name:'Back to item'}));
    await selected.locator('[data-item-details]:focus').waitFor();
    await press(selected.locator('[data-shop-action="equip"]'));
    await gear.locator('[data-gear-message]').filter({hasText:/equipped for the next Campaign outing/}).waitFor().catch(async error=>{ console.error(viewport, await gear.locator('[data-gear-message]').textContent()); if(evidence)await page.screenshot({path:`${evidence}/failure-${viewport.width}.png`}); throw error; });
    assert.match(await gear.locator('.fishing-loadout').textContent(),/This outing.*Starter line.*Next Campaign outing.*Stronger line/s);
    const dimensions = await gear.evaluate(el => ({
      sw:el.scrollWidth, cw:el.clientWidth, sh:el.scrollHeight, ch:el.clientHeight,
      innerHeight:el.querySelector('[data-gear-content]').clientHeight,
      innerOverflow:getComputedStyle(el.querySelector('[data-gear-content]')).overflowY,
    }));
    assert.ok(dimensions.sw<=dimensions.cw+1 && dimensions.sh<=dimensions.ch+1, JSON.stringify({viewport, ...dimensions}));
    for (const control of [gear.locator('[data-action="back"]'), selected.locator('[data-item-details]')]) {
      await control.scrollIntoViewIfNeeded();
      const b=await control.boundingBox();
      assert.ok(b.y>=0&&b.y+b.height<=viewport.height,'return and detail actions stay reachable');
    }
    if (viewport.width===720) {
      await press(tile('live-minnow'));
      await page.setViewportSize({width:320,height:568});
      await selected.locator('[data-gear-title]:focus').waitFor();
      await page.setViewportSize(viewport);
      await selected.locator('[data-gear-title]:focus').waitFor();
    }
    if (viewport.width===320) {
      await press(gear.locator('[data-gear-grid-back]'));
      await page.evaluate(() => { document.documentElement.style.fontSize='200%'; });
      await scroll.evaluate(el => { el.scrollTop=0; });
      assert.equal(await scroll.evaluate(el => el.scrollWidth <= el.clientWidth+1),true, 'gear reflows at 200% root text size');
      const longName=tile('finesse-hook').locator('strong');
      await longName.scrollIntoViewIfNeeded();
      assert.equal(await longName.evaluate(el => el.scrollWidth <= el.clientWidth+1),true, 'the long name wraps inside the tile');
      await page.evaluate(() => { document.documentElement.style.fontSize=''; });
    }
    if(evidence)await page.screenshot({path:`${evidence}/gear-${viewport.width}x${viewport.height}.png`});
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
console.log('Gear grid: active/next gear and bait, phone scroll/focus, Details and Equip passed at three sizes.');
