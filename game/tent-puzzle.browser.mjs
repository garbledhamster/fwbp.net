import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1200, height: 720 }]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 500, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9879/');
    await page.evaluate(async () => {
      const { openTentPuzzle } = await import('/game/tent-puzzle-view.mjs');
      const { applyTentAction } = await import('/game/tent-puzzle.mjs');
      window.saved = { revision: 1, saveEpoch: 'e', coins: 10, day: { id: 'd' } };
      window.openPuzzle = () => openTentPuzzle({ act: async action => {
        const result = applyTentAction(window.saved, { ...action, dayId: 'd', saveEpoch: 'e' }, () => null);
        window.saved = result.profile; return result;
      }});
      window.openPuzzle();
    });
    const dialog = page.getByRole('dialog', { name: 'Tackle tent' });
    await dialog.getByRole('button', { name: 'Help set up' }).click();
    await dialog.getByText('Supplies laid out', { exact: true }).waitFor();
    assert.equal(await dialog.locator('[data-tile]').count(), 25);
    const tileNames = () => dialog.locator('[data-tile]').evaluateAll(tiles => tiles.map(tile => tile.getAttribute('aria-label')));
    const original = await tileNames();
    for (const name of ['tent poles', 'tarp', 'ice anchors', 'guyline']) {
      assert.ok(original.some(label => label.endsWith(name)), `missing ${name} on the test board`);
    }
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('.tent-puzzle [data-tile] img')];
      return images.length === 25 && images.every(img => img.complete && img.naturalWidth > 0);
    });
    await dialog.getByRole('button', { name: 'Return to walk' }).click();
    await page.evaluate(() => { window.openPuzzle(); });
    await dialog.locator('[data-tile]').first().waitFor();
    assert.deepEqual(await tileNames(), original);
    await dialog.locator('[data-tile]').first().focus();
    await page.keyboard.press('Space');
    assert.equal(await dialog.locator('[data-tile]').first().getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    assert.match(await dialog.locator('[data-notice]').innerText(), /match|supplies|coins/i);
    await dialog.getByRole('button', { name: 'Reshuffle board' }).click();
    assert.equal(await dialog.locator('[data-tile]').count(), 25);
    for (const [progress, label] of [[3, 'Poles standing'], [8, 'Pull the canvas tight'], [12, 'Tent anchored']]) {
      await dialog.getByRole('button', { name: 'Return to walk' }).click();
      await page.evaluate(value => {
        window.saved.day.tentChoice.progress = value;
        window.saved.day.tentChoice.won = value >= window.saved.day.tentChoice.goal;
        void window.openPuzzle();
      }, progress);
      await dialog.getByText(label, { exact: true }).waitFor();
      await page.waitForFunction(() => {
        const art = document.querySelector('.tent-puzzle [data-build] img');
        return art?.complete && art.naturalWidth > 0;
      });
    }
    assert.equal(await dialog.locator('[data-tile]').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
