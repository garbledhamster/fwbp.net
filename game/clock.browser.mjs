import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { leave, page, tray, openGame, action, status, press, enter, tick, findFish, waitForBite, errors, reelToHole } =
    await practicePage(browser, { configure: async page => {
      await page.route('https://www.youtube-nocookie.com/**', route => route.abort());
      await page.route('https://www.youtube.com/iframe_api', route => route.abort());
    } });
  page.setDefaultTimeout(8000);
  const label = tray.locator('[data-phase]');
  const scenery = page.locator('.fishing-scenery:visible');
  const color = () => scenery.evaluate(el => {
    const style = getComputedStyle(el);
    return JSON.stringify({ filter: style.filter, sky: style.getPropertyValue('--scene-sky'), art: style.getPropertyValue('--scene-art') });
  });
  const expectPhase = async name => {
    await label.filter({ hasText: name }).waitFor();
    assert.equal(await label.getAttribute('data-phase'), name.toLowerCase());
  };
  const savedProfile = () => page.evaluate(async () => {
    const { loadProfile } = await import('./game/profile.mjs?v=16');
    return loadProfile();
  });

  // Keep a second perch in the saved hole for the expiry check after reload.
  await page.evaluate(() => {
    const rolls = [.05, .72, .05].flatMap(species => [species, .2, .5, .4, .1]);
    let draw = 0;
    Math.random = () => rolls[draw++ % rolls.length];
  });
  await enter('Campaign');
  assert.equal(await label.isVisible(), true, 'the phase is shown in the Campaign tray');
  await expectPhase('Day');
  const daylight = await color();
  const dayStarted = await page.evaluate(() => Date.now());
  await page.clock.fastForward(27800);
  await findFish({ species: 'perch', depthTolerance: 54 });
  await page.keyboard.press('j');
  await waitForBite();
  await expectPhase('Day');
  const approachFinished = await page.evaluate(() => Date.now());
  await tick(Math.max(700, dayStarted + 30100 - approachFinished));
  await expectPhase('Dusk');
  const dusk = await color();
  assert.notEqual(dusk, daylight);
  assert.match(await status.textContent(), /hook now.*set hook/i, 'the phase change keeps the active bite window');
  await page.keyboard.press('r');
  await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
  await reelToHole({ keyboard: true });
  const catchDialog = page.getByRole('dialog', { name: 'Yellow perch', exact: true });
  await catchDialog.locator('.fishing-catch-credit').filter({ hasText: /\+10 Campaign XP.*\+1 practice point/ }).waitFor();
  await leave();

  await openGame();
  await press(page.getByRole('button', { name: 'Tackle shop', exact: true }));
  const beforeShop = await savedProfile();
  await page.clock.fastForward(90000);
  await page.reload();
  await enter('Campaign');
  await expectPhase('Dusk');
  assert.equal(await color(), dusk);
  assert.equal((await savedProfile()).elapsedMs, beforeShop.elapsedMs, 'the shop does not advance the saved clock');

  await page.clock.fastForward(30000);
  await expectPhase('Night');
  const night = await color();
  assert.notEqual(night, dusk);
  assert.notEqual(night, daylight);

  await page.reload();
  await enter('Campaign');
  await expectPhase('Night');
  await page.clock.fastForward(45000);
  await expectPhase('Day');
  assert.equal(await color(), daylight);

  await leave();
  const beforePractice = await savedProfile();
  await enter('Practice');
  assert.equal(await label.isHidden(), true, 'Solo Practice omits Campaign goal and phase from its HUD');
  const expectPracticePhase = async phase => {
    await page.waitForFunction(({phase}) => document.querySelector('[data-phase]')?.dataset.phase === phase.toLowerCase(), {phase});
    assert.equal(await label.textContent(), phase);
  };
  await expectPracticePhase('Day');
  const practiceDay = await color();
  await page.clock.fastForward(31000);
  await expectPracticePhase('Dusk');
  const practiceDusk = await color();
  assert.notEqual(practiceDusk, practiceDay);
  await page.clock.fastForward(30000);
  await expectPracticePhase('Night');
  assert.notEqual(await color(), practiceDusk);
  await leave();
  assert.deepEqual(await savedProfile(), beforePractice, 'Practice does not write to the Campaign profile');
  assert.equal((await savedProfile()).revision, beforePractice.revision, 'clock saves do not change shop revisions');
  const afterStaleWrite = await page.evaluate(async elapsedMs => {
    const { applyProfile } = await import('./game/profile.mjs?v=16');
    return (await applyProfile({ type: 'clock', elapsedMs: elapsedMs - 5000 })).profile;
  }, beforePractice.elapsedMs);
  assert.equal(afterStaleWrite.elapsedMs, beforePractice.elapsedMs, 'older clock writes do not roll back the phase');
  await enter('Campaign');
  await page.clock.fastForward(31000);
  assert.equal(await tray.getByRole('timer').isVisible(), false, 'an uncommitted hole has no fish deadline');
  await findFish({ species: 'perch' });
  await page.keyboard.press('j');
  await waitForBite();
  await tick(3500);
  await status.filter({ hasText: /hook window passed|slipped the hook/i }).waitFor();
  assert.equal(await tray.getByRole('timer').isVisible(), true, 'an expired hook window starts the committed search countdown');
  await page.clock.fastForward(27500);
  await action.getByText('Next fish', { exact: true }).waitFor();
  await page.clock.fastForward(20 * 60 * 1000);
  assert.match(await action.textContent(), /Day Recap/i, 'an idle campaign outing ends at expiry');
  const atExpiry = (await savedProfile()).elapsedMs;
  assert.ok(atExpiry <= beforePractice.elapsedMs + 20 * 60 * 1000);
  await page.clock.fastForward(10000);
  assert.equal((await savedProfile()).elapsedMs, atExpiry, 'an expired outing no longer advances the clock');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS: Campaign and Practice lighting, active bite at dusk, and Campaign clock persistence');
});
