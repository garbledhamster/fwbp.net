import { join } from 'node:path';
import assert from 'node:assert/strict';
import { endMapDay, packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';
const out = process.env.SHOTS;
if (!out) throw Error('Set SHOTS to an existing folder');
process.env.FISHING_QA_URL = 'http://127.0.0.1:18835/';
async function setup(browser, options = {}) {
  const context = await browser.newContext({viewport:{width:1280,height:720},serviceWorkers:'block'});
  const guard = route => { const u = new URL(route.request().url()); return u.origin === 'http://127.0.0.1:18835' && route.request().method() === 'GET' && !/counter|analytics|^\/(api|functions)\//i.test(u.pathname) ? route.continue() : route.abort(); };
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', guard);
  const q = await practicePage(context, {...options,viewport:{width:1280,height:720},configure:async page=>{await page.routeWebSocket('**/*',socket=>socket.close());await page.route('**/*',guard);}});
  return {...q,context};
}
await withBrowser(async browser => {
  {
    const q=await setup(browser), {page,tray,context}=q;
    await q.enter('Campaign'); await q.tick(10000); await page.keyboard.press('ArrowDown');
    await q.tick(500); await page.keyboard.press('j');
    await tray.getByRole('timer').filter({hasText:/Search ends in/}).waitFor();
    await page.screenshot({path:join(out,'preview-timer.png')});await context.close();
  }
  {
    const q=await setup(browser), {page,press,context}=q;
    await q.openGame(); await press(page.getByRole('button',{name:'Tutorial',exact:true}),'Enter');
    const menu=page.getByRole('dialog',{name:'Tutorial',exact:true});
    await press(menu.getByRole('button',{name:'Practice',exact:true}),'Enter');
    await page.getByRole('dialog',{name:'Choose a fish'}).waitFor();
    await page.screenshot({path:join(out,'preview-practice.png')}); await context.close();
  }
  {
    const q=await setup(browser,{autoFinishTravel:false}), {page,press,context}=q;
    await page.evaluate(async()=>{const {loadProfile,applyProfile}=await import('./game/profile.mjs');const p=await loadProfile();await applyProfile({type:'buy',id:'starter-license',revision:p.revision});});
    await q.openGame();await press(page.getByRole('button',{name:'Campaign',exact:true}),'Enter');
    const map=page.locator('.fishing-map[open]');await map.waitFor();await press(map.locator('[data-map-cell="A3"]'),'Enter');await press(map.locator('[data-map-drill]'),'Enter');
    const trip=page.getByRole('dialog',{name:'Crossing the ice'});await trip.waitFor();await page.clock.runFor(6000);
    await page.screenshot({path:join(out,'preview-crossing.png')});await context.close();
  }
  {
    const q=await setup(browser), {page,press,context}=q;
    const cmd=input=>page.evaluate(async input=>{const {applyProfile,loadProfile}=await import('./game/profile.mjs');return input?applyProfile(input):loadProfile()},input);
    let p=await cmd({type:'begin-day'});await cmd({type:'buy',id:'starter-license',revision:p.profile.revision});p=await cmd();
    const holes=await page.evaluate(async dayId=>{const {applyProfile}=await import('./game/profile.mjs');const old=Math.random;Math.random=()=>.72;try{return await applyProfile({type:'open-hole',dayId,cellId:'A3'})}finally{Math.random=old}},p.day.id);
    const fish=holes.profile.day.rosters.A3.find(f=>f.speciesId==='pike');assert.ok(fish,'controlled roster must contain a pike');
    const award=await cmd({type:'award',key:'preview-pike:0',mode:'campaign',outcome:'landed',dayId:p.day.id,cellId:'A3',fishKey:fish.key,speciesId:'pike',catch:{speciesId:'pike',length:25,age:4,offense:8,quality:1,points:35,grade:'Standard',line:{id:'starter-line',name:'Starter line'},hook:{id:'starter-hook',name:'Standard hooks'}}});assert.equal(award.status,'awarded');
    await q.openGame();await press(page.getByRole('button',{name:'Campaign',exact:true}),'Enter');const map=page.getByRole('dialog',{name:/Campaign.*Mille Lacs/});await endMapDay(map,press);await packStarterGear(page,press);
    const recap=page.getByRole('dialog',{name:'Day Recap'});await recap.waitFor();await q.tick(1200);await recap.getByText('Northern pike',{exact:true}).first().waitFor();
    await page.screenshot({path:join(out,'preview-recap.png')});await context.close();
  }
});
