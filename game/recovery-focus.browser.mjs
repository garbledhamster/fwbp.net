import assert from 'node:assert/strict';
import { practicePage } from './browser-qa.mjs';

const engines = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.ENGINE === 'webkit' ? engines.webkit : engines.chromium;
const browser = await engine.launch({ headless: true, args: ['--mute-audio'] });
try {
  const { page, press, openGame } = await practicePage(browser, {
    viewport: { width: Number(process.env.QA_WIDTH ?? 320), height: Number(process.env.QA_HEIGHT ?? 720) },
    mobile: true, chooseRide: true, autoFinishTravel: false,
  });
  await page.emulateMedia({ reducedMotion: process.env.QA_MOTION === 'normal' ? 'no-preference' : 'reduce' });
  await page.evaluate(async () => {
    const { loadProfile, applyProfile } = await import('./game/profile.mjs');
    const profile = await loadProfile();
    await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
  });
  await openGame();
  await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  const map = page.locator('.fishing-map[open]');
  await map.waitFor();
  await press(map.locator('[data-map-cell="A3"]'), 'Enter');
  await press(map.locator('[data-map-drill]'), 'Enter');
  await press(map.locator('[data-ride-menu][open] [data-ride-go]'), 'Enter');
  const trip = page.locator('.ice-travel[open]');
  await trip.waitFor();
  const resume = trip.locator('[data-resume]');
  const pull = trip.locator('[data-recovery-pull]');
  const count = trip.locator('[data-recovery-count]');
  // An intentionally focused steering control should survive a normal pause.
  const right = trip.locator('[data-right]');
  await right.and(page.locator(':enabled')).waitFor();
  await right.focus();
  await page.keyboard.press('Escape');
  await resume.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await right.evaluate(el => el === document.activeElement), true, 'steering focus returns');
  for (let n = 0; n < 500 && !await pull.isVisible(); n++) await page.clock.runFor(100);
  assert.equal(await pull.isVisible(), true, 'the A3 thin ice starts recovery');
  for (let n = 0; n < 3; n++) { await press(pull, 'Enter'); await page.clock.runFor(50); }
  assert.equal(await count.textContent(), '3 / 6');
  const progress = await trip.locator('progress').evaluate(el => el.value);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await resume.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await resume.isVisible(), true, 'hidden crossing cannot resume');
  assert.equal(await count.textContent(), '3 / 6');
  assert.equal(await trip.locator('progress').evaluate(el => el.value), progress);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(await resume.isVisible(), true, 'returning remains paused');
  await press(resume, 'Enter');
  await page.clock.runFor(100);
  assert.equal(await pull.evaluate(el => el === document.activeElement), true, 'resume restores the active recovery control');
  await page.keyboard.press('Enter');
  await page.clock.runFor(80);
  assert.equal(await resume.isVisible(), false, 'the next Enter does not pause again');
  assert.equal(await count.textContent(), '4 / 6', 'the next Enter performs pull four');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await count.textContent(), '6 / 6', 'six pulls are accepted');
  await page.clock.runFor(4000);
  assert.equal(await pull.isVisible(), false, 'six pulls finish recovery');
  console.log('PASS: pause restores steering and recovery focus; Enter performs the next pull');
} finally { await browser.close(); }

