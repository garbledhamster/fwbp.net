import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const qa = await practicePage(browser, { mobile });
    const { page, tray, action, enter, leave, press, findFish, waitForBite, tick, reelToHole, errors } = qa;
    const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    await page.evaluate(async () => {
      const { applyProfile } = await import('./game/profile.mjs');
      await applyProfile({ type: 'award', key: 'legacy-practice:0', mode: 'practice', speciesId: 'walleye', outcome: 'landed', catch: { points: 10 } });
    });
    const baseline = await profile();
    assert.deepEqual(baseline.caughtSpecies, ['walleye'], 'the fixture retains a historical Practice catch');
    const guide = page.locator('#fish-guide-toggle');
    await guide.click();
    await page.locator('.fish-mode-hint span').filter({ hasText: '1 / 6 species. Land fish in Campaign,' }).waitFor();
    if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/guide-before-${mobile ? 'phone' : 'desktop'}.png` });
    await guide.click();
    await page.evaluate(async () => {
      const card = document.createElement('section');
      card.id = 'uncaught-test-card';
      document.body.append(card);
      const { fillSpeciesCard } = await import('./game/collection.mjs?v=practice-94');
      fillSpeciesCard(card, 'perch', { profile: await (await import('./game/profile.mjs')).loadProfile() });
    });
    await page.locator('#uncaught-test-card').getByText('Catch this species in Campaign to learn its lure tip.', { exact: true }).waitFor();
    await page.locator('#uncaught-test-card').evaluate(el => el.remove());
    await qa.openGame();
    await press(page.getByRole('dialog', { name: 'Choose an outing' }).getByRole('button', { name: 'Tutorial', exact: true }));
    const tutorial = page.getByRole('dialog', { name: 'Tutorial', exact: true });
    assert.match(await tutorial.innerText(), /practice stays in this session and earns no progress/i);
    await press(tutorial.getByRole('button', { name: 'Practice', exact: true }));
    const picker = page.getByRole('dialog', { name: 'Choose a fish' });
    assert.match(await picker.innerText(), /practice stays in this session and earns no progress/i);
    await press(picker.getByRole('button', { name: 'Yellow perch', exact: true }));
    await tray.locator('[data-exit]:enabled').waitFor();
    for (let attempt = 0; attempt < 2; attempt++) {
      await findFish();
      await press(action);
      await waitForBite();
      await tick(700);
      await press(action);
      await reelToHole();
      const landing = page.locator('[data-landing-beat]:visible');
      if (!attempt && !mobile) {
        await landing.waitFor();
        assert.match(await landing.innerText(), /yellow perch.*practice only/i);
      }
      if (await landing.isVisible()) await press(landing.locator('[data-landing-continue]'));
      await action.filter({ hasText: /^Fish again$/ }).waitFor();
      assert.match(await tray.getByRole('status').textContent(), /yellow perch landed.*practice only/i);
      assert.deepEqual(await profile(), baseline, 'a Solo landing never writes profile progress');
      if (!attempt) await press(action);
    }
    await leave();
    assert.deepEqual(await profile(), baseline, 'leaving repeated Practice preserves the full saved profile');

    await enter('Campaign', 'A3');
    const before = await profile();
    const species = before.day.rosters.A3.find(fish => fish.speciesId === 'perch');
    assert.ok(species, 'seeded Campaign hole has a perch');
    await findFish({ species: 'perch' });
    await press(action);
    await waitForBite();
    await tick(700);
    await press(action);
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const request = original.call(this, value, ...args);
        if (Object.keys(value?.landedFish ?? {}).length) {
          IDBObjectStore.prototype.put = original;
          queueMicrotask(() => this.transaction.abort());
        }
        return request;
      };
    });
    await reelToHole();
    const save = tray.getByRole('button', { name: 'Save catch', exact: true });
    await save.waitFor();
    assert.deepEqual((await profile()).caughtSpecies, ['walleye'], 'failed Campaign write gives no new recognition');
    await press(save);
    const landing = page.locator('[data-landing-beat]:visible');
    const catchDialog = page.locator('.fishing-catch-popup[open]');
    await landing.or(catchDialog).first().waitFor();
    if (await landing.isVisible()) await page.clock.runFor(1500);
    await catchDialog.waitFor();
    assert.deepEqual((await profile()).caughtSpecies.sort(), ['perch', 'walleye']);
    await press(catchDialog.getByRole('button', { name: 'My Lake', exact: true }));
    const lake = page.getByRole('dialog', { name: 'My Lake', exact: true });
    await lake.getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
    await press(lake.getByRole('button', { name: 'Learn this tip', exact: true }));
    await lake.getByRole('button', { name: 'Tip learned', exact: true }).waitFor();
    assert.deepEqual((await profile()).studiedSpecies, ['perch']);
    await qa.closeDialog(lake, lake.getByRole('button', { name: 'Back to catch', exact: true }));
    assert.equal(await tray.locator('.fishing-studied-cue').isHidden(), true, 'the current encounter does not acquire the newly learned cue');
    await qa.closeDialog(catchDialog, catchDialog.locator('[data-reward-close]'));
    await leave();
    await enter('Practice');
    await findFish();
    const cue = tray.locator('.fishing-studied-cue');
    assert.equal(await cue.isVisible(), true, 'the learned tip appears in a later encounter');
    assert.match(await cue.textContent(), /Jig.*Yellow perch/i);
    assert.match(await cue.locator('use').getAttribute('href'), /#jig$/);
    await leave();
    await press(page.getByRole('dialog', { name: 'Tutorial', exact: true }).getByRole('button', { name: 'Back to outings' }));
    await qa.closeDialog(page.getByRole('dialog', { name: 'Choose an outing' }), page.getByRole('button', { name: 'Back to the site' }));
    await guide.click();
    await page.locator('.fish-mode-hint span').filter({ hasText: '2 / 6 species. Land fish in Campaign,' }).waitFor();
    if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/guide-after-${mobile ? 'phone' : 'desktop'}.png` });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS: ${mobile ? '320px touch' : 'desktop keyboard'} Solo isolation, Campaign retry and learning`);
  }
});
