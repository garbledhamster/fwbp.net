import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { practicePage, withBrowser } from './browser-qa.mjs';

const screenshots = process.env.FISHING_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const size = mobile ? 'phone' : 'desktop';
    const { page, tray, press, tick, errors, openGame, chooseMode, findFish } =
      await practicePage(browser, { mobile, viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 } });
    const load = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const map = page.getByRole('dialog', { name: 'Campaign · Mille Lacs' });
    const practice = map.getByRole('button', { name: 'Practice', exact: true });
    const pick = page.getByRole('dialog', { name: 'Choose a fish' });
    const focusRestored = () => practice.evaluate(el => el === document.activeElement);

    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await map.waitFor();
    await practice.waitFor();
    const box = await practice.boundingBox();
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= (mobile ? 320 : 1440));
    if (screenshots) await page.screenshot({ path: screenshots + '/map-' + size + '.png' });
    const selected = () => map.locator('h3#map-hole-title').textContent();
    await press(map.locator('[data-map-cell="A3"]'));
    const firstHole = await selected();
    await press(map.locator('[data-spot-close]'));
    const firstDay = await load();
    await press(practice, 'Enter');
    await pick.waitFor();
    if (mobile) await press(pick.getByRole('button', { name: 'Back to map' }), 'Enter');
    else await page.keyboard.press('Escape');
    assert.equal(await selected(), firstHole);
    assert.ok(await focusRestored());
    assert.deepEqual(await load(), firstDay);

    await press(practice, 'Enter');
    if (screenshots) await page.screenshot({ path: screenshots + '/picker-' + size + '.png' });
    await press(pick.getByRole('button', { name: 'Yellow perch', exact: true }), 'Enter');
    await page.locator('.fishing-swimmer[data-species=perch]').waitFor();
    await tick(6200);
    const menu = tray.getByRole('button', { name: 'Menu', exact: true });
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    await press(menu, 'Enter');
    await press(pause.getByRole('button', { name: 'Change fish' }), 'Enter');
    await press(pick.getByRole('button', { name: 'Back to map' }), 'Enter');
    await map.waitFor();
    assert.equal(await selected(), firstHole);
    assert.deepEqual(await load(), firstDay);

    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-map-main]'), 'Enter');
    await chooseMode('Campaign');
    await findFish({ species: 'perch' });
    if (mobile) await page.touchscreen.tap(38, 200);
    else await page.keyboard.press('j');
    await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts.length === 1, null, { polling: 25 });
    await tick(2400);
    await press(tray.locator('[data-open-map]'), 'Enter');
    await press(page.getByRole('button', { name: 'End attempt', exact: true }), 'Enter');
    await map.waitFor();
    const savedHole = await selected();
    await press(practice, 'Enter');
    await press(pick.getByRole('button', { name: 'Muskie', exact: true }), 'Enter');
    await page.locator('.fishing-swimmer[data-species=muskie]').waitFor();
    const pausedDay = await load();
    assert.equal(pausedDay.day.attempts.length, 1);
    assert.equal(pausedDay.day.opened.length, 1);
    assert.ok(pausedDay.elapsedMs >= 2400, 'saves the elapsed Campaign clock before starting Practice');
    await tick(6400);
    await press(menu, 'Enter');
    await press(pause.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
    await map.waitFor();
    assert.equal(await selected(), savedHole);
    assert.ok(await focusRestored());
    assert.deepEqual(await load(), pausedDay);
    await press(map.locator('[data-map-cell][aria-pressed=true]'));
    await press(map.getByRole('button', { name: 'Fish this hole', exact: true }), 'Enter');
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.equal(await tray.getAttribute('data-mode'), 'campaign');
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS map Practice return and paused Campaign save ' + size);
  }
});
