import { practicePage, withBrowser } from './browser-qa.mjs';
import { join } from 'node:path';
const out = process.env.SHOTS;
const localOnly = async page => {
 await page.routeWebSocket('**/*', socket => socket.close());
 await page.route('**/*', route => {
  const u = new URL(route.request().url());
  if (u.origin === 'http://127.0.0.1:18835' && route.request().method() === 'GET' && !/counter|analytics|^\/(api|functions)\//i.test(u.pathname)) return route.continue();
  return route.abort();
 });
};
async function setup(browser, version) {
  process.env.FISHING_QA_URL = `http://127.0.0.1:18835/${version}/`;
  const context = await browser.newContext({ serviceWorkers: 'block' });
  return practicePage(context, { viewport: { width: 1280, height: 720 }, configure: localOnly });
}
await withBrowser(async browser => {
  {
    const q = await setup(browser, 'v102');
    const {page, press} = q;
    await q.openGame();
    await press(page.getByRole('button', {name:'Campaign', exact:true}), 'Enter');
    const map = page.locator('.fishing-map[open]'); await map.waitFor();
    await press(map.locator('[data-map-start]'), 'Enter');
    await page.locator('#campaign-start[open]').waitFor();
    await page.screenshot({path:join(out, 'v102-start.png')});
    await page.keyboard.press('Escape');
    await press(map.locator('[data-layer-toggle]'), 'Enter');
    await map.locator('#map-layers[open]').waitFor();
    await page.screenshot({path:join(out, 'v102-key.png')});
    await page.keyboard.press('Escape');
    await press(map.locator('[data-map-cell="A3"]'), 'Enter');
    await map.locator('[data-map-water-choice]').waitFor();
    await page.screenshot({path:join(out, 'v102-notes.png')});
    await page.close(); console.log('captured v102 start menu');
  }
  {
    const q = await setup(browser, 'v104');
    const {page, press, tray} = q;
    await q.enter('Practice');
    await press(tray.locator('[data-exit]'), 'Enter');
    await page.getByRole('button', {name:'Restore lake'}).waitFor();
    await page.screenshot({path:join(out, 'v104-restore.png')});
    await page.close(); console.log('captured v104 restore menu');
  }
  {
    const q = await setup(browser, 'v103');
    const {page, press} = q;
    await page.evaluate(async () => {
      const {applyProfile, loadProfile} = await import('./game/profile.mjs');
      const profile = await loadProfile();
      await applyProfile({type:'buy', id:'starter-license', revision:profile.revision});
    });
    await q.openGame();
    await press(page.getByRole('button', {name:'Campaign', exact:true}), 'Enter');
    const map = page.locator('.fishing-map[open]'); await map.waitFor();
    await press(map.locator('[data-map-cell="A3"]'), 'Enter');
    await page.evaluate(() => { Math.random = () => .6; });
    await map.locator('[data-map-drill]').press('Enter');
    await press(map.locator('[data-ride-go]'), 'Enter');
    const trip = page.getByRole('dialog', {name:'Crossing the ice'}); await trip.waitFor();
    await press(trip.getByRole('button', {name:'Steer right'}), 'Enter');
    for (let i=0; i<800 && !(await trip.locator('[data-encounter]').isVisible()); i++) {
      await page.clock.runFor(100);
      if (await trip.locator('[data-recovery-pull]').isVisible()) {
        for(let n=0;n<6;n++) { await press(trip.locator('[data-recovery-pull]'), 'Enter'); await page.clock.runFor(500); }
        await page.clock.runFor(1000); await press(trip.getByRole('button',{name:'Steer right'}),'Enter');
      }
    }
    await trip.locator('[data-encounter-title]').filter({hasText:'Grant'}).waitFor();
    await trip.locator('[data-encounter-portrait]:not([data-loading])').waitFor();
    await trip.locator('[data-encounter-portrait]').evaluate(img => img.decode());
    await page.screenshot({path:join(out, 'v103-grant.png')});
    await page.close(); console.log('captured v103 Grant');
  }
});
