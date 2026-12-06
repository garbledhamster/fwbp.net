import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1200, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const start = Date.UTC(2026, 0, 1);
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 1000);
    await page.goto(new URL('game/ice-travel.css', process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9878/').href);
    await page.evaluate(async () => {
      const { runIceTravel } = await import('/game/ice-travel.mjs');
      window.calls = [];
      window.trip = runIceTravel({ cell: { id: 'A3', x: 72.8, y: 250 }, modeId: 'snowdog',
        applyArrival: async result => {
          window.calls.push(result);
          if (window.calls.length === 1) {
            await new Promise(resolve => { window.releaseArrival = resolve; });
            return { status: 'retry', message: 'Please retry' };
          }
          return { status: 'arrived', creditedCoins: 1, balance: 77 };
        } });
    });
    const dialog = page.getByRole('dialog', { name: 'Crossing the ice' });
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Steer left' }).count(), 1);
    await page.keyboard.press('ArrowLeft');
    const progress = dialog.getByRole('progressbar', { name: 'Trip progress' });
    await page.clock.runFor(500);
    const early = Number(await progress.getAttribute('value'));
    await page.clock.fastForward(4000);
    const before = await progress.getAttribute('value');
    assert.ok(Number(before) - early <= 2, 'one late browser frame is capped');
    await dialog.getByRole('button', { name: 'Pause' }).click();
    await page.clock.runFor(1000);
    assert.equal(await dialog.getByRole('heading', { name: 'Paused' }).count(), 1);
    assert.equal(await dialog.locator('[data-controls]').evaluate(element => element.inert), true);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.locator(':focus').textContent(), 'Back to map');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').textContent(), 'Resume');
    await dialog.locator('[data-right]').evaluate(button => { button.focus(); button.click(); });
    assert.equal(await page.locator(':focus').textContent(), 'Resume');
    assert.equal(await progress.getAttribute('value'), before);
    await dialog.getByRole('button', { name: 'Resume' }).click();
    assert.equal(await page.locator(':focus').textContent(), 'Pause');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(7000);
    assert.equal(await progress.getAttribute('value'), before);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.keyboard.press('Escape');
    await page.clock.runFor(8700);
    await dialog.getByRole('heading', { name: 'Arriving at A3' }).waitFor();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').textContent(), 'Arriving at A3');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.releaseArrival());
    await dialog.getByRole('button', { name: 'Retry arrival' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Back to map' }).isVisible(), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').textContent(), 'Back to map');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.locator(':focus').textContent(), 'Retry arrival');
    await dialog.getByRole('button', { name: 'Retry arrival' }).click();
    assert.equal(await dialog.getByText('1 coin banked · 77 coins in wallet').count(), 1);
    assert.equal(await dialog.getByRole('heading', { name: 'Arrived at A3' }).count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator(':focus').textContent(), 'Continue');
    await page.clock.runFor(2100);
    assert.equal((await page.evaluate(() => window.trip)).result, 'arrived');
    const calls = await page.evaluate(() => window.calls);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], calls[1]);
    assert.deepEqual(errors, []);
    await page.evaluate(async () => {
      const { runIceTravel } = await import('/game/ice-travel.mjs');
      window.backTrip = runIceTravel({ cell: { id: 'A3', x: 72.8, y: 250 }, modeId: 'walk', applyArrival: async () => { throw new Error('arrival must not run'); } });
    });
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Back to map' }).click();
    assert.equal((await page.evaluate(() => window.backTrip)).result, 'back');
    assert.deepEqual(errors, []);
    await page.close();
  }
});
console.log('Ice travel phone and desktop interaction checks passed.');
