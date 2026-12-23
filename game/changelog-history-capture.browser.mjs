import {practicePage,withBrowser} from './browser-qa.mjs';
import {join} from 'node:path';
const out=process.env.SHOTS;
await withBrowser(async browser=>{
 let failures = 0;
 for(const version of ['v53','v66','v78','v95','v99','v101']) {
  process.env.FISHING_QA_URL=`http://127.0.0.1:18835/${version}/`;
  const ctx=await browser.newContext({serviceWorkers:'block',hasTouch:version==='v99'});
  let q;
  try {
   q=await practicePage(ctx,{viewport:{width:1280,height:720},configure:async page=>{
    await page.routeWebSocket('**/*',s=>s.close());
    await page.route('**/*',r=>{let u=new URL(r.request().url());return u.origin==='http://127.0.0.1:18835'&&r.request().method()==='GET'&&!/counter|analytics|^\/(api|functions)\//i.test(u.pathname)?r.continue():r.abort()});
   }});
   const {page,press}=q;
   if(version==='v53') {await q.openGame(); await press(page.getByRole('button',{name:'Tutorial',exact:true}),'Enter'); await press(page.getByRole('button',{name:'Practice',exact:true}),'Enter'); await q.tray.locator('[data-exit]:enabled').waitFor();}
   if(version==='v66') {await q.openGame(); await press(page.getByRole('button',{name:'Tackle shop',exact:true}),'Enter'); await press(page.getByRole('button',{name:'Augers',exact:true}),'Enter');await press(page.locator('[data-shop-select="cordless-auger"]'),'Enter');}
   if(version==='v78') {
    await page.evaluate(async()=>{let {loadProfile}=await import('./game/profile.mjs');let p=await loadProfile(); p.owned=[...p.owned,'starter-license'];p.day={id:'capture',allowance:2,opened:[],rosters:{},guest:{cellId:'B1',speciesId:'walleye'}};await new Promise((resolve,reject)=>{let r=indexedDB.open('fwbp-campaign',1);r.onsuccess=()=>{let db=r.result,tx=db.transaction('profile','readwrite');tx.objectStore('profile').put(p,'campaign');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)}})});
    await q.openGame(); await press(page.getByRole('button',{name:'Campaign',exact:true}),'Enter'); const map=page.locator('.fishing-map[open]');await map.waitFor();await press(map.locator('[data-map-cell][data-guest]'),'Enter');await page.locator('.fishing-guest-card[open]').waitFor();}

   if(version==='v99') {await q.enter('Tutorial with Bryan');await page.touchscreen.tap(640,400);await page.clock.runFor(500); if(await q.tray.getAttribute('data-tutorial')===null) throw Error('Tutorial ended');}
   if(version==='v95'||version==='v101') {
    await page.evaluate(async()=>{let {applyProfile,loadProfile}=await import('./game/profile.mjs');let p=await loadProfile();await applyProfile({type:'buy',id:'starter-license',revision:p.revision})});
    await q.openGame();await press(page.getByRole('button',{name:'Campaign',exact:true}),'Enter');
    const map=page.locator('.fishing-map[open]');await map.waitFor();await press(map.locator('[data-map-cell="A3"]'),'Enter');
    await map.locator('[data-map-drill]').press('Enter');
    if(await map.locator('[data-ride-go]').isVisible()) await press(map.locator('[data-ride-go]'),'Enter');
    const trip=page.locator('.ice-travel[open]');await trip.waitFor();
    if(version==='v95') {for(let i=0;i<400&&!await trip.locator('[data-recovery-pull]').isVisible();i++) await page.clock.runFor(100);await trip.locator('[data-recovery-pull]').waitFor();}
    else {for(let i=0;i<150&&Number(await trip.getByRole('progressbar').getAttribute('value'))<10;i++){await page.clock.runFor(100); await page.waitForTimeout(25)} }
   }
   await page.screenshot({path:join(out,version+'.png')});console.log('PASS',version);
  } catch(e) { failures++; console.log('FAIL',version,e.message); if(q) {console.log('dialogs',await q.page.locator('dialog[open]').allTextContents());await q.page.screenshot({path:join(out,version+'-failed.png')});} }
  await ctx.close();
 }
 if (failures) throw new Error(`${failures} history capture(s) failed`);
});
