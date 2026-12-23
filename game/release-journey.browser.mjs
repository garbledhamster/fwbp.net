import assert from 'node:assert/strict';
import { join } from 'node:path';
import { finishDrilling, lineDepth, practicePage, withBrowser } from './browser-qa.mjs';

async function checkTutorial(browser, input) {
  const mobile = input === 'touch' || input === 'landscape';
  const viewport = input === 'landscape' ? { width: 720, height: 320 } : undefined;
  const { page, tray, action, button, status, enter, press, tick, waitForBite, findFish, reelToHole, errors } =
    await practicePage(browser, { mobile, viewport });
  const baseline = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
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
    await tick(650);
    assert.match(await cue(), /now.*hook/i);
    await capture('hook');
    await tap('r');
    await meter.waitFor();
    assert.match(await cue(), /keep .* to reel/i);
  }

  // The title dialog is mounted by the deferred game module.
  await page.locator('.fishing-title').waitFor({ state: 'attached', timeout: 15000 });
  try { await enter('Tutorial with Bryan'); } catch (error) { console.error('entry debug', input, errors, await page.locator('dialog[open]').allTextContents()); throw error; }
  await tick(100);
  assert.match(await tray.innerText(), /Bryan’s practice hole.*Tutorial/s);
  assert.equal(await tray.getByRole('timer').isVisible(), false);
  assert.equal(await tray.getByRole('button', { name: 'Loosen' }).isVisible(), false);
  assert.match(await cue(), /down.*perch/i);
  await findPerch();
  if (input === 'wheel') {
    await tap('j');
    await waitForBite();
    await tick(7500);
    assert.match(await cue(), /slipped the hook/i);
    await findPerch();
  }
  await hookPerch();
  const beforePause = await lineDepth(page);
  await tick(500);
  assert.ok(await lineDepth(page) > beforePause + 8, 'the perch takes line between taps');
  await capture('fight');
  if (input === 'wheel') {
    await tick(8200);
    assert.match(await cue(), /got away/i);
    await press(button('Retry tutorial'));
    await tick(100);
    await findPerch();
    await hookPerch();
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
  const map = page.locator('.fishing-map[open]');
  await map.waitFor();
  if (input !== 'wheel') {
    const choice = map.locator('.fishing-first-choice');
    await choice.waitFor();
    assert.match(await choice.innerText(), /15 ft.*deeper weed edge.*10 ft.*shallower weed edge/is);
    assert.equal(await choice.locator('[data-starter-spot]').count(), 2);
    for (const spot of ['A3', 'E4']) assert.equal(await choice.locator('[data-starter-spot="' + spot + '"]').getAttribute('aria-pressed'), null);
    const spot = 'A3';
    await press(choice.locator('[data-starter-spot="' + spot + '"]'), 'Enter');
    await press(map.locator('[data-map-cell][aria-pressed="true"]'), 'Enter');
    await press(map.locator('[data-map-drill]'), 'Enter');
    const permit = page.getByRole('dialog', { name: 'Mille Lacs permit' });
    await permit.waitFor();
    await press(permit.getByRole('button', { name: 'Get this permit' }), 'Enter');
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const item = shop.locator('[data-item="starter-license"]');
    await press(item.getByRole('button', { name: /^(?:Buy|Claim) Mille Lacs permit$/ }), 'Enter');
    await item.getByText('Owned', { exact: true }).waitFor();
    await press(shop.locator('[data-shop-back]'), 'Enter');
    await map.waitFor();
    assert.equal(await map.locator('[data-map-cell="' + spot + '"]').getAttribute('aria-pressed'), 'true', 'permit returns to the chosen hole');
  }
  const after = await readSave();
  assert.deepEqual(after.day.opened, [], 'a fresh Campaign begins without opening a hole');
  assert.deepEqual(after.awards, {}, 'the tutorial does not award a Campaign catch');
  await press(map.locator('[data-map-cell][aria-pressed="true"]'), 'Enter');
  await press(map.locator('[data-map-drill]'), 'Enter');
  await finishDrilling(page);
  await tray.locator('[data-exit]:enabled').waitFor();
  await press(tray.locator('[data-lure="jig"]'), 'Enter');
  // The helper controls RNG and aligns the lure; Campaign input here uses keyboard.
  await findFish({ species: 'perch' });
  await page.keyboard.press('j');
  await waitForBite();
  await tick(700);
  await page.keyboard.press('r');
  await meter.waitFor();
  await reelToHole({ keyboard: true, keepLandingOpen: true });
  const catchDialog = page.locator('.fishing-catch-popup[open]');
  const landing = page.locator('[data-landing-beat][open]');
  if (mobile) {
    assert.equal(await landing.isVisible(), false, 'reduced motion opens the saved catch directly');
  } else {
    await landing.waitFor();
    const ice = await landing.locator('.fishing-landing-water').evaluate(async surface => {
      const background = getComputedStyle(surface).backgroundImage;
      const image = new Image();
      image.src = background.slice(5, -2);
      await image.decode();
      const rim = getComputedStyle(surface.parentElement.querySelector('.fishing-landing-rim'));
      return { url: image.src, width: image.naturalWidth, renderWidth: surface.getBoundingClientRect().width,
        clip: rim.clipPath, layer: rim.zIndex };
    });
    assert.match(ice.url, /assets\/fishing\/landing-ice\.webp$/);
    assert.ok(ice.width >= 800, 'the painted ice hole was decoded');
    assert.match(ice.clip, /^polygon/);
    const motion = await landing.locator('.fishing-landing-fish').evaluate(el => {
      const style = getComputedStyle(el);
      return { animation: style.animationName, duration: style.animationDuration, layer: style.zIndex,
        frameWidth: el.getBoundingClientRect().width };
    });
    const label = await landing.locator('[data-landing-label]').textContent();
    assert.match(label, /perch.*saved/i);
    const length = Number(label.match(/(\d+(?:\.\d+)?) in/)?.[1]);
    const inferredDiameter = ice.renderWidth * .6 * length / (motion.frameWidth * .86);
    assert.ok(Math.abs(inferredDiameter - 8) < .05, 'opening is eight inches relative to the saved fish');

    assert.ok(Number(ice.layer) > Number(motion.layer), 'the near lip covers the fish when it is below the rim');
    assert.equal(motion.animation, 'landing-rise');
    assert.equal(motion.duration, '0.65s');
    const rise = await landing.locator('.fishing-landing-fish').evaluate(fish => {
      const rim = fish.closest('.fishing-landing-scene').querySelector('.fishing-landing-rim');
      const rimBox = rim.getBoundingClientRect();
      const lip = rimBox.top + rimBox.height * .72;
      const animation = fish.getAnimations()[0];
      animation.pause();
      animation.currentTime = 0;
      const start = fish.getBoundingClientRect();
      const x = start.left + start.width / 2;
      const covered = start.bottom > lip + 2 && start.top < lip &&
        document.elementFromPoint(x, lip + 2) === rim;
      animation.currentTime = 650;
      return { covered, cleared: fish.getBoundingClientRect().bottom < lip };
    });
    assert.deepEqual(rise, { covered: true, cleared: true }, 'the fish emerges from behind the painted lip');

    if (process.env.FISHING_EVIDENCE_DIR) {
      await landing.locator('.fishing-landing-fish').evaluate(fish => {
        for (const anim of fish.parentElement.getAnimations({ subtree: true })) {
          anim.pause();
          anim.currentTime = 470;
        }
      });
      await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `campaign-landing-${input}.png`) });
    }
    await tick(1500);
  }
  await catchDialog.waitFor();
  assert.match(await catchDialog.locator('[data-reward-goal]').textContent(), /goal complete.*pike/i);
  const receiptText = catchDialog.locator('.fishing-catch-reward');
  const available = await receiptText.textContent();
  assert.match(available, /^\d+ coins available to collect in My Lake$/);
  const amount = Number(available.split(' ')[0]);
  const beforeClaim = (await readSave()).coins;
  await press(catchDialog.getByRole('button', { name: 'My Lake', exact: true }), 'Enter');
  const lake = page.getByRole('dialog', { name: 'My Lake', exact: true });
  await lake.waitFor();
  await press(lake.getByRole('button', { name: 'Collect Reward', exact: true }), 'Enter');
  await lake.getByText(`${amount} coins collected.`, { exact: true }).waitFor();
  await press(lake.getByRole('button', { name: 'Back to catch', exact: true }), 'Enter');
  await catchDialog.getByText(`${amount} coins collected`, { exact: true }).waitFor();
  const saved = await readSave();
  assert.equal(saved.coins, beforeClaim + amount);
  assert.ok(Object.keys(saved.landedFish ?? {}).length, 'the first Campaign catch is saved');
  assert.equal(saved.goalCatches.length, 1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const reloaded = await readSave();
  assert.deepEqual(reloaded.landedFish, saved.landedFish, 'the catch survives reload');
  assert.deepEqual(reloaded.goalCatches, saved.goalCatches, 'goal survives reload');
  assert.deepEqual(reloaded.campaignCatchRewards, saved.campaignCatchRewards, 'the settled receipt survives reload');
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  for (const input of ['keyboard', 'touch']) {
    await checkTutorial(browser, input);
    console.log(`PASS fresh profile: website entry, tutorial, first Campaign perch, My Lake, and saved goal after reload (${input})`);
  }
});
