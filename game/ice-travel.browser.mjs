import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1200, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.clock.install();
    await page.goto('http://127.0.0.1:9878/game/ice-travel.css');
    await page.evaluate(async () => {
      const { runIceTravel } = await import('/game/ice-travel.mjs');
      window.calls = [];
      window.trip = runIceTravel({ cell: { id: 'A3', x: 72.8, y: 250 }, modeId: 'snowdog',
        applyArrival: async result => { window.calls.push(result); return window.calls.length === 1 ? { status: 'retry', message: 'Please retry' } : { status: 'arrived', creditedCoins: 1, balance: 77 }; } });
    });
    const dialog = page.getByRole('dialog', { name: 'Crossing the ice' });
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Steer left' }).count(), 1);
    await page.keyboard.press('ArrowLeft');
    await dialog.getByRole('button', { name: 'Pause' }).click();
    await page.clock.runFor(1000);
    assert.equal(await dialog.getByRole('heading', { name: 'Paused' }).count(), 1);
    await dialog.getByRole('button', { name: 'Resume' }).click();
    await page.clock.runFor(6500);
    await dialog.getByRole('button', { name: 'Retry arrival' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Back to map' }).isVisible(), false);
    await dialog.getByRole('button', { name: 'Retry arrival' }).click();
    assert.equal(await dialog.getByText('1 coin banked · 77 coins in wallet').count(), 1);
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
