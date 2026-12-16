import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const { page, openGame, press, errors } = await practicePage(context, { mobile: true });
  const map = page.locator('.fishing-map[open]');
  const daily = map.getByRole('region', { name: 'Perch progress' });
  const status = daily.locator('[data-daily-progress]');
  const claim = daily.getByRole('button', { name: 'Collect 15 coins' });
  const command = input => page.evaluate(async input => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    return input ? applyProfile(input) : loadProfile();
  }, input);
  const openMap = async () => {
    try { await openGame(); } catch (error) {
      throw new Error(await page.locator('[data-load-message]').textContent(), { cause: error });
    }
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await map.waitFor();
    await press(map.locator('[data-quest-toggle]'));
  };
  const backToOutings = async () => {
    if (await daily.isVisible()) await press(map.locator('#map-quest [data-info-close]'));
    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-map-main]'), 'Enter');
    await page.getByRole('dialog', { name: 'Choose an outing' }).waitFor();
  };

  const initial = await command();
  const permit = await command({ type: 'buy', id: 'starter-license', revision: initial.revision });
  assert.equal(permit.status, 'bought');
  await openMap();
  await status.filter({ hasText: '0 of 2 yellow perch' }).waitFor();
  await press(daily.getByRole('button', { name: 'Show a perch spot' }));
  assert.ok(await daily.isHidden());
  const lead = await page.evaluate(async () => {
    const { loadProfile, dailyQuestLead } = await import('./game/profile.mjs');
    return dailyQuestLead(await loadProfile()).cellId;
  });
  assert.ok(lead);
  assert.equal(await map.locator('[data-map-cell][aria-pressed="true"]').getAttribute('data-map-cell'), lead);
  assert.equal((await command()).day.opened.length, 0, 'choosing the lead does not drill a hole');

  for (const key of ['daily-lead:0', 'daily-lead:1']) {
    const result = await command({
      type: 'award', key, mode: 'campaign', outcome: 'landed', speciesId: 'perch',
      catch: {
        points: 10, speciesId: 'perch', length: 8, age: 4, offense: 8,
        quality: 1, grade: 'Standard',
        line: { id: 'starter-line', name: 'Starter line' },
        hook: { id: 'starter-hook', name: 'Standard hooks' },
      },
    });
    assert.equal(result.status, 'awarded');
  }
  await backToOutings();
  await openMap();
  await status.filter({ hasText: '2 of 2 yellow perch' }).waitFor();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (profile, ...args) {
      const result = put.call(this, profile, ...args);
      if (profile.dailyQuest?.claimed) {
        IDBObjectStore.prototype.put = put;
        queueMicrotask(() => this.transaction.abort());
      }
      return result;
    };
  });
  await press(claim);
  await daily.getByText('Couldn’t collect yet. Try again.').waitFor();
  assert.equal((await command()).coins, 0);
  const second = await context.newPage();
  await second.clock.setFixedTime(await page.evaluate(() => Date.now()));
  await second.goto(page.url(), { waitUntil: 'domcontentloaded' });
  const [otherClaim] = await Promise.all([
    second.evaluate(async () => (await import('./game/profile.mjs')).applyProfile({ type: 'collect-quest' })),
    press(claim),
  ]);
  assert.ok(['claimed', 'nothing-to-claim'].includes(otherClaim.status));
  await second.close();
  await status.filter({ hasText: '15 coins collected' }).waitFor();
  assert.equal((await command()).coins, 15);
  assert.equal((await command({ type: 'collect-quest' })).status, 'nothing-to-claim');

  await page.reload({ waitUntil: 'load' });
  await openMap();
  await status.filter({ hasText: '15 coins collected' }).waitFor();
  await page.clock.setFixedTime(new Date('2026-01-03T18:00:00Z'));
  await backToOutings();
  await openMap();
  await status.filter({ hasText: '0 of 2 yellow perch' }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});
console.log('PASS: Campaign shows a perch lead and daily progress, retries and collects once with another tab, and resets after date rollover');
