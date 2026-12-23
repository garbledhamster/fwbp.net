import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

async function checkLanding(browser, reducedMotion) {
  const q = await practicePage(browser, { mobile: true,
    ...(reducedMotion && { viewport: { width: 844, height: 390 } }) });
  const { page, findFish, waitForBite, tick, press } = q;
  try {
    await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    await q.enter('Campaign');
    await findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await waitForBite();
    await tick(700);
    await page.keyboard.press('r');
    const meter = page.getByRole('meter', { name: 'Reel feedback' });
    await meter.waitFor();
    const hookedArt = await page.locator('.fishing-target').innerHTML();
    const landing = page.getByRole('dialog', { name: 'Fish landed' });
    const card = page.locator('.fishing-catch-popup');
    await q.reelToHole({ keyboard: true, keepLandingOpen: true });
    await (reducedMotion ? card : landing).waitFor({ state: 'visible' });
    const before = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).landedFish);
    assert.equal(Object.keys(before).length, 1);
    if (reducedMotion) {
      assert.equal(await landing.isVisible(), false, 'reduced motion opens the receipt directly');
    } else {
      const skip = landing.getByRole('button', { name: 'Skip to catch' });
      assert.equal(await skip.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.equal(await skip.evaluate(el => el === document.activeElement), true, 'Tab stays in the landing view');
      assert.equal(await landing.locator('.fishing-landing-fish').innerHTML(), hookedArt, 'the landing reuses the hooked fish art');
      const contact = await landing.evaluate(scene => {
        const fish = scene.querySelector('.fishing-landing-fish');
        const line = scene.querySelector('.fishing-landing-line');
        const animations = [fish, line].flatMap(el => el.getAnimations()).filter(a => a.animationName !== 'pike-line-release');
        for (const animation of animations) animation.pause();
        const hole = scene.querySelector('.fishing-landing-water').getBoundingClientRect();
        const parent = fish.parentElement.getBoundingClientRect();
        const samples = [0, 160, 320, 480, 550, 650].map(time => {
          for (const animation of animations) animation.currentTime = time;
          const style = getComputedStyle(fish), matrix = new DOMMatrix(style.transform);
          const [ox, oy] = style.transformOrigin.split(' ').map(parseFloat);
          const wire = line.getBoundingClientRect();
          return { time, lineX: wire.left + wire.width / 2, lineY: wire.bottom,
            mouthX: parent.left + fish.offsetLeft + ox + matrix.e,
            mouthY: parent.top + fish.offsetTop + oy + matrix.f };
        });
        return { holeX: hole.left + hole.width / 2, samples };
      });
      assert.ok(Math.abs(contact.holeX - contact.samples[0].lineX) < 2, 'line enters the center of the opening');
      for (const sample of contact.samples) {
        assert.ok(Math.abs(sample.lineX - sample.mouthX) < 2 && Math.abs(sample.lineY - sample.mouthY) < 2,
          `line remains attached to the same fish mouth at ${sample.time} ms`);
      }
      assert.ok(contact.samples[2].mouthY < contact.samples[0].mouthY, 'the fish rises from the opening');
      assert.equal(await card.isVisible(), false);
      assert.match(await landing.innerText(), /yellow perch.*saved/i);
      const key = await landing.getAttribute('data-fish-key');
      assert.ok(key);
      await page.setViewportSize({ width: 360, height: 700 });
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      assert.equal(await landing.getAttribute('data-fish-key'), key);
      if (process.env.FISHING_LANDING_SCREENSHOT) await page.screenshot({ path: process.env.FISHING_LANDING_SCREENSHOT });
      await press(skip);
    }
    await card.waitFor({ state: 'visible' });
    assert.match(await card.getByRole('heading').innerText(), /yellow perch/i);
    if (reducedMotion) {
      const body = await card.locator('[data-reward-body]').boundingBox();
      for (const selector of ['.pike-mount', '.pike-saved', '.fishing-catch-reward', '[data-reward-next]', '[data-reward-lake]']) {
        const box = await card.locator(selector).boundingBox();
        assert.ok(box && box.y >= body.y && box.y + box.height <= body.y + body.height, `${selector} stays visible in landscape`);
      }
    }
    const after = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).landedFish);
    assert.deepEqual(after, before, 'resize and skipping presentation preserve the exact saved fish');
    assert.deepEqual(q.errors, []);
  } finally { await page.close(); }
}

await withBrowser(async browser => {
  await checkLanding(browser, false);
  await checkLanding(browser, true);
});
console.log('PASS: phone landing focus, resize, skip, reduced-motion receipt and exact saved specimen');
