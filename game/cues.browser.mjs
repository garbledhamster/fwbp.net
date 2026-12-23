import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

async function checkBite(browser) {
  const { enter, page, action, status, timing, press, tick, errors, findFish, waitForBite, reelToHole } = await practicePage(browser);
  const keyboard = page.keyboard;
  const cue = () => status.textContent();
  const tabTo = async target => {
    for (let i = 0; i < 24 && !await target.evaluate(el => el === document.activeElement); i++) await keyboard.press('Tab');
    assert.ok(await target.evaluate(el => el === document.activeElement), 'control is reachable by keyboard');
  };
  await enter();
  assert.equal(await page.locator(':focus').textContent(), 'Menu');
  await findFish();
  await tabTo(page.locator('[data-lure="spoon"]'));
  await keyboard.press('Space'); // Select Spoon for the perch.
  await tabTo(action);
  assert.equal(await action.evaluate(el => el === document.activeElement), true);
  await keyboard.press('Enter');
  await tick(200);
  assert.match(await cue(), /backed off.*another lure/i);
  assert.equal(await timing.isHidden(), true);

  await keyboard.press('Enter');
  assert.match(await cue(), /give the line a moment/i);
  await tick(260);
  await keyboard.press('r');
  await tick(3000);
  await action.filter({hasText: /Lower lure/}).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-lure="jig"]')?.disabled === false);
  await tabTo(page.locator('[data-lure="jig"]'));
  await keyboard.press('Space'); // Select Jig for the perch.
  await findFish();
  await tabTo(action);

  await keyboard.press('Enter');
  await waitForBite();
  assert.match(await cue(), /wait.*hook/i);
  assert.equal(await timing.isVisible(), true);
  await page.evaluate(() => {
    const live = document.querySelector('.fishing-status');
    window.cueUpdates = [];
    new MutationObserver(() => window.cueUpdates.push(live.textContent)).observe(live, { childList: true, subtree: true });
  });
  await keyboard.down('Enter');
  await keyboard.down('Enter'); // Repeating a held key must not set the hook.
  await keyboard.up('Enter');
  assert.match(await cue(), /too early.*wait/i);
  assert.equal(await page.getByRole('meter', { name: 'Reel feedback' }).isVisible(), false);
  await tick(3500);
  assert.match(await cue(), /hook window passed|slipped the hook/i);
  assert.equal(await timing.isHidden(), true);
  const updates = await page.evaluate(() => window.cueUpdates);
  assert.ok(updates.some(text => /too early/i.test(text)) && updates.some(text => /hook now/i.test(text)) &&
    updates.some(text => /hook window passed|slipped the hook/i.test(text)), 'live feedback announces early, hook, and missed states');

  await tick(260);
  await tabTo(action);
  await keyboard.press('Enter');
  await waitForBite();
  await tick(700);
  assert.match(await cue(), /hook now.*set hook/i);
  await keyboard.press('r');
  await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
  await reelToHole({ keyboard: true });
  await action.filter({ hasText: /^Fish again$/ }).waitFor();
  assert.match(await cue(), /yellow perch landed.*practice only/i);
  await tick(1500); // Finish the landing reveal before starting a new attempt.
  await press(action); // Finish the practice result before pausing the new attempt.
  await action.filter({hasText: /Lower lure/}).waitFor();
  await keyboard.press('Escape');
  await press(page.locator('.fishing-pause').getByRole('button', { name: 'Leave outing', exact: true }));
  await page.getByRole('dialog', { name: 'Tutorial', exact: true }).waitFor();
  await enter();
  assert.equal(await timing.isHidden(), true, 'restarting practice does not retain the old bite');
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  await checkBite(browser);
  const q = await practicePage(browser);
  try {
    await q.enter('Campaign');
    await q.page.keyboard.press('ArrowDown');
    await q.tick(500);
    await q.page.keyboard.press('j');
    await q.tick(1800);
    await q.page.locator('.fishing-swimmer').evaluateAll(nodes => nodes.forEach(node => { node.hidden = true; }));
    await q.page.keyboard.press('j');
    await q.tick(1800);
    assert.equal(await q.page.locator('.fishing-swimmer:not([hidden])').count(), 0, 'controlled fish remain hidden');
    assert.match(await q.status.textContent(), /no response in view.*another depth/i, 'hidden fish do not reveal their response');
    assert.deepEqual(q.errors, []);
  } finally { await q.page.close(); }
});
console.log('PASS: keyboard bite, visible refusal, retry, and hidden-fish guidance');
