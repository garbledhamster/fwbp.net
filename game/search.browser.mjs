import assert from 'node:assert/strict';
import { lineDepth, practicePage, withBrowser } from './browser-qa.mjs';

async function checkSearch(browser, mobile) {
  const qa = await practicePage(browser, { mobile });
  const { page, tray, launch, action, press, tick, waitForBite, reelToHole, errors } = qa;
  await launch.focus();
  await page.evaluate(() => window.scrollTo({ top: 120, behavior: 'instant' }));
  const originalScroll = await page.evaluate(() => scrollY);
  assert.ok(originalScroll > 0);
  await page.keyboard.press('Enter');
  await qa.startGame();
  const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
  const before = await profile();
  await qa.chooseMode('Practice');
  await page.locator('.fishing-swimmer[data-species="perch"]').waitFor();
  assert.equal(await page.locator('.fishing-line').isVisible(), true);
  const startDepth = await lineDepth(page);
  if (mobile) {
    const cdp = await page.context().newCDPSession(page);
    const downTime = Date.now() / 1000;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: downTime, touchPoints: [{ x: 40, y: 100 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', timestamp: downTime + .2, touchPoints: [{ x: 40, y: 195 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: downTime + .4, touchPoints: [] });
    await tick(600);
    const downDepth = await lineDepth(page);
    const time = Date.now() / 1000;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: time, touchPoints: [{ x: 40, y: 195 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', timestamp: time + .2, touchPoints: [{ x: 40, y: 145 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: time + .4, touchPoints: [] });
    await tick(600);
    assert.ok(await lineDepth(page) < downDepth - 5, 'upward touch drag raises the lure');
    // Restore the lower starting position to retain the independent keyboard check.
    await page.keyboard.press('PageDown');
    await tick(600);
    await cdp.detach();
  } else {
    await page.mouse.move(50, 100);
    await page.mouse.wheel(0, 300);
    await tick(600);
  }
  const deeper = await lineDepth(page);
  assert.ok(deeper > startDepth + 5, 'wheel or touch drag lowers the lure');
  await page.keyboard.press('PageUp');
  await tick(600);
  assert.ok(await lineDepth(page) < deeper - 5, 'keyboard moves the lure upward again');
  async function seekPerch() {
    const fish = page.locator('.fishing-swimmer[data-species="perch"]').first();
    await fish.waitFor();
    const cdp = mobile ? await page.context().newCDPSession(page) : null;
    try {
      for (let step = 0; step < 100; step++) {
        const gap = await fish.evaluate(el => {
          const lake = document.querySelector('.lake').getBoundingClientRect();
          const lure = new DOMPoint(0, 0).matrixTransform(document.querySelector('.fishing-line-rig').getScreenCTM());
          return { y: lake.top + parseFloat(el.style.getPropertyValue('--y')) - lure.y,
            x: Math.abs(lake.left + parseFloat(el.style.getPropertyValue('--x')) - lure.x), width: lake.width };
        });
        const hint = page.locator('.fishing-depth-hint');
        if (await hint.isVisible() && (await hint.textContent()).trim() === 'Jig here') return;
        if (!mobile && Math.abs(gap.y) <= 12 && gap.x <= gap.width * .54) return;
        if (Math.abs(gap.y) > 12) {
          if (mobile) {
            const delta = Math.max(-18, Math.min(18, gap.y));
            const time = Date.now() / 1000;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: time, touchPoints: [{ x: 40, y: 180 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', timestamp: time + .1, touchPoints: [{ x: 40, y: 180 + delta }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: time + .3, touchPoints: [] });
          } else {
            await page.mouse.move(50, 100);
            await page.mouse.wheel(0, gap.y / .54);
          }
        }
        await tick(mobile ? 80 : Math.ceil(Math.abs(gap.y) / .82) + 650);
      }
      assert.fail('real depth controls did not bring the lure near the perch');
    } finally { if (cdp) await cdp.detach(); }
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    await seekPerch();
    if (!attempt && process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/search-${mobile ? 'phone' : 'desktop'}.png` });
    if (mobile) {
      await page.locator('.fishing-depth-hint').filter({ hasText: 'Jig here' }).waitFor();
      await page.touchscreen.tap(32, 95);
    }
    else await press(action, 'Enter');
    await waitForBite();
    await tick(700);
    await press(action, 'Enter');
    await reelToHole({ keyboard: !mobile });
    const landing = page.locator('[data-landing-beat]:visible');
    if (await landing.isVisible()) await press(landing.locator('[data-landing-continue]'), 'Enter');
    await action.filter({ hasText: /^Fish again$/ }).waitFor();
    assert.match(await tray.getByRole('status').textContent(), /yellow perch landed.*practice only/i);
    if (attempt < 2) await press(action, 'Enter');
  }
  assert.deepEqual(await profile(), before, 'three Solo catches leave the complete profile unchanged');
  await page.keyboard.press('Escape');
  await press(page.locator('.fishing-pause').getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
  const tutorial = page.getByRole('dialog', { name: 'Tutorial', exact: true });
  await press(tutorial.getByRole('button', { name: 'Back to outings' }), 'Enter');
  const outings = page.getByRole('dialog', { name: 'Choose an outing' });
  await qa.closeDialog(outings, outings.getByRole('button', { name: 'Back to the site' }));
  assert.equal(await page.evaluate(() => scrollY), originalScroll, 'exit restores the website scroll position');
  assert.equal(await launch.evaluate(el => el === document.activeElement), true, 'exit restores launch focus');
  assert.equal(await tray.isHidden(), true);
  const guide = page.getByRole('button', { name: 'Fishing with Bryan Your Lake', exact: true });
  await press(guide, 'Enter');
  await page.locator('.fish-mode-hint span').filter({ hasText: '0 / 6 species' }).waitFor();
  await press(page.getByRole('button', { name: 'Fishing with Bryan Exit Your Lake', exact: true }), 'Enter');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`PASS: ${mobile ? 'phone touch' : 'desktop wheel'} depth search, three Solo catches, keyboard and return`);
}
await withBrowser(async browser => {
  await checkSearch(browser, false);
  await checkSearch(browser, true);
});
