import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext();
  try {
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    await Promise.all([a.goto('http://127.0.0.1:9867/'), b.goto('http://127.0.0.1:9867/')]);
    const command = (page, input) => page.evaluate(async input => (await import('./game/profile.mjs')).applyProfile(input), input);
    const started = await command(a, { type: 'begin-day' });
    const dayId = started.profile.day.id;
    const receipt = { type: 'commit-attempt', dayId, key: 'outing:0', index: 0 };
    const writes = await Promise.all([command(a, receipt), command(b, receipt)]);
    assert.deepEqual(writes.map(x => x.status).sort(), ['attempt-committed', 'attempt-current']);
    assert.deepEqual(writes[1].profile.day.attempts, ['outing:0']);
    const stale = await command(b, { ...receipt, key: 'other:0' });
    assert.equal(stale.status, 'attempt-stale');
    await a.reload();
    const again = await command(a, receipt);
    assert.equal(again.status, 'attempt-current');
    for (let index = 1; index < 6; index++) {
      assert.equal((await command(a, { ...receipt, key: `outing:${index}`, index })).status, 'attempt-committed');
    }
    assert.equal((await command(b, { ...receipt, key: 'outing:6', index: 6 })).status, 'invalid');
    const ended = await command(a, { type: 'end-day', dayId });
    assert.equal(ended.status, 'day-ended');
    assert.equal((await command(a, receipt)).status, 'stale-day');
    assert.equal((await command(a, { type: 'begin-day' })).profile.day.attempts, undefined);
    console.log('PASS: six outing receipts serialize, deduplicate and survive reload');
  } finally { await context.close(); }
});
