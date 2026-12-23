import assert from 'node:assert/strict';
import { practicePage, finishDrilling } from './browser-qa.mjs';

const library = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const useWebKit = process.env.CAMP_BROWSER === 'webkit';
const chromiumOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = await (useWebKit ? library.webkit.launch() : library.chromium.launch(chromiumOptions));
const size = useWebKit ? { width: 375, height: 812 } : { width: 1366, height: 768 };
const { page, openGame, press, errors } = await practicePage(browser, { viewport: size, mobile: useWebKit });
const map = page.locator('.fishing-map[open]');
const camp = page.getByRole('dialog', { name: 'Fishing camp' });
const output = process.env.ICE_QA_OUTPUT;
const load = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
const chooseCampaign = async () => {
  await press(page.getByRole('dialog', { name: 'Choose an outing' }).getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  await map.waitFor();
};
const openCamp = async () => {
  await press(map.locator('[data-map-camp]'), 'Enter');
  await camp.waitFor();
};
const action = async (name, message) => {
  await press(camp.getByRole('button', { name }), 'Enter');
  await camp.getByRole('status').filter({ hasText: message }).waitFor();
};
const setSlot = async (name, value, message) => {
  await camp.getByLabel(name, { exact: true }).selectOption(value);
  await page.locator('.ice-camp-picker[open]:not([aria-busy="true"])').waitFor();
  await camp.getByRole('status').filter({ hasText: message }).waitFor();
};
const waitForAssets = async () => {
  const img = camp.locator('[data-camp-preview] img');
  await img.evaluate(image => image.decode());
  assert.ok(await img.evaluate(image => image.naturalWidth > 5));
};
try {
  // Fixture funds and permit. All camp purchases and placements below use actual UI transactions.
  await load();
  await page.evaluate(async () => {
    const open = indexedDB.open('fwbp-campaign', 1);
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('profile', 'readwrite');
        const store = tx.objectStore('profile');
        const get = store.get('campaign');
        get.onsuccess = () => {
          const profile = get.result;
          store.put({ ...profile, coins: 250, owned: [...new Set([...profile.owned, 'starter-license'])] }, 'campaign');
        };
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
  const title = page.locator('.fishing-title[open]');
  if (new URL(process.env.FISHING_QA_URL ?? page.url()).searchParams.get('play') === '1') {
    await page.locator('.fishing-loader[open], .fishing-title[open]').first().waitFor({ timeout: 12000 });
    await page.clock.runFor(12000);
    for (let n = 0; n < 45 && !(await title.count()); n++) {
      await page.clock.runFor(1000);
      await page.waitForTimeout(100);
    }
    await title.waitFor({ timeout: 15000 });
    await press(title.getByRole('button', { name: 'Start Game' }), 'Enter');
  } else {
    await openGame();
  }
  await chooseCampaign();
  await press(map.locator('[data-map-cell="A3"]'), 'Enter');
  await press(map.locator('[data-spot-close]'), 'Enter');
  await openCamp();
  if (output) await page.screenshot({ path: output + '/camp-first-open-phone.png' });
  await press(camp.getByRole('button', { name: 'Preview Tent' }), 'Enter');
  await camp.getByRole('heading', { name: 'Tent preview · Open ice equipped' }).waitFor();
  await waitForAssets();
  const previewLayout = await camp.evaluate(dialog => {
    const preview = dialog.querySelector('.ice-camp-preview').getBoundingClientRect();
    const shops = dialog.querySelector('.ice-camp-shop').getBoundingClientRect();
    const art = dialog.querySelector('[data-camp-preview]').getBoundingClientRect();
    const body = dialog.querySelector('.ice-camp-body').getBoundingClientRect();
    return { stacked: shops.top >= preview.bottom, artVisible: art.top >= body.top && art.bottom <= body.bottom };
  });
  assert.deepEqual(previewLayout, { stacked: useWebKit, artVisible: true }, 'preview art and controls fit their viewport');
  if (output) await page.screenshot({ path: output + '/camp-preview-tent-phone.png' });
  await action(/^Buy Tent/, 'Shelter purchased.');
  await action(/^Equip Tent$/, 'Shelter equipped.');
  await action(/^Buy Perch print/, 'Decoration purchased.');
  await setSlot('Wall', 'perch-print', 'Decoration placed.');
  await action(/^Buy Thermos/, 'Decoration purchased.');
  await setSlot('Shelf', 'thermos', 'Decoration placed.');
  assert.equal(await camp.getByLabel('TV stand').count(), 0);
  await waitForAssets();
  if (output) await camp.locator('[data-camp-preview]').scrollIntoViewIfNeeded();
  if (output) await page.screenshot({ path: output + '/camp-tent-phone.png' });

  await action(/^Buy Ice castle/, 'Shelter purchased.');
  await action(/^Equip Ice castle$/, 'Shelter equipped.');
  await action(/^Buy TV/, 'Decoration purchased.');
  await setSlot('TV stand', 'tv', 'Decoration placed.');
  await setSlot('Shelf', 'thermos', 'Decoration placed.');
  await setSlot('Bench', 'thermos', 'Decoration placed.');
  assert.equal(await camp.getByLabel('Shelf', {exact: true}).inputValue(), '');
  assert.equal(await camp.getByLabel('Bench', {exact: true}).inputValue(), 'thermos');
  const rejected = await page.evaluate(async () => (await import('./game/profile.mjs')).applyProfile({
    type: 'place-decor', itemId: 'tv', slotId: 'wall',
  }));
  assert.equal(rejected.status, 'incompatible-slot');
  await setSlot('Bench', '', 'Decoration removed.');
  await action(/^Equip Tent$/, 'Shelter equipped.');
  assert.equal(await camp.getByLabel('Wall', {exact: true}).inputValue(), 'perch-print');
  assert.equal(await camp.getByLabel('Shelf', {exact: true}).inputValue(), 'thermos');
  await action(/^Equip Ice castle$/, 'Shelter equipped.');
  assert.equal(await camp.getByLabel('TV stand', {exact: true}).inputValue(), 'tv');
  await waitForAssets();
  if (output) await camp.locator('[data-camp-preview]').scrollIntoViewIfNeeded();
  if (output) await page.screenshot({ path: output + '/camp-castle-phone.png' });

  await press(camp.getByRole('button', { name: 'Back to map' }), 'Enter');
  await map.waitFor();
  assert.equal(await map.locator('[data-spot-menu]').isVisible(), false);
  await press(map.locator('[data-map-cell="A3"]'), 'Enter');
  assert.match(await map.locator('#map-hole-title').innerText(), /A3/);
  await press(map.locator('[data-map-drill]'), 'Enter');
  const drill = page.locator('.fishing-drill[open], .ice-travel-drill .fishing-drill:visible').first();
  await drill.waitFor({ timeout: 12000 });
  await finishDrilling(page);
  const actual = page.locator('.ice-camp-scene[data-spot=A3][data-shelter=ice-castle]');
  await actual.waitFor({ state: 'visible' });
  await actual.locator('.ice-camp-seated').evaluate(img => img.decode());
  assert.equal(await actual.locator('[data-item=tv]').count(), 1);
  assert.equal(await actual.locator('[data-item=thermos]').count(), 0);
  assert.equal(await actual.locator('.ice-camp-angler').count(), 0);
  await actual.locator('.ice-camp-surface-line').waitFor({ state: 'visible' });
  const seatedOnScreen = await actual.locator('.ice-camp-seated').evaluate(player => {
    const box = player.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  });
  assert.equal(seatedOnScreen, true, 'the complete seated player fits beside the shared hole');
  const aligned = await actual.evaluate(scene => {
    const hole = scene.querySelector('.ice-camp-auger-hole').getBoundingClientRect();
    const surfaceLine = scene.querySelector('.ice-camp-surface-line');
    const pathEnd = surfaceLine.getPointAtLength(surfaceLine.getTotalLength()).matrixTransform(surfaceLine.getScreenCTM());
    const underwaterLine = document.querySelector('.fishing-line-path');
    const pathStart = underwaterLine.getPointAtLength(0).matrixTransform(underwaterLine.getScreenCTM());
    const center = { x: hole.x + hole.width / 2, y: hole.y + hole.height / 2 };
    return [pathEnd, pathStart].every(point => Math.hypot(point.x - center.x, point.y - center.y) < 2);
  });
  assert.equal(aligned, true, 'both segments of the live rig pass through the same small hole');
  if (output) await page.screenshot({ path: output + (useWebKit ? '/camp-inside-a3-phone.png' : '/camp-inside-a3-desktop.png') });
  if (useWebKit) {
    const geometry = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const coach = rect('.fishing-dialogue'), hud = rect('.fishing-hud');
      const control = rect('.fishing-tray-inner');
      const fish = [...document.querySelectorAll('.fishing-swimmer, .fishing-target')].map(el => el.getBoundingClientRect());
      const visibleFish = fish.filter(r => r.width && r.height && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= control.top);
      return { coachBelowHud: coach.top >= hud.bottom, coachAboveControl: coach.bottom < control.top,
        fishClear: visibleFish.some(r => r.bottom <= coach.top || r.top >= coach.bottom || r.right <= coach.left || r.left >= coach.right),
        instruction: document.querySelector('.fishing-status').textContent,
        control: document.querySelector('.fishing-action').textContent };
    });
    assert.ok(geometry.coachBelowHud && geometry.coachAboveControl && geometry.fishClear, JSON.stringify(geometry));
    assert.match(geometry.instruction, /lower lure/i);
    assert.match(geometry.control, /lower lure/i);
    await press(page.locator('.fishing-action'), 'Enter');
    await page.clock.runFor(1000);
    await page.waitForFunction(() => !document.querySelector('.fishing-tray').hasAttribute('data-opening-coach'));
  }
  const profile = await load();
  assert.equal(profile.coins, 60);
  assert.ok(Object.values(profile.travel?.receipts ?? {}).some(receipt => receipt.cellId === 'A3' && receipt.modeId === 'walk'));
  assert.equal(profile.camp.shelterId, 'ice-castle');
  assert.deepEqual(profile.camp.placements.tent, { wall: 'perch-print', shelf: 'thermos' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).camp?.shelterId === 'ice-castle');
  const restored = await load();
  assert.deepEqual(restored.camp, profile.camp);
  await openGame();
  await chooseCampaign();
  await press(map.locator('[data-map-cell="A3"]'), 'Enter');
  await press(map.locator('[data-map-drill]'), 'Enter');
  await actual.waitFor();
  await actual.locator('[data-slot=tv][data-item=tv]').waitFor();
  assert.equal((await load()).coins, profile.coins, 'reopening the camp does not charge again');
  assert.deepEqual(errors, []);
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ': Campaign tent, castle, coin spending, incompatible slots, above-ice rendering and reload verified');
} catch (error) {
  console.error({ url: page.url(), errors, dialogs: await page.locator('dialog[open]').allTextContents() });
  if (output) await page.screenshot({ path: output + '/camp-browser-failure.png' });
  throw error;
} finally { await browser.close(); }
