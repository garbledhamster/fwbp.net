import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const dimensions = [[1440, 900], [2560, 1440], [320, 568], [568, 320]];

async function open(fixture) {
  if (new URL(process.env.FISHING_QA_URL ?? fixture.page.url()).pathname.endsWith('/play/')) {
    await fixture.page.waitForURL(/play=1/);
  }
  if (new URL(fixture.page.url()).searchParams.has('play')) await fixture.startGame();
  else await fixture.openGame();
}

async function onScreen(locator, { width, height }, minimum = 44) {
  const box = await locator.boundingBox();
  assert.ok(box && box.width >= minimum - .5 && box.height >= minimum - .5 &&
    box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
  `${locator}: ${JSON.stringify(box)} in ${width}×${height}`);
  return box;
}

export async function checkStageLayout(browser) {
  const fixture = await practicePage(browser, { mobile: true, viewport: { width: 320, height: 568 } });
  const { page, press, errors, tray, tick, closeDialog } = fixture;
  const map = page.locator('.fishing-map');
  const menu = tray.locator('[data-exit]');
  let previousButtons;
  try {
    await open(fixture);
    await press(page.locator('[data-mode="campaign"]'));
    await map.waitFor();
    for (const [width, height] of dimensions) {
      const viewport = { width, height };
      await page.setViewportSize(viewport);
      await tick(180);
      const start = await onScreen(map.locator('[data-map-start]'), viewport);
      const shortcuts = await onScreen(map.locator('.fishing-map-shortcuts'), viewport);
      assert.ok(start.x + start.width <= shortcuts.x || start.y + start.height <= shortcuts.y);
      assert.equal(await map.locator('[data-spot-menu]').isVisible(), false);
      await onScreen(map.locator('.fishing-map-water'), viewport);
    }
    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-map-main]'), 'Enter');
    await fixture.chooseMode('Campaign', 'D2');
    assert.equal(await tray.locator('.fishing-tray-inner [data-exit]').count(), 0);
    for (const [width, height] of dimensions) {
      const viewport = { width, height };
      await page.setViewportSize(viewport);
      await tick(180);
      const utility = await onScreen(menu, viewport);
      const lure = await onScreen(tray.locator('[data-lure="jig"]'), viewport);
      await onScreen(tray.locator('[data-open-map]'), viewport);
      await onScreen(tray.locator('[data-open-gear]'), viewport);
      assert.ok(utility.y < (width === 320 ? 104 : 44) && utility.x > width / 2 && lure.y > height / 2, 'Menu stays in the upper utility area above tackle');
      assert.equal(await tray.locator('[data-rank]:visible').count(), 3);
      assert.ok(await tray.locator('.fishing-portrait img').isVisible());
      if (width === 1440) previousButtons = [utility.height, lure.height];
      if (width === 2560) {
        assert.ok(utility.height > previousButtons[0] * 1.4 && lure.height > previousButtons[1] * 1.4,
          'both utilities and tackle grow on large desktops');
      }
      const faces = await tray.locator('[data-lure]').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundImage));
      assert.equal(new Set(faces).size, 3);
      assert.ok(faces.every(face => face.includes('face-')));
    }
    const gear = tray.locator('[data-open-gear]');
    await press(gear);
    const pause = page.locator('.fishing-pause');
    await pause.getByRole('heading', { name: 'On your line' }).waitFor();
    const gearFaces = await pause.locator('[data-gear-select]').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundImage));
    assert.equal(new Set(gearFaces).size, 14);
    assert.match(await pause.locator('.fishing-active-tackle').innerText(), /Starter line[\s\S]*Standard hook[\s\S]*Jig[\s\S]*No added bait/);
    await closeDialog(pause, pause.locator('[data-action="resume"]'));
    assert.ok(await gear.evaluate(el => document.activeElement === el));
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function savedProfile(page) {
  return page.evaluate(async () => (await import('./game/profile.mjs?v=dev-mode')).loadProfile());
}

export async function checkDevMode(browser) {
  const fixture = await practicePage(browser, { viewport: { width: 1024, height: 768 } });
  const { page, press, tray, tick, closeDialog, errors, findFish, waitForBite, closeSavedCatch } = fixture;
  const settings = page.locator('.fishing-settings');
  const prompt = page.locator('.fishing-settings-confirm');
  const confirm = () => closeDialog(prompt, prompt.locator('[data-settings-confirm]'));
  const reset = () => press(settings.locator('[data-start-over]'));
  async function option(id, desired = true) {
    const field = settings.locator(`[data-cheat-option="${id}"]`);
    if (await field.isChecked() !== desired) await press(field);
    await field.and(page.locator(':enabled')).waitFor();
    assert.equal(await field.isChecked(), desired);
    assert.equal(Boolean((await savedProfile(page)).cheats[id]), desired);
  }
  try {
    await open(fixture);
    await press(page.locator('[data-open-settings]'));
    await settings.locator('[data-enable-cheats]:enabled').waitFor();
    await press(settings.locator('[data-settings-sound]'));
    await settings.locator('[data-settings-ambience]').selectOption('quiet');
    await press(settings.locator('[data-enable-cheats]'));
    await closeDialog(prompt, prompt.locator('[data-settings-keep]'));
    assert.equal((await savedProfile(page)).cheats, undefined);
    await press(settings.locator('[data-enable-cheats]'));
    await confirm();
    for (const id of ['easy', 'fast', 'hold', 'unlimited']) await option(id);
    await press(settings.locator('[data-unlock-gear]'));
    await settings.getByRole('button', { name: 'All gear owned' }).waitFor();
    assert.ok((await savedProfile(page)).owned.includes('pro-line'));

    await page.reload({ waitUntil: 'load' });
    await open(fixture);
    await press(page.locator('[data-open-settings]'));
    await settings.getByText(/Dev mode is on/).waitFor();
    assert.equal(await settings.locator('[data-enable-cheats]').isVisible(), false);
    assert.equal(await settings.locator('[data-settings-sound]').isChecked(), false);
    await reset();
    await closeDialog(prompt, prompt.locator('[data-settings-keep]'));
    assert.equal((await savedProfile(page)).cheats.enabled, true);
    await closeDialog(settings, settings.locator('[data-settings-close]'));

    await fixture.chooseMode('Campaign', 'E4');
    await tray.getByText('Dev mode', { exact: true }).waitFor();
    assert.match(await tray.locator('[data-wallet]').innerText(), /∞/);
    assert.match(await tray.locator('[data-lure="jig"]').getAttribute('data-face'), /waxworm/);
    assert.equal(await tray.locator('[data-lure="minnow"]').getAttribute('data-face'), 'minnow');
    assert.ok((await savedProfile(page)).owned.includes('live-minnow'), 'unlocking gear grants Hot dog without equipping it');
    assert.equal((await savedProfile(page)).equipped.bait ?? null, null, 'default Minnow stays equipped until the player chooses Hot dog');
    await page.locator('.fishing-swimmer[data-species="perch"]').first().waitFor();
    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(640);
    await page.keyboard.press('r');
    const reel = tray.getByRole('button', { name: 'Hold to reel' });
    await reel.waitFor();
    assert.equal(Boolean((await savedProfile(page)).cheats.instant), false);
    await page.keyboard.down('r');
    await tick(8500);
    await page.keyboard.up('r');
    await closeSavedCatch();
    await page.setViewportSize({ width: 320, height: 568 });
    await tick(120);
    const words = tray.locator('.fishing-words');
    const more = tray.locator('.fishing-speech-more');
    const readPage = async () => {
      const pageText = await words.innerText();
      assert.ok(pageText.split(/\s+/).length <= 15, 'the next page holds at most 15 words');
      assert.ok(await words.evaluate(el => el.scrollHeight <= parseFloat(getComputedStyle(el).lineHeight) * 4 + 1), 'four lines fit');
      return pageText;
    };
    const first = await readPage();
    // The current receipt fits at 320 px. Constrain the text measure to exercise the real ResizeObserver pagination path.
    await words.evaluate(el => { el.style.width = '80px'; });
    await more.waitFor();
    await press(more);
    assert.notEqual(await readPage(), first);
    await words.evaluate(el => { el.style.width = ''; });
    await page.setViewportSize({ width: 1024, height: 768 });

    await press(tray.locator('[data-exit]'));
    const pause = page.locator('.fishing-pause');
    await press(pause.locator('[data-action="settings"]'));
    await settings.locator('[data-cheat-option="instant"]:enabled').waitFor();
    await option('instant');
    await closeDialog(settings, settings.locator('[data-settings-close]'));
    await closeDialog(pause, pause.locator('[data-action="resume"]'));
    assert.equal((await savedProfile(page)).cheats.enabled, true);
    await press(tray.locator('[data-exit]'));
    await press(pause.locator('[data-action="settings"]'));
    await settings.locator('[data-start-over]:enabled').waitFor();
    await reset();
    await confirm();
    await page.locator('.fishing-title[open]').waitFor();
    const fresh = await savedProfile(page);
    assert.deepEqual(fresh.owned, ['starter-line', 'starter-hook', 'hand-auger']);
    assert.deepEqual(fresh.caughtSpecies, []);
    assert.equal(fresh.coins, 0);
    assert.equal(fresh.cheats, undefined);
    assert.ok(fresh.saveEpoch);
    await fixture.startGame();
    await press(page.locator('[data-open-settings]'));
    assert.equal(await settings.locator('[data-settings-sound]').isChecked(), false);
    assert.equal(await settings.locator('[data-settings-ambience]').inputValue(), 'quiet');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

export async function checkInstantCatch(browser) {
  const fixture = await practicePage(browser, { viewport: { width: 900, height: 680 } });
  const { page, press, findFish, waitForBite, tick, tray, errors, closeDialog, closeSavedCatch } = fixture;
  const settings = page.locator('.fishing-settings');
  const prompt = page.locator('.fishing-settings-confirm');
  try {
    await open(fixture);
    await press(page.locator('[data-open-settings]'));
    await press(settings.locator('[data-enable-cheats]'));
    await closeDialog(prompt, prompt.locator('[data-settings-confirm]'));
    await press(settings.locator('[data-cheat-option="instant"]'));
    await settings.locator('[data-cheat-option="instant"]:enabled:checked').waitFor();
    await closeDialog(settings, settings.locator('[data-settings-close]'));
    await fixture.chooseMode('Campaign', 'E4');
    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(650);
    await page.keyboard.press('r');
    await tick(1500); // Let the landing reveal finish before checking its receipt.
    const landed = page.locator('.fishing-catch-popup[open]');
    await landed.waitFor();
    assert.equal(await page.getByRole('meter', { name: 'Reel feedback' }).isVisible(), false);
    assert.match(await tray.locator('[data-run-progress]').innerText(), /[1-9][0-9]* pts/);
    const before = await savedProfile(page);
    assert.equal(Object.keys(before.awards).length, 1);
    assert.equal(before.coins, 0);
    await closeSavedCatch();
    const pause = page.locator('.fishing-pause');
    await press(tray.locator('[data-exit]'));
    await press(pause.locator('[data-action="settings"]'));
    await press(settings.locator('[data-cheat-option="unlimited"]'));
    await settings.locator('[data-cheat-option="unlimited"]:enabled:checked').waitFor();
    await closeDialog(settings, settings.locator('[data-settings-close]'));
    await press(pause.locator('[data-action="shop"]'));
    const shop = page.locator('.fishing-shop[open]');
    await shop.locator('[data-shop-category="bait"]').click();
    await shop.locator('[data-shop-select="waxworm-bait"]').click();
    const bait = shop.locator('[data-item="waxworm-bait"]');
    await press(bait.getByRole('button', { name: 'Buy Waxworm bait' }));
    await bait.getByText('Owned', { exact: true }).waitFor();
    const after = await savedProfile(page);
    assert.equal(after.coins, 0);
    assert.ok(after.owned.includes('waxworm-bait'));
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await withBrowser(async browser => {
    await checkStageLayout(browser);
    console.log('PASS map, rotation, utility scale, tackle art, and gear');
    await checkDevMode(browser);
    await checkInstantCatch(browser);
    console.log('PASS settings, permanent Dev mode, assisted landing, and start over');
  });
}
