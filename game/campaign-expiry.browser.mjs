import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { page, action, button, status, tray, enter, findFish, press, waitForBite } =
    await practicePage(browser);
  await enter('Campaign');
  await press(button('Menu'), 'Enter');
  const pause = page.getByRole('dialog', { name: 'Paused' });
  assert.match(await pause.getByRole('button', { name: 'Leave outing' }).getAttribute('aria-describedby') ?? '',
    /pause-day/, 'Leave outing explains how it affects the Campaign day');
  await pause.getByText(/Leave outing ends this day/i).waitFor();
  await press(pause.getByRole('button', { name: 'Resume fishing' }), 'Enter');
  await pause.waitFor({ state: 'hidden' });

  await findFish({ species: 'perch' });
  await page.keyboard.press('j');
  await waitForBite();
  await page.clock.fastForward(31000);
  await action.getByText('Next fish', { exact: true }).waitFor();
  assert.match(await status.textContent(), /search time ran out.*next fish/i);
  assert.match(await tray.locator('[data-run-progress]').textContent(), /1\/6$/);

  await page.clock.fastForward(20 * 60 * 1000);
  await action.getByText('Day Recap', { exact: true }).waitFor();
  assert.match(await status.textContent(), /outing time ran out.*Day Recap/i);
  assert.equal(await tray.getByRole('timer').isVisible(), false);
  await press(action, 'Enter');
  await packStarterGear(page, press);
  const recap = page.getByRole('dialog', { name: 'Day Recap' });
  await recap.getByText('No fish caught today.').waitFor();
  await press(recap.getByRole('button', { name: 'Start next day' }), 'Enter');
  await page.getByRole('dialog', { name: /Campaign.*Mille Lacs/ }).waitFor();
  await page.close();
});
console.log('PASS: Campaign pause, search and outing expiry, recap and next day');
