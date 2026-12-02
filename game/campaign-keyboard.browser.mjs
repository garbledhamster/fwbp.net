import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const q = await practicePage(browser);
  const { page, tray, tick, errors } = q;
  await page.evaluate(() => {
    window.campaignSoundCount = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) { if (!this.loop) window.campaignSoundCount++; return start.apply(this, args); };
  });
  await q.enter('Campaign');
  const cue = () => tray.locator('.fishing-words').textContent();
  let message = await cue();
  assert.match(message, /down arrow/i);
  for (let i = 0; i < 100 && !/press J or click to jig/i.test(message); i++) {
    if (/up arrow/i.test(message)) await page.keyboard.press('ArrowUp');
    else if (/down arrow/i.test(message)) await page.keyboard.press('ArrowDown');
    await tick(280);
    message = await cue();
  }
  assert.match(message, /press J or click to jig/i, 'the text guides a keyboard player to a fish');
  assert.match(await tray.locator('.fishing-action').innerText(), /1 attempt/i);
  let hooked = false;
  let lure = 1;
  for (let i = 0; i < 300 && !hooked; i++) {
    message = await cue();
    if (/hook now.*press R/i.test(message)) {
      await page.keyboard.press('r');
      await tick(100);
      hooked = await page.getByRole('meter', { name: 'Reel feedback' }).isVisible();
      break;
    }
    if (/backed off/i.test(message)) {
      await page.keyboard.press('r');
      await tick(1500);
      lure = lure % 3 + 1;
      await page.keyboard.press(String(lure));
    } else if (/up arrow/i.test(message)) await page.keyboard.press('ArrowUp');
    else if (/down arrow/i.test(message)) await page.keyboard.press('ArrowDown');
    else if (/press J or click to jig|no response in view/i.test(message) && i % 5 === 0) await page.keyboard.press('j');
    await tick(100);
  }
  assert.equal(hooked, true, `keyboard hook should enter the fight: ${message}`);
  assert.match(await cue(), /press R repeatedly/i);
  assert.ok(await page.evaluate(() => window.campaignSoundCount >= 2), 'bite and hook produce audible cues');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS: normal Campaign keyboard direction, first-Jig warning, hook cue, and fight guidance');
});
