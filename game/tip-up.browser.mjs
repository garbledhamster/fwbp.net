import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [width, height, mobile, reduced, bait] of [
    [1200, 760, false, false, 'Hot dog'],
    [320, 640, true, true, 'Hot dog'],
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
    const stage = name => page.locator('.tip-panel[open][data-step="' + name + '"]').waitFor();
    page.setDefaultTimeout(10000);
    try {
      await enter('Campaign', 'A3');
      await press(page.locator('button[data-lure="hotdog"]'), 'Enter');
      assert.match(await page.locator('[data-rig-art]').getAttribute('href'), /hotdog\.webp$/);
      assert.equal(await page.locator('.fishing-bobber use[href$="#hotdog"]').count(), 0);
      await shot('controls');
      await press(button, 'Enter');
      assert.equal(await page.locator('.fishing-drill[open]').count(), 0);
      await stage('bait');
      assert.equal(await panel.locator('.tip-lake image[href$="hole.webp"]').count(), 1);
      assert.doesNotMatch(await panel.locator('.tip-station').evaluate(el => getComputedStyle(el).backgroundImage), /\/angler\.webp/);
      await shot('bait');
      assert.equal(await panel.locator('.tip-controls img').evaluate(img => img.complete && img.naturalWidth > 0), true);
      await choose('Back to fishing');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await press(button, 'Enter');
      await stage('bait');
      assert.deepEqual(await panel.locator('.tip-controls button').allTextContents(), ['Hot dog']);
      await choose(bait);
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await tick(300);
      const armed = await profile();
      assert.equal(armed.day.tipHole, undefined);
      assert.equal(await page.locator('button[data-lure="minnow"]:visible').count(), 0);
      assert.equal(await page.locator('button[data-lure="hotdog"]:visible').count(), 1);
      assert.equal(await page.locator('button[data-lure="hotdog"]').isDisabled(), true);
      assert.equal(armed.day.attempts?.length ?? 0, 0);
      assert.equal(await page.locator('.fishing-line').evaluate(el => getComputedStyle(el).visibility), 'hidden');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('j');
      const competing = await page.evaluate(async () => (await import('./game/profile.mjs')).applyProfile({ type: 'commit-attempt', dayId: (await (await import('./game/profile.mjs')).loadProfile()).day.id, key: 'competing-tab:0', index: 0 }));
      assert.equal(competing.status, 'tip-busy');
      await press(button, 'Enter');
      await stage('waiting');
      await choose('Pick up tip-up');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      assert.equal((await profile()).day.tipUp, undefined);
      assert.equal(await page.locator('button[data-lure="hotdog"]').isEnabled(), true);
      await press(button, 'Enter');
      await choose('Hot dog');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await press(button, 'Enter');
      await stage('waiting');
      await tick(12500);
      await choose('Back to fishing');
      await tick(300);
      assert.equal(await button.locator('span').textContent(), 'Set · A3', 'the paused outing never trips the flag');
      await tick(12000);
      await page.locator('[data-tip-up][data-flag-up]').waitFor();
      await page.getByText(/Flag up!.*pull/i).first().waitFor();
      await shot('flag');
      await press(button, 'Enter');
      await stage('flag');
      await choose('Pull the line');
      await stage('pull');
      for (let i = 0; i < 3; i++) await choose('Pull line');
      await shot('pull');
      assert.equal((await profile()).day.attempts?.length ?? 0, 0);
      await choose('Pull line');
      await stage('landed');
      assert.ok(await panel.locator('.tip-catch img').evaluate(img => img.complete && img.naturalWidth > 0));
      await shot('landed');
      const saved = await profile();
      assert.equal(saved.day.attempts.length, 1);
      assert.equal(saved.day.catchKeys.length, 1);
      assert.equal(saved.day.tipUp, undefined);
      assert.deepEqual(saved.day.rosters, armed.day.rosters);
      assert.equal(saved.landedFish[saved.day.catchKeys[0]].tipBait, 'hotdog');
      await choose('Keep fishing');
      await tick(300);
      await press(button, 'Enter');
      await stage('bait');
      await choose('Back to fishing');
      assert.deepEqual(errors, []);
      console.log('PASS', width, height, bait, 'shared hole, pause, flag, pull, save and reuse');
    } catch (e) {
      console.log(width, errors, await panel.allTextContents());
      await shot('failure');
      throw e;
    } finally { await page.close(); }
  }
});
