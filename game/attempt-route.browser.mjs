import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const q = await practicePage(browser, { mobile: true });
  const { page, tray, press, findFish } = q;
  const saved = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
  await q.enter('Campaign');
  assert.equal((await saved()).day.attempts?.length ?? 0, 0);
  await q.leave();
  assert.equal((await saved()).day?.attempts?.length ?? 0, 0, 'leaving before Jig preserves all attempts');
  await q.openGame();
  await q.chooseMode('Campaign');
  await findFish();
  const primary = tray.locator('.fishing-action');
  assert.match(await primary.innerText(), /1 attempt/i, 'cost is visible before committing');
  assert.equal(await primary.evaluate(el => {
    const box = el.getBoundingClientRect();
    return box.width >= 44 && box.height >= 44 && el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), true, 'the cost and action remain reachable');
  if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/first-jig-phone.png` });
  assert.equal((await saved()).day.attempts?.length ?? 0, 0, 'scouting costs no attempt');
  await page.keyboard.press('j');
  await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts?.length === 1);
  assert.match(await tray.getByRole('timer').innerText(), /1 attempt used.*search ends in/i);
  if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/first-jig-receipt-phone.png` });
  await page.keyboard.press('j');
  assert.equal((await saved()).day.attempts.length, 1, 'repeated jig keeps one receipt');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal((await saved()).day.attempts.length, 1);
  await q.openGame();
  await q.chooseMode('Campaign');
  assert.match(await tray.locator('[data-run-progress]').innerText(), /2\/6$/);
  assert.deepEqual(q.errors, []);
  await page.close();
  console.log('PASS: pre-Jig exit preserves attempts; first Jig and reload resume at the next slot');
});
