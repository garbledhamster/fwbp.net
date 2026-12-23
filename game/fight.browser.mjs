import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, action, button, enter, press, findFish, waitForBite, tick, reelToHole, errors } = await practicePage(browser, { mobile });
    await page.evaluate(() => { const rolls = [.98, .2, .5, .4, .1]; let n = 0; Math.random = () => rolls[n++ % rolls.length]; });
    await enter('Practice', 'Muskie');
    await press(button('Spoon'));
    await findFish({ species: 'muskie' });
    await press(action);
    await waitForBite();
    await tick(700);
    await press(action);
    const meter = page.getByRole('meter', { name: 'Reel feedback' });
    await meter.waitFor();
    const rig = page.locator('.fishing-line-rig[data-attached]');
    await rig.waitFor();
    const mouthGap = await rig.evaluate(el => {
      const hook = new DOMPoint().matrixTransform(el.getScreenCTM());
      const fish = document.querySelector('.fishing-target');
      const box = fish.getBoundingClientRect();
      const mouthX = fish.hasAttribute('data-facing-right') ? 238 / 245 : 7 / 245;
      return Math.hypot(hook.x - box.left - box.width * mouthX, hook.y - box.top - box.height * 42 / 72);
    });
    assert.ok(mouthGap < 1, 'the attached line reaches the fish mouth');
    const out = async () => Number(await meter.getAttribute('aria-valuenow'));
    const initial = await out();
    await tick(800);
    assert.ok(await out() > initial, 'a hooked fish takes line without input');
    for (const [roll, expected] of [[0, 'hold'], [.5, 'slip'], [.99, 'reel']]) {
      await page.evaluate(value => { Math.random = () => value; }, roll);
      await press(action);
      assert.equal(await meter.getAttribute('data-outcome'), expected);
      await tick(450);
    }
    await page.evaluate(() => { Math.random = () => .99; });
    await reelToHole();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS: Muskie Hold, Slip, Reel and landing (${mobile ? 'touch' : 'keyboard'})`);
  }
});
