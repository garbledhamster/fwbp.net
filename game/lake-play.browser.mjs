import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const mode of ['Campaign', 'Practice']) {
    for (const viewport of [
      { width: 1200, height: 720 },
      { width: 320, height: 720 },
      { width: 720, height: 320 },
    ]) {
      const mobile = viewport.width !== 1200;
      const { leave, page, action, enter, findFish, button, press, tick, errors } = await practicePage(browser, { mobile });
      await page.setViewportSize(viewport);
      const ambient = page.locator('.fishing-background-fish');
      assert.equal(await ambient.filter({ visible: true }).count(), 0, 'the site keeps its own illustrated fish');

      await enter(mode);
      const water = await page.locator('.lake > .dive:visible').evaluateAll(bands => bands.map(band =>
        [...band.querySelectorAll('.fishing-background-fish')].filter(fish =>
          fish.getClientRects().length && getComputedStyle(fish).visibility === 'visible')
          .map(fish => {
            const { left, right, width, top, height } = fish.getBoundingClientRect();
            return { left, right, width, center: (left + width / 2) / innerWidth, y: top + height / 2,
              anchor: parseFloat(fish.style.left) / 100,
              decorative: fish.getAttribute('aria-hidden') === 'true'
                && getComputedStyle(fish).pointerEvents === 'none' };
          })));
      assert.equal(water.length, 2, 'the water ends at the selected hole depth');
      assert.ok(water.every(band => band.length > 0), 'background fish appear through every playable band');
      assert.ok(water.flat().some(fish => fish.anchor < .35) && water.flat().some(fish => fish.anchor > .65),
        'background fish swim from anchors on both sides of the lake');
      assert.ok(water.flat().every(fish => fish.decorative && fish.left >= 0 && fish.right <= viewport.width),
        'background fish stay inside the water and are decorative');

      {
        const swimmers = page.locator('.fishing-swimmer');
        await swimmers.first().waitFor();
        assert.equal(await page.locator('.fishing-target, .fishing-candidate').count(), 0,
          'Campaign has no preselected fish or selection controls');
        await findFish();
        const active = await swimmers.first().boundingBox();
        assert.ok(water.flat().every(fish => fish.width < active.width), 'live swimmers are larger than background fish');
        assert.ok(await swimmers.evaluateAll(fish => fish.every(el =>
          !el.matches('button, [tabindex], [role=button]') && getComputedStyle(el, '::before').content === 'none')),
          'free swimmers have no focus target or selection marker');
      }

      await leave();
      assert.equal(await ambient.filter({ visible: true }).count(), 0, 'leaving restores the illustrated site');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS: ${mode} lake coverage and active fish at ${viewport.width}×${viewport.height}`);
    }
  }
});
