import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext();
  try {
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
    await Promise.all([a.goto(url), b.goto(url)]);
    const fish = { speciesId: 'perch', points: 10, quality: 1.25, length: 9.5, age: 3, offense: 4, grade: 'Trophy', hook: { id: 'starter-hook', name: 'Starter hook' }, line: { id: 'starter-line', name: 'Starter line' } };
    const command = { type: 'award', key: 'interrupted:0', mode: 'campaign', outcome: 'landed', speciesId: 'perch', catch: fish };
    await a.evaluate(async command => {
      const { saveLandingWithRecovery } = await import('./game/profile.mjs');
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const request = put.call(this, value, ...args);
        if (value.landedFish?.[command.key]) queueMicrotask(() => this.transaction.abort());
        return request;
      };
      try { await saveLandingWithRecovery(command); throw Error('expected interruption'); }
      catch (error) { if (error.message === 'expected interruption') throw error; }
      finally { IDBObjectStore.prototype.put = put; }
    }, command);
    await a.reload();
    const load = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const [first, second] = await Promise.all([load(a), load(b)]);
    for (const profile of [first, second]) {
      assert.deepEqual(profile.landedFish['interrupted:0'], fish);
      assert.deepEqual(Object.keys(profile.awards), ['interrupted:0']);
      assert.ok(profile.fishRewards.perch.coins > 0);
    }
    assert.equal(await a.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 0);
    const last = await load(a);
    assert.deepEqual(last.fishRewards, first.fishRewards);
    console.log('PASS: interrupted exact specimen recovers once across tabs and reload');
  } finally { await context.close(); }
});
