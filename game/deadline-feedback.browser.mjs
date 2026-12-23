import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
async function shot(page, name) {
  if (!evidence) return;
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/${name}.png` });
}
const saved = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());

async function deadline(browser, viewport, mobile) {
  const q = await practicePage(browser, { mobile, viewport });
  const { page, tray, tick } = q;
  try {
    if (viewport.width === 568) await page.evaluate(async () => {
      const { loadProfile, applyProfile } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
    });
    await q.enter('Campaign');
    const outing = tray.locator('[data-outing-time]');
    await outing.filter({ hasText: /Outing 20:00/ }).waitFor();
    assert.equal(await tray.getByRole('timer').isVisible(), false, 'scouting does not start a search timer');
    assert.equal((await saved(page)).day.attempts?.length ?? 0, 0);
    // The drilling fixture uses keyboard strokes. Restore the actual input mode
    // through a harmless on-screen tackle selection before checking its hint.
    if (mobile) await q.press(tray.getByRole('button', { name: 'Jig', exact: true }));
    assert.match(await tray.getByRole('status').textContent(), mobile ? /drag down or tap lower lure/i : /down arrow/i,
      'the surfaced rig gives instructions for the active input');
    await tick(10000);
    assert.match(await outing.innerText(), /Outing 19:5[01]/, 'outing time advances before the first Jig');
    await q.press(tray.getByRole('button', { name: 'Menu', exact: true }));
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    await pause.waitFor();
    const paused = await outing.innerText();
    await tick(5000);
    assert.equal(await outing.innerText(), paused, 'pause holds the outing time');
    await q.closeDialog(pause, pause.getByRole('button', { name: 'Resume fishing', exact: true }));
    await tick(2000);
    assert.notEqual(await outing.innerText(), paused, 'the outing clock resumes');
    if (mobile) await q.press(q.action);
    else await page.keyboard.press('ArrowDown');
    await tick(500);
    if (mobile) await q.press(q.action);
    else await page.keyboard.press('j');
    await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts?.length === 1);
    assert.match(await tray.getByRole('timer').innerText(), /Search ends in 30s/);
    assert.match(await outing.innerText(), /Outing 19:4[78]/);
    await shot(page, `ordinary-${viewport.width}`);
  } finally { await page.close(); }
  const n = await practicePage(browser, { mobile, viewport });
  try {
    if (viewport.width === 568) await n.page.evaluate(async () => {
      const { loadProfile, applyProfile } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
    });
    await n.enter('Campaign');
    await n.page.clock.fastForward(19 * 60 * 1000 + 45000);
    if (mobile) await n.press(n.action);
    else await n.page.keyboard.press('ArrowDown');
    await n.tick(500);
    const outing = n.tray.locator('[data-outing-time]');
    assert.match(await outing.innerText(), /Outing 0:1[45]/);
    if (mobile) await n.press(n.action);
    else await n.page.keyboard.press('j');
    await n.page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts?.length === 1);
    if (mobile) await n.press(n.action);
    else await n.page.keyboard.press('j');
    const timer = await n.tray.getByRole('timer').innerText();
    assert.match(timer, /1 attempt used/);
    assert.match(timer, /Search ends in 1[45]s/);
    assert.equal((await saved(n.page)).day.attempts.length, 1);
    const primary = await n.action.boundingBox();
    assert.ok(primary && primary.x >= 0 && primary.y >= 0 && primary.x + primary.width <= viewport.width && primary.y + primary.height <= viewport.height,
      'the primary action remains entirely within the viewport');
    for (const label of await n.tray.locator('.fishing-lures button:visible > span').all()) {
      assert.ok(await label.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'lure labels fit their controls');
    }
    await shot(n.page, `near-${viewport.width}`);
    await n.page.clock.fastForward(20000);
    assert.match(await n.tray.getByRole('status').innerText(), /outing time ran out/i);
    assert.deepEqual(n.errors, []);
  } finally { await n.page.close(); }
  console.log(`PASS: effective deadline ${viewport.width}x${viewport.height}`);
}

async function departure(browser, species, lure, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1200, height: 800 };
  const q = await practicePage(browser, { mobile, viewport });
  const { page, tray, press, tick } = q;
  try {
    await page.evaluate(async species => {
      const { applyProfile, loadProfile } = await import('./game/profile.mjs');
      let p = await loadProfile();
      await applyProfile({ type: 'buy', id: 'starter-license', revision: p.revision });
      let r = await applyProfile({ type: 'begin-day' });
      r = await applyProfile({ type: 'open-hole', dayId: r.profile.day.id, cellId: 'A3' });
      p = r.profile;
      p.day.rosters.A3 = [{ key: `A3:0:${species}`, speciesId: species, lane: 0, sizeRoll: .4, colorRoll: 0 }];
      await new Promise((resolve, reject) => {
        const open = indexedDB.open('fwbp-campaign', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result, tx = db.transaction('profile', 'readwrite');
          tx.objectStore('profile').put(p, 'campaign');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, species);
    await q.enter('Campaign', 'A3');
    if (lure === 'spoon') await press(tray.locator('[data-lure="spoon"]'), 'Enter');
    await q.findFish({ species });
    const jigs = species === 'perch' ? 3 : 2;
    for (let n = 0; n < jigs; n++) {
      await press(tray.locator('.fishing-action'), 'Enter');
      await tick(n === jigs - 1 ? 16 : 400);
    }
    const fleeing = page.locator('.fishing-swimmer[data-swim="flee"]');
    const visible = await fleeing.count() ? await fleeing.first().evaluate(el => {
      const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x = r.left + r.width / 2;
      return x >= 0 && x < innerWidth && y >= 0 && y < document.querySelector('.fishing-tray').getBoundingClientRect().top;
    }) : false;
    if (visible) assert.match(await tray.getByRole('status').innerText(), /fish spooked and swam off/i);
    else assert.match(await tray.getByRole('status').innerText(), /hole is quiet.*another spot/i, 'an unseen departure is not disclosed');
    assert.equal((await saved(page)).day.attempts.length, 1);
    await shot(page, `flee-${species}-${mobile ? 'phone' : 'desktop'}`);
    if (visible && species === 'muskie' && mobile) {
      const dialogue = tray.locator('.fishing-dialogue');
      const previous = await dialogue.getAttribute('style');
      await dialogue.evaluate(el => { el.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'; });
      await tick(32);
      assert.match(await tray.getByRole('status').innerText(), /hole is quiet.*another spot/i,
        'a fleeing fish behind the dialogue is not disclosed');
      await dialogue.evaluate((el, style) => style === null ? el.removeAttribute('style') : el.setAttribute('style', style), previous);
    }
    await tick(3000);
    assert.match(await tray.getByRole('status').innerText(), /hole is quiet.*another spot/i);
    assert.equal(await tray.locator('.fishing-action').innerText(), 'Move hole', 'quiet water offers the next action after the fish leaves');
    assert.deepEqual(q.errors, []);
    return visible;
  } finally { await page.close(); }
}
await withBrowser(async browser => {
  for (const [viewport, mobile] of [[{width:1200,height:800}, false], [{width:320,height:720}, true], [{width:320,height:568}, true], [{width:568,height:320}, true], [{width:720,height:320}, true]]) await deadline(browser, viewport, mobile);
  const solo = await practicePage(browser);
  await solo.enter('Practice');
  assert.equal(await solo.tray.locator('[data-outing-time]').isVisible(), false, 'Solo does not show a Campaign outing clock');
  await solo.page.close();
  const observations = [];
  for (const [species, lure, mobile] of [['perch','spoon',false], ['muskie','jig',false], ['perch','spoon',true], ['muskie','jig',true]]) {
    const visible = await departure(browser, species, lure, mobile);
    observations.push({ species, mobile, visible });
  }
  assert.ok(observations.some(item => item.species === 'perch' && item.visible), 'exercise a visible common departure');
  assert.ok(observations.some(item => item.species === 'muskie' && item.visible), 'exercise a visible rare departure');
  console.log('PASS: departure visibility', observations);
});
