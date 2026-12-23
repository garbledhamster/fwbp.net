import assert from 'node:assert/strict';
import { lineDepth, practicePage, withBrowser } from './browser-qa.mjs';

async function attachedLine(page) {
  return page.locator('.fishing-line-path').evaluate(path => {
    const screen = point => point.matrixTransform(path.getScreenCTM());
    const start = screen(path.getPointAtLength(0));
    const end = screen(path.getPointAtLength(path.getTotalLength()));
    const eye = document.querySelector('.fishing-line-eye').getBoundingClientRect();
    const ice = document.querySelector('.dive-ceiling').getBoundingClientRect();
    const gap = Math.hypot(end.x - (eye.left + eye.width / 2), end.y - (eye.top + eye.height / 2));
    return { gap, startX: start.x - ice.left, startY: start.y - ice.top,
      holeX: ice.width * .62, holeY: ice.height * 20 / 110, depth: end.y - start.y, endY: end.y };
  });
}

function startsAtHole(line) {
  return Math.abs(line.startX - line.holeX) < 1 && Math.abs(line.startY - line.holeY) < 1;
}

async function assertAttached(page) {
  const line = await attachedLine(page);
  assert.ok(line.gap < 1, 'the line ends at the eye of the lure');
  assert.ok(startsAtHole(line),
    `the line starts at the ice hole: ${JSON.stringify(line)}`);
  return line;
}

async function scrollStep(page, direction, mobile) {
  const start = await lineDepth(page);
  if (mobile) {
    const touch = await page.context().newCDPSession(page);
    const send = (type, y) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints: y === undefined ? [] : [{ x: 160, y }],
    });
    const from = 220;
    // The drag moves the lure without triggering a tap.
    const steps = direction > 0 ? [40, 80, 120] : [12, 24, 30];
    await send('touchStart', from);
    for (const delta of steps) await send('touchMove', from + direction * delta);
    await page.waitForTimeout(160);
    await send('touchEnd');
    await touch.detach();
  } else if (direction > 0) {
    await page.mouse.move(600, 250);
    await page.mouse.wheel(0, 250);
  } else {
    await page.keyboard.press('ArrowUp');
  }
  await page.clock.runFor(650);
  const current = await lineDepth(page);
  assert.ok((current - start) * direction > 0, 'depth changes within the game viewport');
}

async function checkTray(browser, mobile) {
  const qa = await practicePage(browser, { mobile });
  const { page, tray, launch, openGame, action, button, status, press, tick, findFish, waitForBite, chooseMode, errors, reelToHole, closeSavedCatch } = qa;
  const tapWater = async () => {
    const y = (await tray.boundingBox()).y * .42;
    if (mobile) await page.touchscreen.tap(32, y);
    else await page.mouse.click(32, y);
  };
  await page.evaluate(() => {
    const rolls = [.05, .72, .39].flatMap(species => [species, .2, .5, .4, .1]);
    let draw = 0;
    Math.random = () => rolls[draw++ % rolls.length];
  });
  await openGame();
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  assert.equal(await picker.isVisible(), true, 'the site entry offers a choice of outings');
  assert.equal(await picker.getByRole('button', { name: 'Tutorial', exact: true }).isVisible(), true);
  assert.equal(await picker.getByRole('button', { name: 'Practice', exact: true }).count(), 0);
  assert.equal(await picker.getByRole('button', { name: 'Ranked', exact: true }).count(), 0);
  await chooseMode('Campaign');
  await tray.locator('[data-wallet]').waitFor();
  assert.match(await tray.locator('[data-score]').textContent(), /Mille Lacs.*Campaign/);
  assert.match(await action.innerText(), /lower lure/i, 'the surfaced rig offers the first depth action');
  assert.equal(await tray.getByRole('timer').isVisible(), false, 'looking for fish does not start the attempt');
  assert.match(await status.textContent(), /drag down.*lower lure.*down arrow/i);

  const initial = await assertAttached(page);
  await scrollStep(page, 1, mobile);
  assert.match(await action.innerText(), /1 attempt/i, 'first submerged Jig states its cost');
  assert.equal(await tray.getByRole('timer').isVisible(), false, 'lowering the lure does not spend an attempt');
  const deeper = await assertAttached(page);
  assert.ok(deeper.depth > initial.depth + 30, 'scrolling down pays out line');
  await scrollStep(page, -1, mobile);
  const shallower = await assertAttached(page);
  assert.ok(shallower.depth < deeper.depth - 15, 'scrolling up takes in line');
  if (!mobile) {
    await page.setViewportSize({ width: 1000, height: 660 });
    // Deliver the browser's resize and observer callbacks even when the test clock is paused.
    for (let frame = 0; frame < 12; frame++) {
      await tick(32);
      if (startsAtHole(await attachedLine(page))) break;
      await page.waitForTimeout(16);
    }
    await assertAttached(page);
  }

  const box = await tray.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= (mobile ? 320 : 1000));
  const slots = await Promise.all(['Jig', 'Spoon', 'Minnow'].map(name =>
    tray.getByRole('group', { name: 'Lures' }).getByRole('button', { name, exact: true }).boundingBox()));
  assert.ok(slots.every(slot => slot && slot.width >= 44 && slot.height >= 44 && slot.x + slot.width <= box.x + box.width));
  const lureContents = await tray.locator('[data-lure]:visible').evaluateAll(buttons => buttons.map(button => {
    const target = button.getBoundingClientRect();
    const art = button.querySelector('img').getBoundingClientRect();
    const label = button.querySelector('span').getBoundingClientRect();
    return {
      artWidth: art.width,
      labelSize: parseFloat(getComputedStyle(button).fontSize),
      centerGap: Math.abs((art.top + label.bottom) / 2 - (target.top + target.bottom) / 2),
    };
  }));
  for (const { artWidth, labelSize, centerGap } of lureContents) {
    assert.ok(artWidth >= (mobile ? 32 : 34), 'painted lure art scales with the tray');
    assert.ok(labelSize >= 15 && centerGap <= 3, 'readable tackle art and label are centered together');
  }

  await press(button('Reel up'));
  await tick(2000);
  await press(button('Spoon'));
  await findFish({ species: 'perch' });
  const still = await assertAttached(page);
  const stillCenter = (await tray.boundingBox()).y / 2;
  const committedAt = await page.evaluate(() => Date.now());
  await tapWater();
  await tick(110);
  const jiggled = await assertAttached(page);
  assert.ok(jiggled.depth < still.depth - 3, 'the lure and line rise together during a jig');
  const jigCenter = (await tray.boundingBox()).y / 2;
  assert.ok(Math.abs(still.endY - stillCenter) < 1, 'the lure starts centered in the visible water');
  assert.ok(Math.abs(jiggled.endY - jigCenter) < 1, 'the jig remains centered when the tray height changes');
  const visibleFish = await page.locator('.fishing-swimmer').evaluateAll(nodes => nodes.filter(el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return !el.hidden && x >= 0 && x < innerWidth && y >= 0 && y < document.querySelector('.fishing-tray').getBoundingClientRect().top;
  }).length);
  if (mobile) {
    assert.ok(visibleFish > 0, 'the responding fish remains in view');
    assert.match(await status.textContent(), /backed off.*reel up/i, 'visible refusal gives the useful response');
  } else {
    assert.equal(visibleFish, 0, 'this wrong-lure fixture has no visible fish after the jig');
    assert.match(await status.textContent(), /explore another depth/i, 'an unseen response does not reveal a fish');
  }
  assert.equal(await tray.getByRole('timer').isVisible(), true, 'a wrong-lure jig starts the committed attempt');

  await press(button('Reel up'));
  await tick(2000);
  await press(tray.getByRole('group', { name: 'Lures' }).getByRole('button', { name: 'Jig', exact: true }));
  await tick(300);
  await findFish({ species: 'perch' });
  await tapWater();
  await waitForBite();
  await tapWater();
  await tick(3250);
  assert.match(await status.textContent(), /hook window passed/i, 'a tap before the buffer leaves the bite to expire');
  const elapsed = await page.evaluate(start => Date.now() - start, committedAt);
  await tick(Math.max(0, 25000 - elapsed));
  await findFish({ species: 'perch', depthTolerance: 48 });
  const alignedAt = await page.evaluate(() => Date.now());
  await tick(Math.max(0, committedAt + 28000 - alignedAt));
  assert.match(await tray.getByRole('timer').textContent(), /[1-3]s/);
  await tapWater();
  await waitForBite();
  const secondBite = await page.evaluate(() => Date.now());
  await tick(Math.max(700, committedAt + 30100 - secondBite));
  assert.match(await status.textContent(), /tap to hook|hook now/i, 'a late bite keeps its hook window');
  await tapWater();
  await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
  await reelToHole();
  await page.locator('.fishing-catch-popup').getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
  await closeSavedCatch();
  if (!mobile) {
    assert.equal(await action.evaluate(el => el === document.activeElement && el.matches(':focus-visible')), true);
    await page.keyboard.press('Escape');
    await press(page.locator('.fishing-pause').getByRole('button', { name: 'Leave outing', exact: true }));
    const confirmation = page.getByRole('dialog', { name: 'Leave outing?' });
    await confirmation.waitFor();
    await press(confirmation.locator('[data-settings-confirm]'));
    const title = page.getByRole('dialog', { name: 'Ice Fishing with Bryan', exact: true });
    await title.waitFor();
    await qa.closeDialog(title, title.getByRole('button', { name: 'Exit Game', exact: true }));
    assert.equal(await launch.evaluate(el => el === document.activeElement), true);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

await withBrowser(async browser => {
  for (const mobile of process.env.FISHING_MOBILE_ONLY ? [true] : process.env.FISHING_DESKTOP_ONLY ? [false] : [false, true]) {
    await checkTray(browser, mobile);
    console.log(`PASS: Campaign tray and attached lure (${mobile ? '320 px touch' : 'desktop keyboard and wheel'})`);
  }
});
