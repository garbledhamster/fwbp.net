import assert from 'node:assert/strict';
import { join } from 'node:path';
import lake from './lake-map-data.mjs';
import { routeFor } from './ice-travel-catalog.mjs';
import { finishDrilling, finishIceTravel, packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
const load = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
const campaign = page => page.getByRole('button', { name: 'Campaign', exact: true });
const map = page => page.locator('.fishing-map[open]');
const capture = (page, name) => evidence && page.screenshot({ path: join(evidence, `${name}.png`) });

async function savedHole(page, { sonar = false, funds = 0, drilledHoles = 0, cellId = 'A3', elapsedMs = 0 } = {}) {
  await page.evaluate(async ({ sonar, funds, drilledHoles, cellId, elapsedMs }) => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    const fresh = await loadProfile();
    const request = indexedDB.open('fwbp-campaign', 1);
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('profile', 'readwrite');
    transaction.objectStore('profile').put({
      ...fresh, elapsedMs, owned: [...fresh.owned, 'starter-license', ...(sonar ? ['fish-finder'] : [])],
      coins: funds, awards: funds ? { 'prior-outing:0': funds } : {}, drilledHoles,
      equipped: { ...fresh.equipped, ...(sonar ? { sonar: 'fish-finder' } : {}) },
    }, 'campaign');
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
    const { profile } = await applyProfile({ type: 'begin-day' });
    await applyProfile({ type: 'open-hole', dayId: profile.day.id, cellId, drilled: true });
  }, { sonar, funds, drilledHoles, cellId, elapsedMs });
}

async function openCampaign(q) {
  await q.openGame();
  await q.press(campaign(q.page), 'Enter');
  await map(q.page).waitFor();
}

async function paintedWater(q, label, spot = 'A3') {
  const { page, tray } = q;
  await tray.locator('[data-water]').filter({ hasText: spot }).waitFor();
  const scene = page.locator('.fishing-scenery:visible');
  const appearance = await scene.evaluate(async el => {
    const style = getComputedStyle(el);
    const art = getComputedStyle(el, '::before').backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    const image = new Image();
    image.src = art;
    await image.decode();
    return { art, width: image.naturalWidth, background: style.backgroundImage, habitat: el.dataset.habitat };
  });
  assert.ok(appearance.width > 100);
  assert.match(appearance.background, /linear-gradient/);
  await capture(page, label);
  return appearance;
}

async function assertVisibleWater(page) {
  const shot = await page.screenshot();
  const colors = await page.evaluate(async encoded => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return [.35, .42, .51].flatMap(y => [.28, .47, .72].map(x => {
      const [red, green, blue] = context.getImageData(x * image.width, y * image.height, 1, 1).data;
      return red + green + blue;
    }));
  }, shot.toString('base64'));
  assert.ok(colors.filter(color => color > 55).length >= 7, `underwater pixels are visible: ${colors}`);
}

async function checkReusedCanvas(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1691, height: 1015 };
  const q = await practicePage(browser, { mobile, viewport });
  const { page, press, tray, tick } = q;
  try {
    await savedHole(page, { sonar: true, funds: 32, cellId: 'C5', elapsedMs: 65000 });
    await openCampaign(q);
    const lake = map(page);
    await press(lake.locator('[data-map-cell="C5"]'), 'Enter');
    await press(lake.locator('[data-map-scout]'), 'Enter');
    await tick(250);
    const scout = page.locator('.scouting-dialog[open]');
    const previous = await scout.locator('canvas').elementHandle();
    // Advance the finder teardown before the next scene mounts.
    await press(scout.locator('[data-scout-fish]'), 'Enter');
    await tick(500);
    await tray.locator('[data-water]').filter({ hasText: 'C5' }).waitFor();
    await tick(500);
    await paintedWater(q, 'finder-return-' + viewport.width, 'C5');
    assert.equal(await page.locator('.fishing-scenery:visible').getAttribute('data-light'), 'night');
    const canvas = page.locator('.campaign-scene canvas');
    assert.deepEqual(await canvas.evaluate((el, prev) => ({
      reused: el === prev, alpha: el.getContext('2d').getContextAttributes().alpha,
    }), previous), { reused: false, alpha: true });
    await assertVisibleWater(page);
    await press(tray.locator('[data-lure="spoon"]'), 'Enter');
    const before = await load(page);
    // Simulate an opaque overlay even after startup. Restore only the view.
    await canvas.evaluate(el => { el.style.background = 'black'; });
    await press(tray.locator('[data-exit]'), 'Enter');
    await capture(page, 'restore-menu-' + viewport.width);
    await press(page.getByRole('button', { name: 'Restore lake' }), 'Enter');
    await tick(250);
    await assertVisibleWater(page);
    assert.equal(await canvas.count(), 0);
    assert.equal(await tray.locator('[data-lure="spoon"]').getAttribute('aria-pressed'), 'true');
    const after = await load(page);
    for (const key of ['currentSpot', 'rosters', 'attempts', 'id']) assert.deepEqual(after.day[key], before.day[key]);
    assert.equal(after.coins, 32);
    await press(q.action.filter({ hasText: /Lower/ }), 'Enter');
    await tick(850);
    await q.action.filter({ hasText: /Jig/ }).waitFor();
    console.log('PASS finder teardown, transparent rig, restore, save and lure', viewport.width);
    assert.deepEqual(q.errors, []);
  } finally { await page.close(); }
}

async function checkScan(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 };
  const label = mobile ? 'touch' : 'keyboard';
  const direct = await practicePage(browser, { mobile, viewport });
  let reference;
  try {
    await savedHole(direct.page);
    await openCampaign(direct);
    await direct.press(map(direct.page).locator('[data-map-cell="A3"]'), 'Enter');
    await direct.press(map(direct.page).locator('[data-map-drill]'), 'Enter');
    reference = await paintedWater(direct, `A3-direct-${label}`);
    await assertVisibleWater(direct.page);
    assert.deepEqual(direct.errors, []);
  } finally {
    await direct.page.close();
  }
  const q = await practicePage(browser, { mobile, viewport });
  const { page, tray, press, action, button } = q;
  try {
    await savedHole(page, { sonar: true });
    await openCampaign(q);
    const before = await load(page);
    for (let attempt = 0; attempt < 3; attempt++) {
      const lakeMap = map(page);
      await lakeMap.locator('[data-map-cell="A3"][aria-current="location"]').waitFor();
      await press(lakeMap.locator('[data-map-cell="A3"]'), 'Enter');
      await press(lakeMap.locator('[data-map-scout]'), 'Enter');
      const scout = page.locator('.scouting-dialog[open]');
      await scout.getByRole('heading', { name: 'Fish finder' }).waitFor();
      await scout.locator('[data-scout-summary]').filter({ hasText: /estimates/ }).waitFor();
      assert.equal(await scout.locator('[data-tool]').count(), 0);
      await press(scout.locator('[data-camera-help]'), 'Enter');
      const price = await page.evaluate(async () => (await import('./game/profile.mjs')).shopItems.find(item => item.category === 'camera'));
      const requirements = await scout.locator('#scouting-camera-requirements').textContent();
      assert.match(requirements, /Tackle Shop/);
      await capture(page, 'camera-help-' + label);
      await press(scout.locator('[data-info-close]'), 'Enter');
      assert.ok(requirements.includes(`${price.cost} coins`) && requirements.includes(`level ${price.level}`));
      await press(scout.locator('[data-scout-fish]'), 'Enter');
      assert.deepEqual(await paintedWater(q, `A3-scan-${label}-${attempt}`), reference);
      await assertVisibleWater(page);
      const after = await load(page);
      assert.equal(after.day.currentSpot, before.day.currentSpot);
      assert.deepEqual(after.day.rosters, before.day.rosters);
      assert.deepEqual(after.day.attempts, before.day.attempts);
      assert.deepEqual(after.travel?.receipts ?? {}, before.travel?.receipts ?? {});
      assert.equal(await page.locator('.ice-travel[open]').count(), 0);
      if (attempt === 0) await press(button('Move hole'), 'Enter');
      if (attempt === 1) {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await openCampaign(q);
      }
    }
    await press(tray.locator('[data-lure="spoon"]'), 'Enter');
    await press(action.filter({ hasText: /Lower/ }), 'Enter');
    await page.clock.runFor(850);
    await action.filter({ hasText: /Jig/ }).waitFor();
    assert.deepEqual(q.errors, []);
    console.log(`PASS #130 and finder-only #134: A3 direct, repeated Scan, reload, and working lure, ${label} ${viewport.width}×${viewport.height}`);
  } finally {
    await page.close();
  }
}

async function checkSceneryFallback(browser) {
  const q = await practicePage(browser, { configure: async page => {
    // Let the loader import the module, then fail only when Campaign mounts the scene.
    await page.route('**/game/campaign-scene.mjs*', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'export function mountCampaignScene() { throw new Error("Fixture canvas unavailable"); }',
    }));
  } });
  const { page, tray, press, action } = q;
  try {
    await savedHole(page, { sonar: true });
    await openCampaign(q);
    await press(map(page).locator('[data-map-cell="A3"]'), 'Enter');
    await press(map(page).locator('[data-map-scout]'), 'Enter');
    await press(page.locator('.scouting-dialog[open] [data-scout-fish]'), 'Enter');
    await tray.locator('[data-water]').filter({ hasText: 'A3' }).waitFor();
    await assertVisibleWater(page);
    await capture(page, 'A3-scan-canvas-fallback');
    await press(action.filter({ hasText: /Lower/ }), 'Enter');
    await page.clock.runFor(850);
    await action.filter({ hasText: /Jig/ }).waitFor();
    assert.deepEqual(q.errors, []);
    console.log('PASS #130: after Scan, the rendered water and lure controls survive an unavailable Campaign canvas');
  } finally {
    await page.close();
  }
}

async function hitTargets(controls) {
  return controls.evaluateAll(buttons => buttons.flatMap(button => {
    const rect = button.getBoundingClientRect();
    const samples = [[.5, .5], [.24, .24], [.76, .24], [.24, .76], [.76, .76]];
    return samples.flatMap(([horizontal, vertical]) => {
      const x = rect.x + rect.width * horizontal;
      const y = rect.y + rect.height * vertical;
      const hit = document.elementFromPoint(x, y);
      return button.contains(hit) ? [] : [{ button: button.textContent.trim(), x, y, hit: hit?.outerHTML.slice(0, 110) }];
    });
  }));
}

async function checkToolbar(browser, viewport, mobile, text) {
  const q = await practicePage(browser, { mobile, viewport });
  const { page, button, press } = q;
  const label = `${viewport.width}x${viewport.height}${text ? '-large-text' : ''}`;
  try {
    await savedHole(page);
    await openCampaign(q);
    await press(map(page).locator('[data-map-cell="A3"]'), 'Enter');
    await press(map(page).locator('[data-map-drill]'), 'Enter');
    await button('Move hole').waitFor();
    await button('Tip-up').waitFor();
    if (text) await page.locator('html').evaluate(el => { el.style.fontSize = '200%'; });
    const controls = page.locator('.fishing-utilities button:visible:enabled');
    assert.equal(await controls.count(), 4);
    const findings = await hitTargets(controls);
    await capture(page, `toolbar-${label}`);
    if (text) {
      const layout = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const location = box('.fishing-location');
        const utilities = box('.fishing-utilities');
        const dialogue = box('.fishing-dialogue');
        const rack = box('.fishing-tray-inner');
        const minnow = document.querySelector('[data-lure="minnow"] span');
        const range = document.createRange();
        range.selectNodeContents(minnow);
        const lines = [...range.getClientRects()].filter(rect => rect.width && rect.height);
        return {
          locationBeforeControls: location.bottom <= utilities.top + 1,
          controlsBeforeDialogue: utilities.bottom <= dialogue.top + 1,
          dialogueBeforeRack: dialogue.bottom <= rack.top + 1,
          sceneGap: dialogue.top - utilities.bottom,
          minnowLines: lines.length,
          minnowInside: lines.every(rect => rect.left >= minnow.getBoundingClientRect().left - 1 && rect.right <= minnow.getBoundingClientRect().right + 1),
          statusSize: parseFloat(getComputedStyle(document.querySelector('.fishing-words')).fontSize),
          statusUnclipped: document.querySelector('.fishing-words').scrollHeight <= document.querySelector('.fishing-words').clientHeight + 1,
        };
      });
      assert.equal(layout.locationBeforeControls, true, 'location stays clear of outing controls');
      assert.equal(layout.controlsBeforeDialogue, true, 'Bryan stays clear of outing controls');
      assert.equal(layout.dialogueBeforeRack, true, 'Bryan stays clear of the fishing rack');
      assert.ok(layout.sceneGap >= 44, `water remains visible: ${layout.sceneGap}px`);
      assert.equal(layout.minnowLines, 1, 'Minnow stays on one line');
      assert.equal(layout.minnowInside, true, 'Minnow stays inside its button');
      assert.ok(layout.statusSize >= 19, `enlarged feedback remains readable: ${layout.statusSize}px`);
      assert.equal(layout.statusUnclipped, true, 'feedback is not clipped');
    }
    assert.deepEqual(findings, [], 'the center and four quadrants of each toolbar button hit their own control');
    const overflowing = await page.locator('.fishing-location [data-water], .fishing-utilities button:visible > span').evaluateAll(labels => {
      return labels.flatMap(label => {
        const bounds = label.closest('.fishing-location, button').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(label);
        return [...range.getClientRects()].filter(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
          .map(rect => ({ text: label.textContent, left: rect.left, right: rect.right, box: [bounds.left, bounds.right] }));
      });
    });
    assert.deepEqual(overflowing, [], 'location and control labels stay inside their visible surfaces');
    const actualOrder = [];
    await controls.first().focus();
    for (let index = 0; index < 4; index++) {
      actualOrder.push(await page.evaluate(() => document.activeElement.textContent.trim()));
      if (index < 3) await page.keyboard.press('Tab');
    }
    assert.deepEqual(actualOrder, ['Gear', 'Tip-up', 'Menu', 'Move hole']);
    await press(button('Gear'), 'Enter');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement.matches('[data-open-gear]'));
    await press(button('Menu'), 'Enter');
    await q.closeDialog(page.locator('.fishing-pause'), page.getByRole('button', { name: 'Resume fishing' }));
    await press(button('Move hole'), 'Enter');
    await press(map(page).locator('[data-map-camp]'), 'Enter');
    const camp = page.getByRole('dialog', { name: 'Fishing camp' });
    await camp.getByRole('heading', { name: 'Shelters' }).waitFor();
    const shelter = camp.getByRole('button', { name: 'Preview Tent' });
    await shelter.scrollIntoViewIfNeeded();
    assert.deepEqual(await hitTargets(shelter), []);
    await press(shelter, 'Enter');
    await camp.getByRole('heading', { name: /Tent preview/ }).waitFor();
    await press(camp.getByRole('button', { name: /back to map/i }), 'Enter');
    await page.waitForFunction(() => document.activeElement.matches('[data-map-camp]'));
    await press(map(page).locator('[data-map-start]'), 'Enter');
    await press(map(page).locator('[data-return-fishing]'), 'Enter');
    await page.waitForFunction(() => document.activeElement.matches('[data-open-map]'));
    assert.deepEqual(q.errors, []);
    console.log(`PASS #131: Gear, Menu, Move hole, Shelters, and focus in ${label}`);
  } finally {
    await page.close();
  }
}

async function checkC4(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : undefined;
  const q = await practicePage(browser, { mobile, viewport, autoFinishTravel: false });
  const { page, press, tray } = q;
  const input = mobile ? 'touch' : 'keyboard';
  try {
    const permit = await page.evaluate(async () => {
      const { applyProfile, loadProfile } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      return applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
    });
    assert.ok(permit.profile.owned.includes('starter-license'));
    await q.openGame();
    await press(campaign(page), 'Enter');
    const packing = page.getByRole('dialog', { name: 'Pack your gear' });
    if (await packing.isVisible()) await packStarterGear(page, press);
    const lakeMap = map(page);
    await lakeMap.waitFor();
    if (await lakeMap.locator('[data-explore-map]').isVisible()) await press(lakeMap.locator('[data-explore-map]'), 'Enter');
    await press(lakeMap.locator('[data-map-cell="C4"]'), 'Enter');
    await press(lakeMap.locator('[data-map-drill]'), 'Enter');
    await page.getByRole('dialog', { name: 'Crossing the ice' }).waitFor();
    await finishIceTravel(page, { chooseAction: false });
    const action = page.locator('[data-stop-action]:visible');
    assert.equal((await action.textContent()).trim(), 'Drill');
    await press(action, 'Enter');
    const drill = page.locator('.ice-travel-drill .fishing-drill:visible');
    const turn = drill.locator('[data-drill-turn]');
    const depth = drill.locator('[data-drill-depth]');
    await turn.waitFor();
    assert.equal(await depth.getAttribute('value'), '0');
    await press(turn);
    assert.ok(Number(await depth.getAttribute('value')) > 0, 'the first tap produces visible cut depth');
    await capture(page, `C4-drill-progress-${input}`);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (profile, key) {
        const result = put.call(this, profile, key);
        if (key === 'campaign' && profile?.day?.opened?.includes('C4')) {
          IDBObjectStore.prototype.put = put;
          result.addEventListener('success', () => this.transaction.abort(), { once: true });
        }
        return result;
      };
    });
    const touch = mobile ? await page.context().newCDPSession(page) : null;
    const hold = async () => {
      if (touch) {
        const bounds = await turn.boundingBox();
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart',
          touchPoints: [{ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }] });
      } else await page.keyboard.down('Space');
      await page.clock.runFor(700);
      if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else await page.keyboard.up('Space');
    };
    for (let pass = 0; pass < 3; pass++) {
      const taps = await drill.locator('.drill-strokes span:not([data-cleared])').count();
      for (let tap = 0; tap < taps; tap++) await press(turn);
      await hold();
    }
    await page.clock.runFor(450);
    await drill.getByText(/could not open the hole/i).waitFor();
    assert.equal((await load(page)).day.opened.includes('C4'), false);
    await press(drill.getByRole('button', { name: 'Enter hole' }), 'Enter');
    await tray.locator('[data-water]').filter({ hasText: 'C4' }).waitFor();
    const after = await load(page);
    assert.equal(after.day.currentSpot, 'C4');
    assert.ok(after.day.opened.includes('C4'));
    assert.equal(after.day.manualDrills, 1);
    assert.deepEqual(q.errors, []);
    console.log(`PASS #133: C4 crossing → Drill → visible depth → breakthrough → failed open → Enter hole retry → fishing (${input})`);
  } finally {
    await page.close();
  }
}

async function checkOutingCommand(browser, command, fromSettings) {
  const q = await practicePage(browser, { mobile: fromSettings, viewport: fromSettings ? { width: 390, height: 844 } : undefined });
  const { page, press, tray } = q;
  const where = fromSettings ? 'Settings' : 'Pause';
  try {
    await savedHole(page);
    await openCampaign(q);
    await press(map(page).locator('[data-map-cell="A3"]'), 'Enter');
    await press(map(page).locator('[data-map-drill]'), 'Enter');
    await press(q.button('Menu'), 'Enter');
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    if (fromSettings) await press(pause.getByRole('button', { name: 'Settings', exact: true }), 'Enter');
    const menu = fromSettings ? page.getByRole('dialog', { name: 'Settings', exact: true }) : pause;
    const control = menu.getByRole('button', { name: command, exact: true });
    await control.evaluate(async button => {
      const style = getComputedStyle(button);
      const src = style.backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];
      if (!src) throw new Error(`Missing ${button.textContent} art: ${style.backgroundImage} (${style.getPropertyValue('--pause-art')})`);
      const image = new Image();
      image.src = src;
      await image.decode();
    });
    await press(control, 'Enter');
    const prompt = page.getByRole('dialog', { name: `${command}?` });
    await prompt.waitFor();
    await press(prompt.getByRole('button', { name: 'Cancel' }), 'Enter');
    await page.waitForFunction(label => document.activeElement.textContent.trim() === label, command);
    assert.equal(await tray.isVisible(), true);
    assert.equal(await menu.isVisible(), true);
    await press(control, 'Enter');
    await press(prompt.locator('[data-settings-confirm]'), 'Enter');
    if (command === 'End game') {
      await page.locator('body:not([data-game-session])').waitFor();
      assert.ok((await load(page)).day.opened.includes('A3'), 'exiting keeps the open day');
      assert.equal(await q.launch.evaluate(el => el === document.activeElement), true);
    } else {
      if (command === 'End day') {
        const packing = page.getByRole('dialog', { name: 'Pack your gear' });
        const recap = page.locator('.fishing-day-recap[open]');
        await packing.or(recap).waitFor();
        if (await packing.isVisible()) await packStarterGear(page, press);
        await recap.waitFor();
      } else await page.locator('.fishing-title[open]').waitFor();
      assert.equal((await load(page)).day, undefined, 'both outing commands finish the day');
    }
    assert.deepEqual(q.errors, []);
    console.log(`PASS #141: ${command} from ${where}, illustrated control, confirmation, cancellation and saved outcome`);
  } finally {
    await page.close();
  }
}

async function checkSettingsPages(browser) {
  const q = await practicePage(browser, { mobile: true, viewport: { width: 390, height: 844 } });
  const { page, press } = q;
  try {
    await savedHole(page, { funds: 200 });
    await openCampaign(q);
    await press(map(page).locator('[data-map-cell="A3"]'), 'Enter');
    await press(map(page).locator('[data-map-drill]'), 'Enter');
    await press(q.button('Menu'), 'Enter');
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    await press(pause.getByRole('button', { name: 'Angler Skills', exact: true }), 'Enter');
    const skills = page.getByRole('dialog', { name: 'Angler Skills' });
    const line = skills.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Line control', exact: true }) });
    const insets = await line.evaluate(el => {
      const card = el.getBoundingClientRect();
      const outer = el.closest('dialog');
      const frame = outer.getBoundingClientRect();
      const style = getComputedStyle(outer);
      return [card.left - frame.left, frame.right - card.right,
        parseFloat(style.paddingTop), parseFloat(style.paddingBottom)];
    });
    assert.ok(insets.every(padding => padding >= 24), `frame insets: ${insets}`);
    await capture(page, 'settings-line-control-phone');
    await q.closeDialog(skills, skills.getByRole('button', { name: 'Back', exact: true }));
    await press(pause.getByRole('button', { name: 'Settings', exact: true }), 'Enter');
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByRole('heading', { name: 'Reset progress', exact: true }).waitFor();
    await settings.getByRole('heading', { name: 'Dev mode', exact: true }).waitFor();
    const sound = settings.getByRole('checkbox', { name: 'Game sound' });
    if (await sound.isChecked()) await press(sound, 'Space');
    assert.equal(await sound.isChecked(), false);
    const before = await load(page);
    const restart = settings.locator('[data-start-over]');
    const prompt = page.locator('.fishing-settings-confirm[open]');
    await press(restart, 'Enter');
    await press(prompt.getByRole('button', { name: 'Cancel', exact: true }), 'Enter');
    assert.equal((await load(page)).revision, before.revision);
    await press(restart, 'Enter');
    await press(prompt.locator('[data-settings-confirm]'), 'Enter');
    await page.locator('.fishing-title[open]').waitFor();
    const fresh = await load(page);
    assert.equal(fresh.day, undefined);
    assert.equal(fresh.coins, 0);
    assert.ok(fresh.saveEpoch && fresh.saveEpoch !== before.saveEpoch);
    await q.openGame();
    await press(page.getByRole('button', { name: 'Settings', exact: true }), 'Enter');
    assert.equal(await sound.isChecked(), false);
    assert.deepEqual(q.errors, []);
    console.log('PASS #141: Line control frame insets, Settings back path, reset cancellation and fresh save with sound preference retained');
  } finally {
    await page.close();
  }
}

async function checkReturn(browser) {
  const q = await practicePage(browser, { autoFinishTravel: false });
  const { page, press, button, tray } = q;
  try {
    await savedHole(page, { drilledHoles: 3 });
    const [undrilled, unvisited] = await page.evaluate(async cells => {
      const { applyProfile, campaignDayAnglers, loadProfile } = await import('./game/profile.mjs');
      const { day } = await loadProfile();
      const occupied = campaignDayAnglers(day).map(angler => angler.cellId);
      const unused = cells.filter(id => !['A3', 'E4'].includes(id) && !occupied.includes(id));
      const [undrilled, unvisited] = unused;
      for (const cellId of ['A3', undrilled, 'E4']) {
        const arrival = await applyProfile({ type: 'complete-travel', dayId: day.id, cellId, tripId: `prior-${cellId}`, modeId: 'walk', coins: 0 });
        if (arrival.status !== 'travel-arrived') throw new Error(`Fixture arrival at ${cellId}: ${arrival.status}`);
      }
      await applyProfile({ type: 'open-hole', dayId: day.id, cellId: 'E4', drilled: true });
      await applyProfile({ type: 'commit-attempt', dayId: day.id, index: 0, key: 'prior-fishing:0' });
      return [undrilled, unvisited];
    }, lake.cells.map(cell => cell.id));
    await openCampaign(q);
    const lakeMap = map(page);
    const cell = id => lakeMap.locator(`[data-map-cell="${id}"]`);
    const go = lakeMap.locator('[data-map-drill]');
    const trip = page.locator('.ice-travel[open]');
    const before = await load(page);
    await cell('E4').and(page.locator('[aria-current="location"]')).waitFor();
    await press(cell('E4'), 'Enter');
    await press(go, 'Enter');
    await tray.locator('[data-water]').filter({ hasText: 'E4' }).waitFor();
    assert.equal(await trip.count(), 0);
    await press(button('Move hole'), 'Enter');
    await press(cell('A3'), 'Enter');
    assert.equal(await cell('E4').getAttribute('aria-current'), 'location');
    assert.equal(await cell('A3').getAttribute('aria-pressed'), 'true');
    assert.match(await lakeMap.locator('[data-map-trip-summary]').textContent(), /Return directly/);
    await press(go, 'Enter');
    await tray.locator('[data-water]').filter({ hasText: 'A3' }).waitFor();
    assert.equal(await trip.count(), 0);
    const saved = await load(page);
    assert.equal(saved.day.currentSpot, 'A3');
    assert.equal(saved.day.allowance, before.day.allowance);
    assert.deepEqual(saved.day.opened, before.day.opened);
    assert.deepEqual(saved.day.rosters, before.day.rosters);
    assert.deepEqual(saved.day.attempts, before.day.attempts);
    assert.equal(saved.coins, before.coins);
    assert.deepEqual(Object.values(saved.travel.receipts).filter(receipt => receipt.shortcut).map(({ cellId, coins }) => [cellId, coins]), [['A3', 0]]);
    await press(button('Move hole'), 'Enter');
    await press(cell(unvisited), 'Enter');
    await press(go, 'Enter');
    await trip.waitFor();
    await press(trip.locator('[data-pause]'), 'Enter');
    await press(trip.locator('[data-back]'), 'Enter');
    await lakeMap.waitFor();
    await press(cell(undrilled), 'Enter');
    await press(go, 'Enter');
    const back = page.locator('.fishing-drill[open] [data-drill-back]');
    await back.waitFor();
    assert.equal(await trip.count(), 0);
    const reached = await load(page);
    assert.equal(reached.day.currentSpot, undrilled);
    assert.deepEqual(reached.day.opened, saved.day.opened, 'a reached but uncut hole still needs drilling');
    await press(back, 'Enter');
    for (const [mode, duration] of [['walk', 60_000], ['truck', 10_000]]) {
      assert.equal(Math.max(...lake.cells.map(cell => routeFor(cell, mode).durationMs)), duration);
    }
    assert.deepEqual(q.errors, []);
    console.log('PASS #135: current hole, first crossing, and familiar opened and undrilled spots');
  } finally {
    await page.close();
  }
}

async function checkShop(browser, mobile) {
  const q = await practicePage(browser, { mobile, viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 } });
  const { page, button, press } = q;
  const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
  const shop = page.getByRole('dialog', { name: 'Tackle shop', exact: true });
  const label = mobile ? 'touch' : 'keyboard';
  try {
    await savedHole(page, { funds: 200 });
    await openCampaign(q);
    await press(map(page).locator('[data-map-cell="A3"]'), 'Enter');
    await press(map(page).locator('[data-map-drill]'), 'Enter');
    await press(button('Menu'), 'Enter');
    await press(pause.getByRole('button', { name: 'Tackle shop', exact: true }), 'Enter');
    await shop.locator('[data-shop-grid]').waitFor();
    const pick = async id => {
      if (await shop.getAttribute('data-pane') === 'details') await press(shop.locator('[data-shop-grid-back]'), 'Enter');
      const grid = shop.locator('[data-shop-grid]');
      assert.equal(await grid.isVisible(), true, 'the browse grid is visible before selection');
      assert.equal(await grid.evaluate(el => el.scrollWidth <= el.clientWidth), true, 'the browse grid has no horizontal overflow');
      await press(shop.locator(`[data-shop-select="${id}"]`), 'Enter');
      return shop.locator(`[data-item="${id}"]`);
    };
    const locked = await pick('truck');
    assert.match(await locked.textContent(), /Snowdog required/);
    assert.equal(await locked.getByRole('button', { name: 'Buy Truck' }).isDisabled(), true);
    const layout = await locked.evaluate(el => {
      const panel = el.closest('dialog').getBoundingClientRect();
      const desc = el.querySelector('.fishing-inspector-content').getBoundingClientRect();
      const action = el.querySelector('.fishing-inspector-action').getBoundingClientRect();
      return { centered: Math.abs(panel.x + panel.width / 2 - innerWidth / 2) < 2,
        noSideScroll: el.closest('dialog').scrollWidth <= el.closest('dialog').clientWidth,
        ordered: desc.bottom <= action.top && action.width > 0 && action.height > 0 };
    });
    assert.deepEqual(layout, { centered: true, noSideScroll: true, ordered: true });
    assert.equal(await shop.getAttribute('data-pane'), 'details');
    assert.equal(await shop.locator('[data-shop-grid]').isVisible(), false);
    assert.equal(await shop.locator('[data-shop-grid-back]').isVisible(), true);
    const snowdog = await pick('snowdog');
    await press(snowdog.getByRole('button', { name: 'Buy Snowdog' }), 'Enter');
    await snowdog.getByRole('button', { name: 'Equip Snowdog' }).waitFor();
    assert.equal((await load(page)).travel.equipped, 'walk');
    await press(snowdog.getByRole('button', { name: 'Equip Snowdog' }), 'Enter');
    await snowdog.getByText('Default ride', { exact: true }).waitFor();
    const decor = await pick('perch-print');
    await press(decor.getByRole('button', { name: 'Buy Perch print' }), 'Enter');
    await decor.locator('.fishing-inspector-action').getByText('Owned').waitFor();
    await capture(page, `shop-owned-${label}`);
    await q.closeDialog(shop, shop.getByRole('button', { name: 'Back to Pause' }));
    await press(pause.getByRole('button', { name: 'Gear', exact: true }), 'Enter');
    const gear = page.getByRole('dialog', { name: 'Gear', exact: true });
    await gear.getByText(/Snowdog · Default ride/).waitFor();
    await gear.getByText(/Perch print · Owned/).waitFor();
    await press(gear.locator('[data-action="back"]'), 'Enter');
    await q.closeDialog(pause, pause.getByRole('button', { name: 'Resume fishing', exact: true }));
    await page.waitForFunction(() => document.activeElement.matches('[data-exit]'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openCampaign(q);
    const saved = await load(page);
    assert.equal(saved.coins, 168);
    assert.deepEqual(saved.travel.owned, ['walk', 'snowdog']);
    assert.equal(saved.travel.equipped, 'snowdog');
    assert.deepEqual(saved.camp.ownedDecor, ['perch-print']);
    const lakeMap = map(page);
    await press(lakeMap.locator('[data-map-cell="A3"]'), 'Enter');
    await lakeMap.locator('[data-travel-default]').filter({ hasText: 'Snowdog' }).waitFor();
    assert.equal(await lakeMap.locator('[data-ride-menu]').isVisible(), false);
    await press(lakeMap.locator('[data-spot-close]'), 'Enter');
    assert.equal((await load(page)).travel.equipped, 'snowdog', 'checking a spot preserves the ramp default');
    await press(lakeMap.locator('[data-map-camp]'), 'Enter');
    const camp = page.getByRole('dialog', { name: 'Fishing camp' });
    const perchPrint = camp.locator('[data-camp-decor] li').filter({ hasText: 'Perch print' });
    await perchPrint.getByText('Owned', { exact: true }).waitFor();
    assert.deepEqual(q.errors, []);
    console.log(`PASS #139: centered Shop, locked Truck, one charge per purchase, and matching Gear, map and Camp ownership after reload (${label})`);
  } finally {
    await page.close();
  }
}

await withBrowser(async browser => {
  const checks = {
    'finder-return': async () => { await checkReusedCanvas(browser, false); await checkReusedCanvas(browser, true); },
    'scan-keyboard': () => checkScan(browser, false),
    'scan-touch': () => checkScan(browser, true),
    'scan-canvas-fallback': () => checkSceneryFallback(browser),
    'toolbar-desktop': () => checkToolbar(browser, { width: 1366, height: 768 }, false),
    'toolbar-phone': () => checkToolbar(browser, { width: 320, height: 720 }, true),
    'toolbar-landscape': () => checkToolbar(browser, { width: 720, height: 320 }, true),
    'toolbar-large-text': () => checkToolbar(browser, { width: 320, height: 720 }, false, true),
    'toolbar-short-text': () => checkToolbar(browser, { width: 320, height: 568 }, false, true),
    'C4-keyboard': () => checkC4(browser, false),
    'C4-touch': () => checkC4(browser, true),
    'same-day-return': () => checkReturn(browser),
    'shop-keyboard': () => checkShop(browser, false),
    'shop-touch': () => checkShop(browser, true),
    'outing-commands': async () => {
      for (const command of ['End game', 'End day', 'Leave outing']) {
        await checkOutingCommand(browser, command, false);
        await checkOutingCommand(browser, command, true);
      }
    },
    'settings-pages': () => checkSettingsPages(browser),
  };
  for (const [name, check] of Object.entries(checks)) {
    if (process.argv[2] && process.argv[2] !== name) continue;
    try {
      await check();
    } catch (error) {
      console.error(`FAIL ${name}`, error);
      process.exitCode = 1;
    }
  }
});
