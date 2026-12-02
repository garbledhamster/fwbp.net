import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { page, tray, enter, tick, errors } = await practicePage(browser);
  await enter('Campaign');
  await page.keyboard.press('ArrowDown');
  await tick(500);
  await page.keyboard.press('j');
  await tick(1800);
  assert.match(await tray.getByRole('status').innerText(), /no response in view.*another depth/i);
  assert.equal(await tray.getByRole('button', { name: 'Reel up' }).isVisible(), true);
  assert.deepEqual(errors, []);
  await page.close();
});
console.log('PASS: unanswered Jig gives a non-speculative next step and Reel up remains available');
