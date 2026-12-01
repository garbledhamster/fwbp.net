import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext();
  try {
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
    await Promise.all([a.goto(url), b.goto(url)]);
    // Both open pages have passed their startup recovery boundary before the failed catch.
    await Promise.all([a, b].map(page => page.evaluate(() => import('./game/fishing.mjs?v=day-recap'))));
    const setup = await a.evaluate(async () => {
      const { applyProfile } = await import('./game/profile.mjs');
      const { loadProfile } = await import('./game/profile.mjs');
      const initial = await loadProfile();
      await applyProfile({ type: 'buy', id: 'starter-license', revision: initial.revision });
      const started = await applyProfile({ type: 'begin-day' });
      const opened = await applyProfile({ type: 'open-hole', dayId: started.profile.day.id, cellId: 'A3' });
      return opened.profile.day;
    });
    const entry = setup.rosters.A3[0];
    const fish = { speciesId: entry.speciesId, points: 10, quality: 1.25, length: 9.5, age: 3, offense: 4, grade: 'Trophy', hook: { id: 'starter-hook', name: 'Starter hook' }, line: { id: 'starter-line', name: 'Starter line' } };
    const command = { type: 'award', key: 'interrupted:0', mode: 'campaign', outcome: 'landed', speciesId: entry.speciesId, catch: fish, dayId: setup.id, cellId: 'A3', fishKey: entry.key };
    await a.evaluate(async command => {
      const { saveLandingWithRecovery } = await import('./game/profile.mjs');
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const request = put.call(this, value, ...args);
        if (value.landedFish?.[command.key]) queueMicrotask(() => this.transaction.abort());
        return request;
      };
      try { await saveLandingWithRecovery(command); throw Error('expected interruption'); }
      catch (error) { if (error.message === 'expected interruption') throw error; window.recoveryError = error.message; }
      finally { IDBObjectStore.prototype.put = put; }
    }, command);
    const readOnly = await a.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    assert.equal(readOnly.landedFish?.['interrupted:0'], undefined, 'normal reads never retry a failed save');
    assert.equal(await a.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 1, await a.evaluate(() => window.recoveryError));
    await a.reload();
    await a.waitForFunction(async key => Boolean((await (await import('./game/profile.mjs')).loadProfile()).landedFish[key]), command.key);
    const load = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const [first, second] = await Promise.all([load(a), load(b)]);
    for (const profile of [first, second]) {
      assert.deepEqual(profile.landedFish['interrupted:0'], fish);
      assert.deepEqual(Object.keys(profile.awards), ['interrupted:0']);
      assert.ok(profile.fishRewards[entry.speciesId].coins > 0);
      assert.equal(profile.day.rosters.A3.length, setup.rosters.A3.length - 1);
      assert.ok(!profile.day.rosters.A3.some(fish => fish.key === entry.key));
      assert.deepEqual(profile.catchLocations['interrupted:0'], { cellId: 'A3', speciesId: entry.speciesId });
    }
    assert.equal(await a.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 0);
    const last = await load(a);
    assert.deepEqual(last.fishRewards, first.fishRewards);
    console.log('PASS: interrupted exact specimen recovers once across tabs and reload');
  } finally { await context.close(); }
});
