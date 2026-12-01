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
  await page.keyboard.press('j');
  await page.waitForFunction(async () => (await (await import('./game/profile.mjs')).loadProfile()).day.attempts?.length === 1);
  assert.equal(await tray.getByRole('timer').isVisible(), true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal((await saved()).day.attempts.length, 1);
  await q.openGame();
  await q.chooseMode('Campaign');
  assert.match(await tray.locator('[data-run-progress]').innerText(), /2\/6$/);
  assert.deepEqual(q.errors, []);
  await page.close();
  console.log('PASS: pre-Jig exit preserves attempts; first Jig and reload resume at the next slot');
});
