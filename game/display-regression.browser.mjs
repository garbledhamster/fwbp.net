import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
const capture = (page, name) => evidence && page.screenshot({ path: join(evidence, `display-${name}.png`) });

async function seedPike(page) {
  await page.evaluate(async () => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    const initial = await loadProfile();
    await applyProfile({ type: 'buy', id: 'starter-license', revision: initial.revision });
    const { profile } = await applyProfile({ type: 'begin-day' });
    const { profile: opened } = await applyProfile({ type: 'open-hole', dayId: profile.day.id, cellId: 'A3' });
    opened.day.rosters.A3 = [{ key: 'A3:0:0', lane: 0, speciesId: 'pike', sizeRoll: .9, colorRoll: .1 }];
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('fwbp-campaign', 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(opened, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  });
}

async function checkView(page, height, stage) {
  const geometry = await page.evaluate(() => {
    const rect = selector => {
      const el = document.querySelector(selector);
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const point = new DOMPoint(0, 0).matrixTransform(document.querySelector('.fishing-line-rig').getScreenCTM());
    const target = rect('.fishing-target');
    return {
      point: { x: point.x, y: point.y }, target,
      hud: [rect('.fishing-location'), rect('.fishing-utilities'), rect('.fishing-angler-meter')].filter(Boolean),
      dialogue: rect('.fishing-dialogue'), rack: rect('.fishing-tray-inner'),
      countdown: rect('.fishing-countdown'),
    };
  });
  const covered = (point, rect) => point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
  const obstacles = [...geometry.hud, geometry.dialogue, geometry.rack];
  assert.ok(obstacles.every(rect => !covered(geometry.point, rect)), `${height} ${stage}: lure remains in view: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.hud.every(rect => rect.bottom <= geometry.dialogue.top + 1), `${height} ${stage}: HUD and dialogue do not overlap`);
  assert.ok(geometry.dialogue.bottom <= geometry.rack.top + 1, `${height} ${stage}: dialogue and rack do not overlap`);
  if (stage === 'fight') {
    const fish = geometry.target;
    const center = { x: (fish.left + fish.right) / 2, y: (fish.top + fish.bottom) / 2 };
    assert.ok(obstacles.every(rect => !covered(center, rect)), `${height}: hooked fish remains in view`);
  }
  await capture(page, `${height}-${stage}`);
}

async function runCase(browser, { height = 720, variant = 'natural' } = {}) {
  const context = await browser.newContext({ viewport: { width: 320, height }, reducedMotion: variant === 'reduced' ? 'reduce' : 'no-preference' });
  const q = await practicePage(context, { viewport: { width: 320, height } });
  const { page, press, enter, tick, findFish, waitForBite } = q;
  const artRequests = [];
  page.on('request', request => { if (request.url().includes('/catch-showcase/')) artRequests.push(request.url()); });
  if (variant === 'unavailable') await page.route('**/assets/fishing/catch-showcase/**', route => route.abort());
  try {
    await seedPike(page);
    await enter('Campaign', 'A3');
    await page.locator('html').evaluate(el => { el.style.fontSize = '200%'; });
    await tick(500);
    await checkView(page, height, 'rest');
    await press(q.tray.getByRole('button', { name: 'Spoon', exact: true }));
    await findFish({ species: 'pike' });
    await tick(500);
    await checkView(page, height, 'lowered');
    let bite = false;
    for (let attempt = 0; attempt < 8 && !bite; attempt++) {
      await findFish({ species: 'pike' });
      await page.keyboard.press('j');
      await tick(100);
      await checkView(page, height, 'jig');
      try { await waitForBite(); bite = true; } catch { await tick(1600); }
    }
    assert.ok(bite, 'pike bites');
    await tick(700);
    await page.keyboard.press('r');
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    await tick(250);
    await checkView(page, height, 'fight');
    const priorArt = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => entry.name.includes('/catch-showcase/')).map(entry => entry.name));
    assert.deepEqual(priorArt, [], 'receipt art is not requested at boot or during the fight');
    assert.deepEqual(artRequests, [], 'no receipt art request starts before landing');
    await q.reelToHole({ keyboard: true, keepLandingOpen: true });
    const landing = page.getByRole('dialog', { name: 'Fish landed' });
    const receipt = page.locator('.fishing-catch-popup[open]');
    if (variant !== 'reduced') {
      await landing.waitFor();
      assert.ok(artRequests.some(url => url.endsWith('/mount-phone.png')), 'phone pike art is requested during the lift');
      if (variant === 'skip' || variant === 'unavailable') {
        await press(landing.getByRole('button', { name: 'Skip to catch' }));
      } else await tick(1500);
    }
    await receipt.waitFor();
    assert.match(await receipt.innerText(), /northern pike/i);
    const profile = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    assert.equal(Object.keys(profile.landedFish).length, 1, 'exactly one fish is saved');
    assert.equal(Object.keys(profile.awards).length, 1, 'exactly one award is recorded');
    assert.deepEqual(q.errors, []);
    console.log(`PASS enlarged ${height} ${variant}: fishing view, receipt and one award`);
  } finally {
    await page.close();
    await context.close();
  }
}

await withBrowser(async browser => {
  for (const config of [{ height: 720 }, { height: 568 }, { variant: 'skip' }, { variant: 'reduced' }, { variant: 'unavailable' }]) {
    await runCase(browser, config);
  }
});
