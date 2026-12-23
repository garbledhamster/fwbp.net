import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { page, tray, enter, tick, errors } = await practicePage(browser);
  await enter('Campaign');
  await page.keyboard.press('ArrowDown');
  await tick(500);
  await page.keyboard.press('j');
  await tick(1800);
  assert.match(await tray.getByRole('status').innerText(), /move (up|down) toward a fish, then jig again/i);
  assert.equal(await tray.getByRole('button', { name: 'Reel up' }).isVisible(), true);
  // Simulate all fish outside the visible scene; hidden fish must not guide aim.
  await page.locator('.fishing-swimmer').evaluateAll(nodes => nodes.forEach(node => { node.hidden = true; }));
  await page.keyboard.press('j');
  await tick(1800);
  assert.equal(await page.locator('.fishing-swimmer:not([hidden])').count(), 0, 'the controlled fish remain hidden');
  assert.match(await tray.getByRole('status').innerText(), /no response in view.*another depth/i);
  assert.deepEqual(errors, []);
  await page.close();
  const natural = await practicePage(browser);
  await natural.enter('Campaign');
  let noFish = false;
  for (let step = 0; step < 30; step++) {
    await natural.page.keyboard.press('ArrowDown');
    await natural.tick(400);
    const visible = await natural.page.locator('.fishing-swimmer').evaluateAll(nodes => nodes.filter(el => {
      const r = el.getBoundingClientRect();
      const bottom = document.querySelector('.fishing-tray').getBoundingClientRect().top;
      return !el.hidden && r.left + r.width / 2 >= 0 && r.left + r.width / 2 < innerWidth && r.top + r.height / 2 >= 0 && r.top + r.height / 2 < bottom;
    }).length);
    if (!visible) { noFish = true; break; }
  }
  assert.ok(noFish, 'ordinary depth movement reaches water with no fish in view');
  assert.match(await natural.tray.getByRole('status').innerText(), /explore another depth to find fish/i);
  await natural.page.keyboard.press('j');
  await natural.tick(1800);
  const cue = await natural.tray.getByRole('status').innerText();
  if (/coming to the jig/i.test(cue)) {
    const visible = await natural.page.locator('.fishing-swimmer').evaluateAll(nodes => nodes.some(el => {
      const r = el.getBoundingClientRect();
      const bottom = document.querySelector('.fishing-tray').getBoundingClientRect().top;
      return !el.hidden && r.left + r.width / 2 >= 0 && r.left + r.width / 2 < innerWidth && r.top + r.height / 2 >= 0 && r.top + r.height / 2 < bottom;
    }));
    assert.ok(visible, 'an approaching fish must be visible');
  } else assert.match(cue, /no response in view.*another depth/i);
  assert.deepEqual(natural.errors, []);
  await natural.page.close();
});
console.log('PASS: unanswered Jig gives a non-speculative next step and Reel up remains available');
