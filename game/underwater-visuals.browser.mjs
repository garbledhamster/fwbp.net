import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;

async function begin(q, mode, spot) {
  if (new URL(q.page.url()).searchParams.get('play') === '1') {
    await q.startGame();
    await q.chooseMode(mode, spot);
  } else await q.enter(mode, spot);
}

async function checkScenery(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 };
  const q = await practicePage(browser, { mobile, viewport });
  const { page, tray, button, press, closeDialog, tick } = q;
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const capture = async label => {
    if (evidence) await page.screenshot({ path: join(evidence, `basin-${mobile ? 'phone' : 'desktop'}-${label}.png`) });
  };
  try {
    await begin(q, 'Campaign', 'D2');
    const scene = page.locator('.fishing-scenery[data-habitat="basin"]');
    await scene.evaluate(async el => {
      const art = getComputedStyle(el, '::before').backgroundImage;
      const image = new Image();
      image.src = art.match(/^url\("?(.*?)"?\)$/)[1];
      await image.decode();
    });
    const inspect = () => scene.evaluate(el => {
      const before = getComputedStyle(el, '::before');
      const after = getComputedStyle(el, '::after');
      const line = document.querySelector('.fishing-line-path');
      const rim = line.getPointAtLength(0).matrixTransform(line.getScreenCTM());
      const trayTop = document.querySelector('.fishing-tray').getBoundingClientRect().top;
      return {
        shore: before.backgroundSize, floor: after.backgroundSize,
        floorTop: parseFloat(after.top), trayTop,
        aligned: Math.hypot(rim.x - parseFloat(el.style.getPropertyValue('--rim-x')),
          rim.y - parseFloat(el.style.getPropertyValue('--rim-y'))) < 1,
      };
    });
    const surface = await inspect();
    assert.ok(surface.aligned && surface.shore.endsWith(' auto') && surface.floor.endsWith(' auto'));
    await capture('surface');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
    await tick(800);
    const mid = await inspect();
    assert.deepEqual([mid.shore, mid.floor], [surface.shore, surface.floor]);
    await capture('midwater');

    const fish = page.locator('.fishing-background-fish:visible').first();
    const dates = await fish.evaluate(el => {
      const travel = el.getAnimations()[0];
      const turn = el.querySelector('svg').getAnimations()[0];
      const at = phase => {
        for (const animation of [travel, turn]) animation.currentTime = animation.effect.getTiming().duration * phase;
        return [el.getBoundingClientRect().x, new DOMMatrix(getComputedStyle(el.querySelector('svg')).transform).a];
      };
      return [at(.12), at(.34), at(.73)];
    });
    assert.ok(Math.abs(dates[0][0] - dates[1][0]) > 15, 'the fish swims while the camera is still');
    assert.ok(dates[1][1] * dates[2][1] < 0, 'the sprite turns for the return pass');
    await press(button('Menu'));
    assert.equal(await fish.evaluate(el => getComputedStyle(el).animationPlayState), 'paused');
    await closeDialog(page.locator('.fishing-pause'), page.getByRole('button', { name: 'Resume fishing' }));
    assert.equal(await fish.evaluate(el => getComputedStyle(el).animationPlayState), 'running');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await fish.evaluate(el => el.getAnimations().length), 0);

    for (let i = 0; i < 90; i++) await page.keyboard.press('ArrowDown');
    await tick(5000);
    const floor = await inspect();
    assert.ok(floor.aligned && floor.floorTop < floor.trayTop - 90, 'the bed reaches the playable view at the deepest point');
    assert.deepEqual([floor.shore, floor.floor], [surface.shore, surface.floor]);
    await capture('lakebed');
    await q.leave();
    assert.equal(await tray.isHidden(), true);
    assert.deepEqual(q.errors, []);
  } finally {
    await page.close();
  }
}

async function checkRig(browser, loadout) {
  const q = await practicePage(browser, { configure: async page => {
    // Keep the required loader importable; fail only when the Canvas mounts.
    if (loadout.fallback) await page.route('**/game/campaign-scene.mjs*', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'export function mountCampaignScene() { window.__rigMountAttempts = (window.__rigMountAttempts || 0) + 1; throw new Error("Fixture canvas unavailable"); }',
    }));
  } });
  const { page, tray, press } = q;
  const line = page.locator('.fishing-line');
  const rig = line.locator('.fishing-line-rig');
  const art = rig.locator('[data-rig-art]');
  const lures = tray.getByRole('group', { name: 'Lures' });
  const captureRig = async lure => {
    if (!evidence) return;
    const origin = await rig.evaluate(el => {
      const { x, y } = new DOMPoint().matrixTransform(el.getScreenCTM());
      return { x: Math.round(x), y: Math.round(y) };
    });
    await page.screenshot({
      path: join(evidence, `rig-${loadout.hook}-${lure}.png`),
      clip: { x: origin.x - 49, y: origin.y - 48, width: 115, height: 96 },
    });
  };
  try {
    await page.evaluate(async ({ line, hook, baits }) => {
      // Seed an existing save, then start the outing through the public UI.
      const { loadProfile } = await import('./game/profile.mjs');
      const fresh = await loadProfile();
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('fwbp-campaign', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('profile', 'readwrite');
          transaction.objectStore('profile').put({
            ...fresh, owned: [...new Set([...fresh.owned, 'starter-license', line, hook, ...baits])],
            equipped: { line, hook },
          }, 'campaign');
          transaction.onabort = () => reject(transaction.error);
          transaction.oncomplete = () => { db.close(); resolve(); };
        };
      });
    }, loadout);
    await begin(q, 'Campaign', 'D2');
    await line.waitFor();
    assert.equal(await line.getAttribute('data-line-tier'), loadout.line);
    const stroke = await line.locator('.fishing-line-path').evaluate(el => getComputedStyle(el).stroke);
    assert.equal(stroke, loadout.stroke);
    if (loadout.fallback) {
      assert.ok(await page.evaluate(() => window.__rigMountAttempts > 0), 'the scene mount stub was called');
      assert.equal(await page.locator('.campaign-scene[data-ready]').count(), 0, 'no canvas scene mounted');
      assert.equal(await line.locator('.fishing-line-path').evaluate(el => getComputedStyle(el).opacity), '1');
    } else await page.locator('.campaign-scene[data-ready]').waitFor();

    assert.equal(await rig.getAttribute('data-hook'), loadout.hook === 'octopus-hook' ? 'starter-hook' : loadout.hook);
    const waxworm = rig.locator('[data-rig-waxworm]');
    assert.equal(await waxworm.isVisible(), loadout.baits.includes('waxworm-bait'));
    assert.match(await art.getAttribute('href'), loadout.jig);
    await captureRig('jig');
    const hotDog = loadout.baits.includes('live-minnow');
    await press(lures.getByRole('button', { name: hotDog ? 'Hot dog' : 'Minnow', exact: true }));
    if (hotDog) assert.match(await art.getAttribute('href'), /hotdog\.webp$/);
    assert.equal(await rig.locator('[data-rig-minnow]').isHidden(), hotDog);
    assert.equal(await waxworm.isHidden(), true);
    await captureRig(hotDog ? 'hotdog' : 'minnow');
    await press(lures.getByRole('button', { name: 'Spoon', exact: true }));
    assert.match(await art.getAttribute('href'), /spoon\.webp$/);
    assert.equal(await rig.locator('[data-rig-minnow]').isHidden(), true);
    assert.deepEqual(q.errors, []);
  } finally {
    await page.close();
  }
}

await withBrowser(async browser => {
  for (const mobile of [false, true]) await checkScenery(browser, mobile);
  for (const loadout of [
    { line: 'starter-line', hook: 'starter-hook', baits: [], jig: /jig\.webp$/, stroke: 'rgb(255, 237, 189)' },
    { line: 'stronger-line', hook: 'finesse-hook', baits: ['waxworm-bait'], jig: /finesse-hook\.webp$/, stroke: 'rgb(198, 236, 170)', fallback: true },
    { line: 'stronger-line', hook: 'octopus-hook', baits: ['live-minnow'], jig: /jig\.webp$/, stroke: 'rgb(198, 236, 170)' },
    { line: 'pro-line', hook: 'pro-hook', baits: ['waxworm-bait', 'live-minnow'], jig: /pro-hook\.webp$/, stroke: 'rgb(165, 230, 255)' },
  ]) await checkRig(browser, loadout);
});
console.log('PASS: proportional depth plates, ambient fish motion and pause, and each equipped rig through Campaign');
