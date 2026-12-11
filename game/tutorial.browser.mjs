import assert from 'node:assert/strict';
import { join } from 'node:path';
import { lineDepth, practicePage, withBrowser } from './browser-qa.mjs';

async function checkTutorial(browser, input) {
  const mobile = input === 'touch' || input === 'landscape';
  const viewport = input === 'landscape' ? { width: 720, height: 320 } : undefined;
  const { page, tray, action, button, status, enter, press, tick, waitForBite, errors } =
    await practicePage(browser, { mobile, viewport });
  const baseline = await page.evaluate(async () => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    const initial = await loadProfile();
    const { profile: withPermit } = await applyProfile({ type: 'buy', id: 'starter-license', revision: initial.revision });
    const { profile } = await applyProfile({ type: 'begin-day' });
    if (!withPermit.owned.includes('starter-license')) throw new Error('The tutorial fixture needs a Mille Lacs permit.');
    return (await applyProfile({ type: 'open-hole', dayId: profile.day.id, cellId: 'A3', elapsedMs: profile.elapsedMs })).profile;
  });
  const readSave = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
  const cue = () => status.textContent();
  const meter = page.getByRole('meter', { name: 'Reel feedback' });
  const touch = mobile && await page.context().newCDPSession(page);
  const capture = async stage => {
    if (process.env.FISHING_EVIDENCE_DIR) {
      await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `tutorial-${input}-${stage}.png`) });
    }
  };
  async function gesture(direction, distance = 100) {
    const box = await tray.boundingBox();
    const x = 35;
    const y = box.y / 2;
    if (!touch) {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, direction * distance);
    } else {
      const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
      const length = Math.min(distance, Math.floor(box.y / 2) - 8);
      await send('touchStart', [{ x, y }]);
      for (const part of [.25, .5, .75, 1]) {
        await send('touchMove', [{ x, y: y + part * direction * length }]);
      }
      // A held drag settles at the selected depth without a flick.
      await tick(100);
      await send('touchEnd', []);
    }
    await page.waitForTimeout(30);
  }

  const tap = async key => {
    if (input === 'keyboard') return page.keyboard.press(key);
    const y = (await tray.boundingBox()).y * .42;
    if (mobile) await page.touchscreen.tap(32, y);
    else await page.mouse.click(32, y);
  };
  async function findPerch() {
    await page.locator('.fishing-swimmer[data-species="perch"]').waitFor();
    for (let stroke = 0; stroke < 25 && !/to jig/i.test(await cue()); stroke++) {
      const down = !/ up\b/i.test(await cue());
      if (input === 'keyboard') await page.keyboard.press(down ? 'ArrowDown' : 'ArrowUp');
      else await gesture(down ? 1 : -1, 65);
      await tick(460);
    }
    assert.match(await cue(), /to jig/i);
  }
  async function hookPerch() {
    await tap('j');
    await waitForBite();
    assert.match(await cue(), /bite.*wait/i);
    assert.equal(await action.innerText(), 'Wait');
    await action.focus();
    if (input === 'keyboard') {
      await page.keyboard.press('Space');
      assert.match(await cue(), /too early.*wait/i);
      await tick(320);
      await page.keyboard.press('Space');
      assert.match(await cue(), /got it.*wait/i);
      await tick(220);
      await meter.waitFor();
      return;
    }
    await tick(650);
    assert.equal(await action.innerText(), 'Set hook');
    assert.equal(await action.evaluate(el => document.activeElement === el), true);
    assert.match(await cue(), /now.*hook/i);
    await capture('hook');
    await tap('r');
    await meter.waitFor();
    assert.match(await cue(), /keep .* to reel/i);
  }

  async function checkReelLesson() {
    if (mobile) await action.focus();
    await tap('r');
    assert.equal(await meter.getAttribute('data-outcome'), 'hold');
    assert.match(await meter.getAttribute('aria-valuetext'), /held/i);
    assert.match(await cue(), /hold.*resisted.*reel again/i);
    if (mobile) assert.equal(await action.evaluate(el => el === document.activeElement), true,
      'a touch on the water keeps focus on Reel');
    await capture('hold');

    await tick(250);
    const beforeSlip = await lineDepth(page);
    await tap('r');
    await tick(240);
    assert.equal(await meter.getAttribute('data-outcome'), 'slip');
    assert.match(await meter.getAttribute('aria-valuetext'), /slipped/i);
    assert.match(await cue(), /slip.*took line.*reel again/i);
    assert.ok(await lineDepth(page) > beforeSlip, 'the fish takes line during Slip');
    await capture('slip');

    await tick(260);
    assert.match(await cue(), /slip.*took line.*reel again/i, 'the explanation lasts until the next input');
    const beforeReel = await lineDepth(page);
    await tap('r');
    assert.equal(await meter.getAttribute('data-outcome'), 'reel');
    assert.match(await cue(), /keep .* to reel/i);
    await tick(180);
    assert.ok(await lineDepth(page) < beforeReel, 'reeling again takes line back in');
  }

  await enter('Tutorial with Bryan');
  await tick(100);
  assert.match(await tray.innerText(), /Bryan’s practice hole.*Tutorial/s);
  if (input === 'keyboard') {
    await press(button('Review sounds'));
    const guide = page.getByRole('dialog', { name: 'Learn the fishing sounds' });
    await guide.waitFor();
    assert.equal(await guide.getByRole('button', { name: 'Start untimed cue practice' }).isVisible(), true);
    await guide.getByLabel('Game sound').uncheck();
    await press(guide.getByRole('button', { name: 'Back to fishing' }));
  }
  assert.equal(await tray.getByRole('timer').isVisible(), false);
  assert.equal(await tray.getByRole('button', { name: 'Loosen' }).isVisible(), false);
  assert.match(await cue(), /down.*perch/i);
  await findPerch();
  if (input === 'wheel') {
    await tap('j');
    await waitForBite();
    await tick(7500);
    assert.match(await cue(), /hook window passed/i);
    await findPerch();
  }
  await hookPerch();
  await checkReelLesson();
  // Wait until a successful stroke has finished before measuring the idle dive.
  await tick(850);
  const beforeDive = await lineDepth(page);
  await tick(500);
  assert.ok(await lineDepth(page) > beforeDive + 8, 'the perch takes line between taps');
  await capture('fight');
  if (input === 'wheel') {
    await tick(8200);
    assert.match(await cue(), /got away/i);
    await press(button('Retry tutorial'));
    await tick(100);
    await findPerch();
    await hookPerch();
    await checkReelLesson();
  }
  for (let move = 0; move < 100 && await meter.isVisible(); move++) {
    await tap('r');
    await tick(300);
  }
  assert.match(await cue(), /landed a yellow perch/i);
  assert.match(await cue(), /tutorial complete/i);
  assert.equal(await action.evaluate(el => el === document.activeElement), true);
  await capture('landed');
  assert.deepEqual(await readSave(), baseline, 'the tutorial keeps the existing Campaign save intact');
  if (input === 'wheel') {
    await press(button('Replay tutorial'));
    await tick(100);
    assert.match(await cue(), /down.*perch/i);
    await press(button('Skip tutorial'));
  } else await press(action);
  await page.locator('.fishing-map').waitFor();
  assert.deepEqual(await readSave(), baseline, 'the map opens the same Campaign day');
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  for (const input of ['landscape', 'keyboard', 'touch', 'wheel']) {
    await checkTutorial(browser, input);
    console.log(`PASS Bryan’s Tutorial Hold, Slip, recovery, landing, and Campaign map (${input})`);
  }
});
