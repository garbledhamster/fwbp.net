import assert from 'node:assert/strict';
import { lineDepth, practicePage, withBrowser } from './browser-qa.mjs';

async function catchPerch(browser, { viewport, mobile = false, trophy = false, saveEvidence = false, escape = false }) {
  const { page, enter, findFish, waitForBite, tick, timing, press, closeDialog, errors } = await practicePage(browser, { viewport, mobile });
  const spot = trophy ? 'C4' : 'A3';
  await page.evaluate(async ({ spot, trophy }) => {
    const { applyProfile, loadProfile } = await import('./game/profile.mjs');
    const profile = await loadProfile();
    await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
    const { profile: { day } } = await applyProfile({ type: 'begin-day' });
    const { profile: opened } = await applyProfile({ type: 'open-hole', dayId: day.id, cellId: spot });
    // The saved roster makes the same real hole replayable without relying
    // on unrelated random draws from the site or scene boot.
    if (trophy) opened.owned.push('stronger-line');
    opened.day.rosters[spot] = ['perch', 'pike', 'walleye'].map((speciesId, lane) => ({
      key: `${spot}:0:${lane}`, lane, speciesId, sizeRoll: trophy ? .95 : .4, colorRoll: .1,
    }));
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('fwbp-campaign', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('profile', 'readwrite');
        tx.objectStore('profile').put(opened, 'campaign');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }, { spot, trophy });
  const tap = async () => {
    const y = await page.locator('.fishing-tray').evaluate(el => el.getBoundingClientRect().top * .43);
    await (mobile ? page.touchscreen.tap(38, y) : page.mouse.click(38, y));
  };
  const capture = async name => {
    if (saveEvidence && process.env.FISHING_SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.FISHING_SCREENSHOTS}/${name}.png` });
    }
  };
  try { await enter('Campaign', spot); } catch (e) { console.log('loader:', await page.locator('.fishing-loader').innerText(), 'errors:', errors); throw e; }
  await findFish({ species: 'perch' });
  await tap();
  await waitForBite();
  const meter = page.getByRole('meter', { name: 'Reel feedback' });
  const callout = page.locator('.fishing-speech');
  await tick(350);
  assert.equal(await meter.isVisible(), false, 'an early tap begins inside the buffer');
  await tap();
  await tick(225);
  await meter.waitFor();
  assert.equal(await timing.isVisible(), false);
  await callout.getByText(/tap to reel|press R repeatedly to reel/i).waitFor();
  if (escape) {
    await page.evaluate(() => { Math.random = () => .1; });
    await tick(4000);
    await page.getByText('The fish got away.', { exact: true }).waitFor();
    assert.equal(await meter.isVisible(), false);
    assert.equal(await page.locator('.fishing-catch-popup').isVisible(), false);
    await page.getByRole('button', { name: 'Next fish', exact: true }).click();
    assert.match(await page.locator('[data-run-progress]').textContent(), /0 pts · 2\/6/);
    await page.close();
    return;
  }
  await capture(trophy ? 'trophy-fight' : viewport.width > viewport.height ? 'landscape-fight' : 'standard-fight');

  const attachment = () => page.locator('.fishing-target').evaluate(fish => {
    const box = fish.getBoundingClientRect();
    const scale = parseFloat(fish.style.getPropertyValue('--fight-facing'));
    const mouth = {
      x: box.left + box.width * (.5 + (16 / 172 - .5) * scale),
      y: box.top + box.height * 37 / 66,
    };
    const rig = document.querySelector('.fishing-line-rig');
    const hook = new DOMPoint().matrixTransform(rig.getScreenCTM());
    return Math.hypot(hook.x - mouth.x, hook.y - mouth.y);
  });
  assert.ok(await attachment() < 1, 'the hook tip starts in the fish’s mouth');
  // Confirm a player who stops tapping gives line to the fish.
  const beforePause = await lineDepth(page);
  await tick(500);
  assert.ok(await attachment() < 1, 'the tip stays in the mouth through the dive');
  assert.ok(await lineDepth(page) > beforePause + 8, 'the hooked fish takes line during a pause');
  await page.evaluate(() => { Math.random = () => .2; });
  await tap();
  assert.equal(await meter.getAttribute('data-outcome'), 'hold');
  await page.evaluate(() => { Math.random = () => .46; });
  await tap();
  assert.equal(await meter.getAttribute('data-outcome'), 'slip');
  await page.evaluate(() => { Math.random = () => .92; });
  await tap();
  assert.equal(await meter.getAttribute('data-outcome'), 'reel');

  const catchDialog = page.locator('.fishing-catch-popup');
  let taps = 0;
  for (; taps < 145 && !await catchDialog.isVisible(); taps++) {
    await tick(trophy ? 220 : 300);
    if (!await catchDialog.isVisible()) await tap();
  }
  await catchDialog.waitFor();
  assert.equal(await catchDialog.getAttribute('data-grade'), trophy ? 'trophy' : 'standard');
  const advice = catchDialog.locator('[data-bryan-advice]');
  await advice.waitFor();
  assert.match(await advice.innerText(), /1 unspent skill point/i);
  if (mobile && !trophy) {
    const visible = await advice.locator('[data-advice-skills]').evaluate(el => { const b = el.getBoundingClientRect(), body = el.closest('[data-reward-body]').getBoundingClientRect(); return b.top + b.height / 2 >= body.top && b.top + b.height / 2 <= body.bottom; });
    assert.ok(visible, 'skill action is visible in the catch details at initial scroll position');
  }
  if (process.env.FISHING_SCREENSHOTS) await page.screenshot({ path: `${process.env.FISHING_SCREENSHOTS}/${trophy ? (mobile ? 'phone-trophy-advice' : 'desktop-trophy-advice') : 'phone-advice'}.png` });
  if (mobile && !trophy) {
    // A 320px-wide viewport at 200% has a 160px CSS layout viewport.
    await page.setViewportSize({ width: 160, height: 370 });
    const body = catchDialog.locator('[data-reward-body]');
    const next = catchDialog.locator('[data-reward-next]');
    await advice.locator('[data-advice-skills]').scrollIntoViewIfNeeded();
    assert.ok(await advice.locator('[data-advice-skills]').isVisible());
    assert.ok(await next.evaluate(el => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), 'Next stays in the viewport');
    await catchDialog.locator('[data-reward-video]').scrollIntoViewIfNeeded();
    assert.ok(await next.evaluate(el => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), 'Next stays in the viewport');
    assert.ok(await catchDialog.locator('footer button:visible').evaluateAll(buttons => buttons.every(button => {
      const { left, right } = button.getBoundingClientRect();
      return left >= 0 && right <= innerWidth;
    })), 'catch actions fit horizontally at enlarged zoom');
    assert.ok(await body.evaluate(el => el.scrollTop > 0), 'lower catch details scroll independently');
    if (process.env.FISHING_SCREENSHOTS) await page.screenshot({ path: `${process.env.FISHING_SCREENSHOTS}/phone-zoom-lower.png` });
    await page.setViewportSize({ width: 360, height: 740 });
  }
  if (trophy) {
    const shopButton = advice.getByRole('button', { name: /stronger line/i });
    await shopButton.click();
    const shop = page.locator('dialog.fishing-shop[open]');
    await shop.waitFor();
    await shop.locator('[data-shop-back]').click();
    assert.equal(await catchDialog.isVisible(), true);
    assert.equal(await page.locator('dialog.fishing-pause[open]').count(), 0);
    await page.waitForFunction(() => document.activeElement.matches('[data-advice-shop]'));
  } else {
    assert.equal(await advice.locator('[data-advice-shop]').count(), 0);
  }
  await advice.getByRole('button', { name: 'Angler Skills' }).click();
  const skills = page.getByRole('dialog', { name: 'Angler Skills' });
  await skills.locator('[data-technique="line"]').click();
  await skills.getByText('Rank added.').waitFor();
  await skills.locator('[data-skills-close]').click();
  assert.equal(await catchDialog.isVisible(), true);
  await advice.getByText(/unspent skill point/i).waitFor({ state: 'detached' });
  assert.ok(await catchDialog.locator('[data-reward-next]').isVisible());
  if (process.env.FISHING_SCREENSHOTS) await page.screenshot({ path: `${process.env.FISHING_SCREENSHOTS}/${trophy ? 'desktop' : 'phone'}.png` });
  assert.deepEqual(errors, []);
  await page.close();
}
await withBrowser(async browser => {
  await catchPerch(browser, { viewport: { width: 1200, height: 800 }, trophy: true });
  if (!process.argv.includes('--shop')) {
    await catchPerch(browser, { viewport: { width: 360, height: 740 }, mobile: true });
  }
  await catchPerch(browser, { viewport: { width: 360, height: 740 }, mobile: true, trophy: true });
});
console.log('PASS: saved catch Bryan advice, shop return and skill spending');
