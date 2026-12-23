import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

async function checkDialogue(browser, mobile) {
  const { leave, page, tray, status, enter, action, button, press, tick, findFish, waitForBite, reelToHole, errors } =
    await practicePage(browser, { mobile });
  if (mobile) await page.setViewportSize({ width: 320, height: 568 });
  const speech = tray.locator('.fishing-speech');
  const portrait = tray.locator('.fishing-portrait img');
  const path = page.locator('.fishing-line-path');
  const fish = page.locator('.fishing-swimmer[data-species="muskie"]');
  const evidence = process.env.FISHING_DIALOGUE_EVIDENCE_DIR;
  const capture = async name => {
    if (!evidence) return;
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: join(evidence, `${mobile ? 'phone' : 'desktop'}-${name}.png`) });
  };
  const lineLength = () => path.evaluate(el => el.getTotalLength());
  const expectPortrait = async name => {
    const loaded = await portrait.evaluate(async (el, name) => {
      await el.decode();
      return el.currentSrc.endsWith(`/bryan-${name}.webp`);
    }, name);
    assert.ok(loaded, `Bryan uses his ${name} portrait`);
  };

  await enter();
  assert.equal(await portrait.isVisible(), true, 'Bryan is visible in a framed portrait during play');
  await expectPortrait('front-facing');
  await findFish(); // The current game starts at the surface; lower to the fish before retracting.
  const extended = await lineLength();
  assert.ok(extended > 20, 'the line is lowered before testing retraction');
  for (let attempt = 0; attempt < 12 && await lineLength() >= extended / 2; attempt++) {
    if (mobile) {
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 145 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 70 }] });
      await page.waitForTimeout(160);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    } else await page.keyboard.press('ArrowUp');
    await tick(450);
  }
  assert.equal(await page.locator('.fishing-line').isVisible(), true);
  assert.ok(await lineLength() > 5 && await lineLength() < extended / 2, 'the rig retracts but stays visible at the hole');

  await findFish();
  await press(action);
  await waitForBite();
  await tick(3500); // Let the hook window pass rather than buffering an early input.
  assert.match(await status.textContent(), /hook window passed|slipped the hook/i);
  assert.match(await action.textContent(), /jig|try again/i);
  await expectPortrait('leaning-in');
  await capture('slipped');
  await tick(260);
  await press(action);
  await waitForBite();
  await tick(700);
  await page.keyboard.press('r');
  await reelToHole();
  // Solo Practice finishes with a temporary catch and a Fish again action.
  await action.filter({ hasText: /^Fish again$/ }).waitFor();
  assert.match(await status.textContent(), /yellow perch landed.*practice only/i);
  await expectPortrait('walleye-portrait');
  await capture('caught');
  await press(action);

  await findFish();
  await page.locator('.fishing-route').evaluate(el => el.dispatchEvent(new WheelEvent('wheel', { deltaY: 1500, bubbles: true, cancelable: true })));
  await tick(1800);
  await press(action);
  await page.clock.fastForward(30000);
  assert.match(await status.textContent(), /search time ran out/i);
  assert.match(await action.textContent(), /fish again/i);
  await expectPortrait('headshot');
  await capture('expired');
  await leave();

  await page.evaluate(() => {
    const rolls = [.98, .2, .5, .4, .1];
    let draw = 0;
    Math.random = () => rolls[draw++ % rolls.length];
  });
  await enter('Practice', 'Muskie');
  await findFish();
  await press(action);
  await tick(200);
  assert.match(await status.textContent(), /backed off/i);
  assert.equal(await fish.getAttribute('data-swim'), 'away', 'the visible fish backs away from the wrong lure');
  await tick(400);
  await press(action);
  await tick(200);
  assert.match(await status.textContent(), /that fish spooked and swam off/i);
  assert.match(await action.textContent(), /fish again/i);
  await tick(5000);
  assert.equal(await fish.count(), 0, 'the spooked Solo Practice fish leaves the scene');
  assert.match(await status.textContent(), /fish swam away.*fish again/i, 'settled guidance offers another fish');
  await action.filter({ hasText: /^Fish again$/ }).waitFor();
  await press(action);
  await action.filter({ hasText: /lower|jig/i }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  for (const mobile of [false, true]) await checkDialogue(browser, mobile);
});
console.log('PASS: Bryan dialogue, outcome portraits, lure retraction, and fish retreat on desktop and touch.');
