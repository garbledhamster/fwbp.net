import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

// #94 replaced the old Solo Level 2 skill award. Campaign ranks remain separate.
await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const { page, tray, action, enter, leave, press, findFish, waitForBite, tick, reelToHole, errors } =
      await practicePage(browser, { mobile });
    const read = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const before = await read();
    await enter('Practice', 'Yellow perch');
    for (let attempt = 0; attempt < 2; attempt++) {
      await findFish({ species: 'perch' });
      await press(action);
      await waitForBite();
      await tick(700);
      await press(action);
      await reelToHole();
      const landing = page.locator('[data-landing-beat]:visible');
      if (await landing.isVisible()) await press(landing.locator('[data-landing-continue]'));
      await action.filter({ hasText: /^Fish again$/ }).waitFor();
      assert.match(await tray.getByRole('status').textContent(), /yellow perch landed.*practice only/i);
      assert.equal(await tray.locator('.fishing-skills').isHidden(), true, 'Solo does not offer an outing skill award');
      assert.equal(await page.locator('.fishing-celebration').isHidden(), true, 'Solo does not announce a progress milestone');
      assert.deepEqual(await read(), before, 'each Solo landing leaves the complete profile unchanged');
      if (!attempt) await press(action);
    }
    await leave();
    assert.deepEqual(await read(), before);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS: ${mobile ? '320px touch' : 'desktop keyboard'} repeated Solo landings give no progress milestone`);
  }
});
