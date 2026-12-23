import { endMapDay } from './browser-qa.mjs';
import assert from 'node:assert/strict';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = new URL(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/');
const screenshotDir = process.env.FISHING_SCREENSHOTS;
const source = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
const command = (page, input) => page.evaluate(async input => (await import('./game/profile.mjs')).applyProfile(input), input);
const map = page => page.getByRole('dialog', { name: /Campaign.*Mille Lacs/ });
const packing = page => page.getByRole('dialog', { name: 'Pack your gear' });
const recap = page => page.getByRole('dialog', { name: 'Day Recap' });
const piece = (page, id) => packing(page).locator(`[data-packing-item="${id}"]`);
const cell = (page, x, y) => packing(page).locator(`[data-packing-cell="${x},${y}"]`);
const fullCase = [
  ['fish-finder', 0, 0], ['hand-auger', 2, 0], ['cordless-auger', 2, 1],
  ['starter-hook', 5, 0], ['finesse-hook', 5, 1], ['octopus-hook', 5, 2],
  ['brushless-auger', 0, 2], ['starter-line', 3, 2], ['stronger-line', 0, 3],
  ['pro-line', 2, 3], ['underwater-camera', 4, 3], ['pro-hook', 0, 4],
  ['waxworm-bait', 1, 4], ['live-minnow', 2, 4],
];

async function normalPlay(page, activate) {
  await page.goto(root.href, { waitUntil: 'domcontentloaded' });
  await activate(page.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }));
  await activate(page.getByRole('button', { name: 'Start Game', exact: true }));
  await activate(page.getByRole('button', { name: 'Campaign', exact: true }));
}

async function check({ viewport, touch, full, race }) {
  const browser = await (touch ? webkit : chromium).launch(touch ? {} : { executablePath: process.env.CHROME_PATH });
  try {
    const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    await context.route('https://www.youtube.com/iframe_api', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
    await context.route('https://counts.fwbp.net/**', route => route.fulfill({ json: { anglers: 24, hotdog: 8 } }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const activate = control => touch ? control.tap({ timeout: 25000 }) : control.press('Enter', { timeout: 25000 });
    await normalPlay(page, activate);
    await map(page).waitFor();
    const first = await source(page);
    if (full) {
      const enabled = await command(page, { type: 'enable-cheats', revision: first.revision });
      assert.equal(enabled.status, 'cheats-enabled');
      const unlocked = await command(page, { type: 'unlock-gear', saveEpoch: enabled.profile.saveEpoch });
      assert.equal(unlocked.status, 'gear-unlocked');
    }
    await endMapDay(map(page), activate);
    const dialog = packing(page);
    await dialog.waitFor();
    const finish = dialog.getByRole('button', { name: 'Finish packing' });
    const highlighted = () => dialog.locator('[data-packing-preview]').evaluateAll(cells => cells.map(cell => cell.dataset.packingCell));
    assert.equal(await finish.isDisabled(), true);
    assert.equal((await command(page, { type: 'next-day', dayId: first.day.id })).status, 'packing-pending');
    const size = full ? 14 : 3;
    await dialog.getByText(`0 / ${size} packed`, { exact: true }).waitFor();
    await dialog.locator('img.tackle-art').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    const bounds = await finish.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height, 'Finish packing stays on screen');
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/gear-packing-${viewport.width}.png` });

    async function place(tab, id, x, y) {
      await activate(piece(tab, id));
      await activate(cell(tab, x, y));
      await packing(tab).locator(`.packing-placed[data-packing-item="${id}"]`).waitFor();
    }

    if (full) {
      let pieces = fullCase;
      if ([320, 720].includes(viewport.width)) {
        const [id, x, y] = fullCase.find(([id]) => id === 'underwater-camera');
        await activate(piece(page, id));
        const firstSpaceIsVisible = await cell(page, 0, 0).evaluate(button => {
          const bounds = button.getBoundingClientRect();
          return button === document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
        });
        assert.ok(firstSpaceIsVisible, 'choosing gear at the bottom of the tray brings a valid space into view');
        assert.deepEqual(await highlighted(), ['0,0', '1,0']);
        assert.deepEqual((await source(page)).gearPacking.placements, {}, 'a footprint is not a saved position');
        if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/packing-footprint-${viewport.width}.png` });
        await activate(cell(page, x, y));
        await packing(page).locator(`.packing-placed[data-packing-item="${id}"]`).waitFor();
        pieces = fullCase.filter(([other]) => other !== id);
      }
      for (const [id, x, y] of pieces) await place(page, id, x, y);
      if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/gear-packing-full-${viewport.width}.png` });
    } else {
      if (touch) await place(page, 'starter-line', 0, 0);
      else {
        await activate(piece(page, 'starter-line'));
        assert.equal(await cell(page, 0, 0).evaluate(button => button === document.activeElement), true);
        assert.deepEqual(await highlighted(), ['0,0', '1,0']);
        await cell(page, 0, 1).hover();
        assert.deepEqual(await highlighted(), ['0,1', '1,1'], 'hover previews the same footprint at the pointed square');
        await dialog.getByRole('heading', { name: 'Pack your gear' }).hover();
        assert.deepEqual(await highlighted(), ['0,0', '1,0']);
        await page.keyboard.press('ArrowRight');
        assert.equal(await cell(page, 1, 0).evaluate(button => button === document.activeElement), true);
        assert.deepEqual(await highlighted(), ['1,0', '2,0']);
        assert.deepEqual((await source(page)).gearPacking.placements, {});
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Enter');
        await packing(page).locator('.packing-placed[data-packing-item="starter-line"]').waitFor();
        assert.deepEqual(await highlighted(), [], 'placing clears the preview');
      }
      await activate(dialog.getByRole('button', { name: 'Save and leave' }));
      await activate(page.getByRole('button', { name: 'Campaign', exact: true }));
      await dialog.getByText('1 / 3 packed', { exact: true }).waitFor();
      await normalPlay(page, activate);
      await dialog.getByText('1 / 3 packed', { exact: true }).waitFor();
      if (race) {
        const second = await context.newPage();
        await normalPlay(second, activate);
        await packing(second).getByText('1 / 3 packed', { exact: true }).waitFor();
        await place(second, 'starter-hook', 3, 0);

        await activate(piece(page, 'hand-auger'));
        await activate(dialog.getByRole('button', { name: 'Rotate', exact: true }));
        assert.deepEqual(await highlighted(), ['2,0', '2,1', '2,2']);
        if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/packing-footprint-1200.png` });
        await activate(cell(page, 3, 0));
        await dialog.getByText('That piece doesn’t fit there. Try another space.').waitFor();
        assert.equal(await cell(page, 3, 0).isDisabled(), true);
        await activate(cell(page, 2, 0));
        await packing(page).locator('.packing-placed[data-packing-item="hand-auger"]').waitFor();
        await second.close();
      } else {
        await place(page, 'starter-hook', 3, 0);
        await place(page, 'hand-auger', 0, 1);
      }
    }

    await dialog.getByText(`${size} / ${size} packed`, { exact: true }).waitFor();
    await activate(finish);
    await recap(page).getByText('Mille Lacs Lake · Gear packed', { exact: true }).waitFor();
    const packed = await source(page);
    assert.equal(Object.keys(packed.packedGear.placements).length, size);
    await activate(recap(page).getByRole('button', { name: 'Start next day', exact: true }));
    await map(page).waitFor();
    const next = await source(page);
    assert.notEqual(next.day.id, first.day.id);
    assert.deepEqual(next.packedGear, packed.packedGear);
    assert.equal(next.dayRecap, undefined);
    if (viewport.width === 390) {
      let previous = next.day.id;
      for (const version of ['mirror', 'bottom']) {
        await endMapDay(map(page), activate);
        await dialog.getByText(`0 / ${size} packed`, { exact: true }).waitFor();
        const setup = (await source(page)).gearPacking;
        assert.equal(setup.dayId, previous);
        assert.deepEqual(setup.placements, {});
        const widths = new Map(setup.items.map(item => [item.id, item.width]));
        for (const [id, x, y] of fullCase) {
          await place(page, id, version === 'mirror' ? setup.columns - x - widths.get(id) : x,
            version === 'bottom' ? y + 1 : y);
        }
        await activate(finish);
        await recap(page).getByText('Mille Lacs Lake · Gear packed', { exact: true }).waitFor();
        const saved = (await source(page)).packedGear;
        assert.equal(saved.dayId, previous);
        assert.equal(Object.keys(saved.placements).length, size);
        await activate(recap(page).getByRole('button', { name: 'Start next day', exact: true }));
        await map(page).waitFor();
        const current = (await source(page)).day.id;
        assert.notEqual(previous, current);
        previous = current;
      }
      console.log('PASS: three consecutive full cases closed three Campaign days with distinct legal layouts');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${viewport.width}×${viewport.height} ${size} gear items${race ? ', reload and conflicting browser tabs' : ''}, complete recap and new day`);
  } finally {
    await browser.close();
  }
}

const cases = [
  { viewport: { width: 1200, height: 780 }, touch: false, race: true },
  { viewport: { width: 390, height: 844 }, touch: true, full: true },
  { viewport: { width: 320, height: 650 }, touch: true, full: true },
  { viewport: { width: 720, height: 320 }, touch: true, full: true },
];
await Promise.all(cases.filter(item => !process.env.FISHING_VIEWPORT || String(item.viewport.width) === process.env.FISHING_VIEWPORT).map(check));
