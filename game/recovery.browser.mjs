import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext();
  try {
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
    await Promise.all([a.goto(url), b.goto(url)]);
    // Both open pages have passed their startup recovery boundary before the failed catch.
    await Promise.all([a, b].map(page => page.locator('.fishing-title').waitFor({ state: 'attached' })));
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
    const blocked = await b.evaluate(async dayId => (await import('./game/profile.mjs')).applyProfile({ type: 'end-day', dayId }), setup.id);
    assert.equal(blocked.status, 'recovery-pending', 'another tab cannot end the day while its durable catch is unsettled');
    assert.equal(blocked.profile.day.id, setup.id);
    await a.evaluate(command => {
      const validKey = 'fwbp:pending-landing:' + command.key;
      const valid = localStorage.getItem(validKey);
      localStorage.removeItem(validKey);
      localStorage.setItem('fwbp:pending-landing:malformed', '{');
      localStorage.setItem('fwbp:pending-landing:stale:0', JSON.stringify({ ...command, key: 'stale:0', dayId: 'closed-day' }));
      localStorage.setItem(validKey, valid);
    }, command);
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
    // Equivalent to a process exit after the ledger commits and before it can
    // acknowledge the catch: restore the exact saved journal and reopen.
    await a.evaluate(command => localStorage.setItem('fwbp:pending-landing:' + command.key, JSON.stringify(command)), command);
    await a.reload();
    await a.waitForFunction(key => !localStorage.getItem('fwbp:pending-landing:' + key), command.key);
    const recoveredCommit = await load(a);
    for (const field of ['coins', 'awards', 'fishRewards', 'landedFish', 'day', 'goalCatches', 'campaignCatchRewards']) {
      assert.deepEqual(recoveredCommit[field], first[field], `a committed catch stays exact after acknowledgement loss: ${field}`);
    }
    assert.equal(await a.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 2, 'unresolved stale and malformed journals remain');
    const ended = await b.evaluate(async dayId => (await import('./game/profile.mjs')).applyProfile({ type: 'end-day', dayId }), setup.id);
    assert.equal(ended.status, 'day-ended', 'unrelated stale and malformed entries do not block this day');
    assert.deepEqual(ended.profile.dayRecap.catchKeys, [command.key]);
    assert.deepEqual((await load(a)).fishRewards, first.fishRewards);
    const late = { ...command, key: 'late:0' };
    const lateStatus = await a.evaluate(async command => (await import('./game/profile.mjs')).saveLandingWithRecovery(command), late);
    assert.equal(lateStatus.status, 'stale-day', 'an already closed day is not silently reassigned');
    assert.ok(await a.evaluate(() => localStorage.getItem('fwbp:pending-landing:late:0')), 'the late specimen remains pending');
    const reset = await a.evaluate(async () => {
      const { applyProfile, loadProfile, recoverPendingLandings } = await import('./game/profile.mjs');
      const profile = await loadProfile();
      const restarted = await applyProfile({ type: 'start-over', revision: profile.revision });
      try { await recoverPendingLandings(); } catch { /* malformed evidence remains */ }
      return restarted;
    });
    assert.equal(reset.status, 'restarted');
    assert.equal(await a.evaluate(() => localStorage.getItem('fwbp:pending-landing:late:0')), null, 'explicit Start over invalidates older journals');
    assert.equal(await a.evaluate(() => localStorage.getItem('fwbp:pending-landing:malformed')), null, 'explicit Start over removes unreadable journals too');
    assert.deepEqual(reset.profile.awards, {});
    console.log('PASS: interrupted and committed specimens recover once across tabs and reload');
  } finally { await context.close(); }
});
