import assert from 'node:assert/strict';
import { finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height, mobile, reduced, bait] of [
    [1200, 760, false, false, 'Hot dog'],
    [320, 640, true, true, 'Sucker minnow'],
    [720, 320, true, false, 'Hot dog'],
  ]) {
    const { page, press, enter, tick, errors } = await practicePage(browser, {
      viewport: { width, height }, mobile,
      configure: page => page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' }),
    });
    const shot = async name => {
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({
        path: process.env.FISHING_EVIDENCE_DIR + '/tip-' + width + '-' + name + '.png',
      });
    };
    const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const button = page.locator('[data-tip-up]');
    const panel = page.locator('.tip-panel[open]');
    const choose = name => press(panel.getByRole('button', { name, exact: true }), 'Enter');
    const stage = name => page.locator('.tip-panel[data-step="' + name + '"]').waitFor();
    page.setDefaultTimeout(10000);
    try {
      await enter('Campaign', 'A3');
      await shot('controls');
      await press(button, 'Enter');
      await choose('Drill nearby hole');
      await finishDrilling(page);
      await stage('bait');
      await shot('bait');
      assert.deepEqual(await panel.locator('.tip-controls button').allTextContents(), ['Hot dog', 'Sucker minnow']);
      await choose(bait);
      await panel.waitFor({ state: 'hidden' });
      await tick(300);
      const armed = await profile();
      assert.equal(armed.day.tipHole, 'A3');
      assert.equal(armed.day.attempts?.length ?? 0, 0);
      await press(button, 'Enter');
      await stage('waiting');
      await tick(12500);
      await choose('Back to fishing');
      await tick(300);
      assert.equal(await button.locator('span').textContent(), 'Set · A3', 'the paused outing never trips the flag');
      await tick(12000);
      await page.locator('[data-tip-up][data-flag-up]').waitFor();
      await shot('flag');
      await press(button, 'Enter');
      await stage('flag');
      await choose('Run to flag');
      if (!reduced) {
        await stage('running');
        await tick(650);
        await shot('running');
        await tick(950);
      }
      await stage('pull');
      for (let i = 0; i < 3; i++) await choose('Pull line');
      await shot('pull');
      assert.equal((await profile()).day.attempts?.length ?? 0, 0);
      await choose('Pull line');
      await stage('landed');
      await shot('landed');
      const saved = await profile();
      assert.equal(saved.day.attempts.length, 1);
      assert.equal(saved.day.catchKeys.length, 1);
      assert.equal(saved.day.tipUp, undefined);
      assert.deepEqual(saved.day.rosters, armed.day.rosters);
      assert.equal(saved.landedFish[saved.day.catchKeys[0]].tipBait, bait === 'Hot dog' ? 'hotdog' : 'sucker');
      await choose('Keep fishing');
      await tick(300);
      await press(button, 'Enter');
      await stage('bait');
      await choose('Back to fishing');
      assert.deepEqual(errors, []);
      console.log('PASS', width, height, bait, 'drill, pause, flag, approach, pull, save and reuse');
    } catch (e) {
      console.log(width, errors, await panel.allTextContents());
      await shot('failure');
      throw e;
    } finally { await page.close(); }
  }
});
