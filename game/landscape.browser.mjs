import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

async function fightView(page) {
  return page.evaluate(() => {
    const target = document.querySelector('.fishing-target');
    const fish = target.getBoundingClientRect();
    const facing = target.style.getPropertyValue('--fight-facing');
    const mouthX = facing ? .5 + (7 / 245 - .5) * Number(facing)
      : target.hasAttribute('data-facing-right') ? 238 / 245 : 7 / 245;
    const tray = document.querySelector('.fishing-tray').getBoundingClientRect();
    const rig = document.querySelector('.fishing-line-rig[data-attached]');
    const hook = new DOMPoint().matrixTransform(rig.getScreenCTM());
    return {
      trayTop: tray.top,
      fishTop: fish.top,
      fishBottom: fish.bottom,
      centerGap: Math.hypot(hook.x - innerWidth / 2, hook.y - tray.top / 2),
      gap: Math.hypot(hook.x - fish.left - fish.width * mouthX,
        hook.y - fish.top - fish.height * 42 / 72),
    };
  });
}

async function assertFightHud(page, meter) {
  const feedback = await meter.boundingBox();
  const viewport = page.viewportSize();
  const tray = await page.locator('.fishing-tray').boundingBox();
  const label = `${viewport.width}×${viewport.height}`;
  assert.ok(feedback && feedback.x >= 0 && feedback.x + feedback.width <= viewport.width &&
    feedback.y >= 0 && feedback.y + feedback.height <= tray.y, `reel feedback stays in view at ${label}`);
  for (const locator of [
    page.locator('.fishing-target'), page.locator('.fishing-location'),
    ...await page.locator('.fishing-utilities button:visible').all(),
  ]) {
    const control = await locator.boundingBox();
    assert.ok(feedback.x + feedback.width <= control.x || control.x + control.width <= feedback.x ||
      feedback.y + feedback.height <= control.y || control.y + control.height <= feedback.y,
    `reel feedback must clear the fish, location and top controls at ${label}`);
  }
}

async function checkLandscape(browser, mode) {
  const { leave, page, tray, action, button, status, openGame, press, enter, tick, findFish, waitForBite, selectTackle, errors } =
    await practicePage(browser, { mobile: true });
  await page.evaluate(() => {
    const rolls = [.98, .2, .5, .4, .1];
    let draw = 0;
    Math.random = () => rolls[draw++ % rolls.length];
  });

  const campaign = mode === 'Campaign';
  if (campaign) await page.evaluate(async () => {
    const { applyProfile } = await import('./game/profile.mjs');
    const { createCampaignRoster } = await import('./game/rules.mjs');
    const { default: map } = await import('./game/lake-map-data.mjs');
    const begun = await applyProfile({ type: 'begin-day' });
    if (begun.status !== 'day-started') throw new Error('Unable to prepare isolated day');
    const hole = map.cells.find(cell => cell.id === 'A3');
    let roster;
    for (let n = 0; n < 100 && !roster; n++) {
      const candidate = createCampaignRoster(hole, 0, () => n / 100, 'perch');
      if (candidate.some(fish => fish.speciesId === 'muskie')) roster = candidate;
    }
    if (!roster) throw new Error('No legal Muskie fixture for A3');
    const profile = structuredClone(begun.profile);
    profile.day.questProspect = { cellId: 'A3', roster };
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('fwbp-campaign', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(profile, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  });
  const tapWater = async () => {
    const box = await tray.boundingBox();
    await page.touchscreen.tap(30, box.y * .42);
  };
  const anglerMeter = page.getByRole('meter', { name: 'Reel feedback' });

  await enter(mode, campaign ? 'A3' : 'Muskie');
  await press(button('Spoon'));
  await findFish({ species: 'muskie' });
  await tapWater();
  await waitForBite();
  await tick(700);
  await tapWater();
  await tick(800);
  {
    await anglerMeter.waitFor();
    await assertFightHud(page, anglerMeter);
    if (process.env.FISHING_EVIDENCE_DIR) {
      await mkdir(process.env.FISHING_EVIDENCE_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'portrait-fight.png') });
    }
  }
  const portrait = await fightView(page);
  assert.ok(portrait.fishTop >= 0 && portrait.fishBottom < portrait.trayTop);
  const fightBefore = Number(await anglerMeter.getAttribute('aria-valuenow'));
  assert.ok(fightBefore > 0, 'the live fight has line out before rotation');
  const loosen = button('Loosen');

  await page.setViewportSize({ width: 720, height: 320 });
  for (let frame = 0; frame < 4; frame++) {
    await page.waitForTimeout(32);
    await tick(32);
  }
  const landscape = await fightView(page);
  assert.ok(landscape.fishTop >= 0 && landscape.fishBottom < landscape.trayTop,
    `rotation keeps the fish above the tray: ${JSON.stringify(landscape)}`);
  assert.ok(landscape.trayTop >= 160, `leave at least half of the short screen for water: ${JSON.stringify(landscape)}`);
  assert.ok(landscape.gap < 1, 'the line stays attached across rotation');
  {
    await assertFightHud(page, anglerMeter);
    assert.ok(Number(await anglerMeter.getAttribute('aria-valuenow')) > 0, 'rotation keeps the fight in progress');
    await action.getByText('Reel', { exact: true }).waitFor();
    assert.equal(await loosen.isVisible(), false);
    for (const overlay of [anglerMeter, page.locator('.fishing-dialogue')]) {
      const bounds = await overlay.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 720 && bounds.y >= 0 &&
        bounds.y + bounds.height <= landscape.trayTop, 'the meter and Bryan cue stay inside the water');
      assert.equal(await overlay.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    }
  }
  const touchTargets = [action, button('Menu'), ...['Jig', 'Spoon', 'Minnow'].map(button)];
  for (const control of touchTargets) {
    const bounds = await control.boundingBox();
    assert.ok(bounds?.width >= 44 && bounds.height >= 44 && bounds.y + bounds.height <= 320,
      'the tray retains on-screen touch targets');
  }

  if (process.env.FISHING_EVIDENCE_DIR) {
    await mkdir(process.env.FISHING_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({
      path: join(process.env.FISHING_EVIDENCE_DIR, `landscape-${mode.toLowerCase()}-after.png`),
      animations: 'disabled',
    });
  }

  {
    await page.evaluate(() => { Math.random = () => .95; });
    await tapWater();
    assert.equal(await anglerMeter.getAttribute('data-outcome'), 'reel');
    await tick(180);
    const view = await fightView(page);
    assert.ok(view.centerGap < 1 && view.gap < 1, 'after rotation the camera follows the hook attached to the fish');
  }

  await leave();
  await openGame();
  await press(page.getByRole('button', { name: 'Tackle shop', exact: true }));
  const shop = page.getByRole('dialog', { name: 'Tackle shop' });
  const strongerLine = await selectTackle('stronger-line');
  await strongerLine.getByText('12 lb line. Fish take less line when they run.', { exact: true }).waitFor();
  await press(shop.getByRole('button', { name: 'Back to outings' }));
  await page.getByRole('dialog', { name: 'Choose an outing' }).waitFor();
  assert.equal(await shop.isHidden(), true);
  assert.deepEqual(errors, []);

  await page.close();
  console.log(`PASS: ${mode} fish, hook, controls and shop at 720×320 ${JSON.stringify(landscape)}`);
}

await withBrowser(async browser => {
  for (const mode of ['Campaign', 'Practice']) await checkLandscape(browser, mode);
});
