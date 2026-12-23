import assert from 'node:assert/strict';
import { packDayGear, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const context = await browser.newContext();
  try {
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
    await Promise.all([a.goto(url, { waitUntil: 'domcontentloaded' }), b.goto(url, { waitUntil: 'domcontentloaded' })]);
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
    assert.equal((await command(a, { type: 'begin-day' })).status, 'packing-pending');
    await a.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }).click();
    await a.getByRole('button', { name: 'Start Game', exact: true }).click({ timeout: 15000 });
    await a.getByRole('dialog', { name: 'Choose an outing' }).getByRole('button', { name: 'Campaign', exact: true }).click();
    await packDayGear(a, locator => locator.click());
    await a.getByRole('dialog', { name: 'Day Recap' }).waitFor();
    assert.equal((await command(a, { type: 'begin-day' })).status, 'recap-pending');
    const next = await command(a, { type: 'next-day', dayId });
    assert.equal(next.status, 'day-started');
    assert.notEqual(next.profile.day.id, dayId);
    assert.equal(next.profile.day.attempts, undefined, 'the new day carries no old attempt receipts');
    assert.equal((await command(b, receipt)).status, 'stale-day', 'the old day stays stale after the new day begins');
    console.log('PASS: six outing receipts serialize, deduplicate and survive reload');
  } finally { await context.close(); }
});
