import assert from 'node:assert/strict';
import { withBrowser, practicePage } from './browser-qa.mjs';
import map from './lake-map-data.mjs';

const shore = map.cells.find(cell => cell.area === 'starter-shore');


async function checkMapLayout(dialog, viewport) {
  const layout = await dialog.evaluate(el => {
    const scroll = el.querySelector('.fishing-map-scroll');
    const board = el.querySelector('.fishing-map-water').getBoundingClientRect();
    const inspector = el.querySelector('.fishing-map-inspector').getBoundingClientRect();
    const cells = [...el.querySelectorAll('[data-map-cell]')].map(cell => cell.getBoundingClientRect());
    const overlaps = cells.some((a, i) => cells.slice(i + 1).some(b =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5));
    return {
      boardWidth: board.width,
      boardHeight: board.height,
      inspectorWidth: inspector.width,
      mapWidth: el.querySelector('.fishing-map-layout').getBoundingClientRect().width,
      overlaps,
      horizontalOverflow: scroll.scrollWidth > scroll.clientWidth,
    };
  });
  const size = `${viewport.width}×${viewport.height}`;
  assert.ok(!layout.overlaps && !layout.horizontalOverflow, `map spots must fit without overlapping at ${size}: ${JSON.stringify(layout)}`);
  assert.ok(Math.abs(layout.boardWidth - layout.boardHeight) < 1, `the lake map must stay square at ${size}`);
  if (viewport.width <= 600 && viewport.width <= viewport.height) {
    assert.ok(Math.abs(layout.boardWidth - layout.mapWidth) < 1, `the map must fill its column at ${size}`);
    assert.equal(layout.inspectorWidth, 0, 'a spot must be activated before showing its menu');
  }
}

async function checkShortPortraitMap(browser) {
  const viewport = { width: 320, height: 568 };
  const { page, press, openGame, closeDialog } = await practicePage(browser, { mobile: true, viewport });
  try {
    const dialog = page.locator('.fishing-map');
    await openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await dialog.waitFor();
    await checkMapLayout(dialog, viewport);
    await press(dialog.locator(`[data-map-cell="${shore.id}"]`), 'Enter');
    await press(dialog.locator('[data-map-drill]'), 'Enter');
    await press(page.locator('[data-permit-shop]'), 'Enter');
    const shop = page.locator('.fishing-shop');
    const item = shop.locator('[data-item="starter-license"]');
    await press(item.getByRole('button', { name: /^(Buy|Claim) Mille Lacs permit$/ }), 'Enter');
    await item.getByText('Owned', { exact: true }).waitFor();
    await closeDialog(shop, shop.locator('[data-shop-back]'));
    await dialog.waitFor();
    const selected = dialog.locator(`[data-map-cell="${shore.id}"]`);
    const position = await selected.evaluate(cell => {
      const box = cell.getBoundingClientRect();
      const footer = cell.closest('dialog').querySelector('.map-extras').getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return { focused: cell === document.activeElement, hittable: cell.contains(hit), cellBottom: box.bottom, footerTop: footer.top };
    });
    assert.ok(position.focused && position.hittable && position.cellBottom <= position.footerTop,
      `focused hole must be fully above the footer at 320×568: ${JSON.stringify(position)}`);
    console.log('PASS 320×568: the selected hole is visible and reachable after claiming the permit');
  } finally {
    await page.close();
  }
}

await withBrowser(async browser => {
  await checkShortPortraitMap(browser);
  for (const viewport of [
    { width: 1200, height: 800 },
    { width: 320, height: 720 },
    { width: 720, height: 320 },
  ]) {
    const qa = await practicePage(browser, { mobile: viewport.width !== 1200, viewport });
    const { page, press, tray, enter, errors, findFish, waitForBite, tick, status } = qa;
    const dialog = page.locator('.fishing-map');
    const cell = id => dialog.locator(`[data-map-cell="${id}"]`);
    const moveHole = tray.locator('[data-open-map]');
    const confirm = page.locator('.fishing-end-attempt');
    const progress = tray.locator('[data-run-progress]');
    const feedback = page.getByRole('meter', { name: 'Reel feedback' });

    await enter('Campaign');
    await findFish({ species: 'perch' });
    assert.equal(await tray.locator('.fishing-countdown').isVisible(), false);
    await press(moveHole, 'Enter');
    await dialog.waitFor();
    await checkMapLayout(dialog, viewport);
    assert.equal(await confirm.isVisible(), false, 'looking for fish has no attempt to abandon');
    assert.match(await dialog.locator('[data-map-budget]').textContent(), /6 of 6/);
    assert.equal(await cell(shore.id).getAttribute('aria-pressed'), 'true');
    assert.equal(await cell(shore.id).getAttribute('data-hole-open'), '');

    const nextReef = await dialog.locator('[data-depth="deep"][data-map-cell]:not([data-guest])').first().getAttribute('data-map-cell');
    await press(cell(nextReef), 'Enter');
    assert.equal(await cell(nextReef).getAttribute('aria-pressed'), 'true');
    assert.equal(await cell(nextReef).getAttribute('data-spot-access'), 'unlocked');
    assert.equal(await dialog.locator('[data-map-drill]').textContent(), 'Walk to hole');
    if (process.env.FISHING_EVIDENCE_DIR) {
      await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/map-${viewport.width}.png` });
    }
    assert.equal(await cell(nextReef).getAttribute('aria-pressed'), 'true');
    await press(dialog.locator('[data-spot-close]'), 'Enter');
    await press(cell(shore.id), 'Enter');
    assert.equal(await dialog.locator('[data-map-drill]').textContent(), 'Fish this hole');
    await press(dialog.locator('[data-map-drill]'), 'Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.fishing-drill:visible').count(), 0);
    assert.match(await progress.textContent(), /1\/6/);

    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    await page.keyboard.press('r');
    assert.match(await status.textContent(), /(?:tap|click or press r repeatedly) to reel/i);
    await press(moveHole, 'Enter');
    await confirm.waitFor();
    assert.match(await confirm.textContent(), /Release this fish/);
    await press(confirm.locator('[data-end-cancel]'), 'Enter');
    assert.match(await progress.textContent(), /1\/6/);
    assert.equal(await feedback.isVisible(), true, 'cancel keeps the same hooked fish');

    await press(moveHole, 'Enter');
    await press(confirm.locator('[data-end-confirm]'), 'Enter');
    await dialog.waitFor();
    assert.match(await dialog.locator('[data-map-budget]').textContent(), /5 of 6/);
    await press(dialog.locator('[data-map-start]'), 'Enter');
    await press(dialog.locator('[data-return-fishing]'), 'Enter');
    assert.match(await progress.textContent(), /2\/6/);
    assert.equal(await feedback.isVisible(), false);
    assert.equal(await tray.locator('[data-wallet]').textContent(), '0 coins', 'release has no catch payout');
    assert.deepEqual(errors, []);
    if (process.env.FISHING_EVIDENCE_DIR) {
      await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/map-play-${viewport.width}.png` });
    }
    await page.close();
  }
});
console.log('PASS: Campaign permit return, open-hole revisit, and release at desktop, portrait and landscape');
