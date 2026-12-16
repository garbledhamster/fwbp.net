import assert from 'node:assert/strict';
import { activeDrillLimit, drillPasses, starterAuger } from './drilling.mjs';
import { gearFits } from './gear-packing.mjs';
import { endMapDay, finishDrilling, practicePage, withBrowser } from './browser-qa.mjs';

async function seedWallet(page) {
  await page.evaluate(async () => {
    const { applyProfile } = await import('./game/profile.mjs');
    const { profile } = await applyProfile({ type: 'award', key: 'earlier-outing:0', outcome: 'landed', catch: { points: 100 } });
    await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
  });
}

await withBrowser(async (browser) => {
  const conditions = [];
  for (const assisted of [false, true]) {
    const qa = await practicePage(browser, { mobile: assisted });
    const { page, press, tray } = qa;
    await seedWallet(page);
    await qa.openGame();
    await press(page.locator('[data-mode="campaign"][data-area="starter-shore"]'), 'Enter');
    const map = page.locator('.fishing-map');
    const drill = page.locator('.ice-travel-drill .fishing-drill');
    const drillProgress = drill.locator('[data-drill-depth]');
    const pressure = drill.locator('[data-drill-pressure]');
    const turn = drill.locator('[data-drill-turn]');
    const stage = drill.locator('.drill-stage');
    const cell = id => map.locator(`[data-map-cell="${id}"]`);
    const open = map.locator('[data-map-drill]');

    if (assisted) await press(cell('E4'), 'Enter');
    else await cell('E4').click();
    assert.match(await map.locator('[data-map-info]').textContent(), /10 ft/);
    await press(open, 'Enter');
    const shallowCue = await drill.locator('[data-drill-progress]').textContent();
    assert.match(shallowCue, /0 of 4 taps/);
    await press(turn);
    assert.ok(Number(await drillProgress.getAttribute('value')) > 0);
    await press(drill.locator('[data-drill-back]'), 'Enter');
    await press(page.locator('.ice-travel [data-stop-back]'), 'Enter');
    await map.waitFor();
    assert.equal(await map.locator('[data-hole-open]').count(), 0);
    assert.match(await map.locator('[data-map-allowance]').textContent(), /2 of 2 new holes/);

    await press(cell('A3'), 'Enter');
    await press(open, 'Enter');
    assert.match(await drill.locator('[data-drill-progress]').textContent(), /0 of 5 taps/, 'the two shore spots require different effort');
    assert.equal(await drillProgress.getAttribute('value'), '0');
    assert.equal(await drill.getByRole('button', { name: /skip/i }).count(), 0);
    if (assisted) {
      await turn.focus();
      await page.keyboard.down('Space');
      await page.clock.runFor(activeDrillLimit + 30);
      await page.keyboard.up('Space');
      await drill.getByText('Ice cleared with help.', { exact: true }).waitFor();
      await page.clock.runFor(250);
    } else {
      let elapsed = 0;
      for (const [index, pass] of drillPasses(starterAuger, 15).entries()) {
        for (let i = 0; i < pass.taps; i++) {
          await turn.focus();
          await page.keyboard.down('Space');
          assert.equal(await stage.getAttribute('data-pressed'), 'true');
          await page.clock.runFor(60);
          await page.keyboard.up('Space');
          assert.equal(await stage.getAttribute('data-pressed'), 'false');
          await page.clock.runFor(100);
          elapsed += 160;
        }
        assert.match(await turn.textContent(), /Press and hold/);
        await page.keyboard.down('Space');
        const halfway = Math.round(pass.holdMs / 2);
        await page.clock.runFor(halfway);
        assert.ok(Number(await pressure.getAttribute('value')) >= 40, 'pressure fills during play');
        if (process.env.FISHING_EVIDENCE_DIR && index === 1)
          await page.screenshot({ path: `${process.env.FISHING_EVIDENCE_DIR}/drilling.png` });
        await page.clock.runFor(pass.holdMs - halfway + 30);
        elapsed += pass.holdMs + 30;
        await page.keyboard.up('Space');
        if (index < 2) assert.ok(Number(await drillProgress.getAttribute('value')) >= (index + 1) * 33);
      }
      assert.ok(elapsed < 9000);
      await page.clock.runFor(450);
    }
    await tray.locator('[data-exit]:enabled').waitFor();
    const drilled = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).drilledHoles ?? 0);
    assert.equal(drilled, assisted ? 0 : 1, 'deadline help earns no drilling practice');
    const water = await tray.locator('[data-water]').textContent();
    const bands = await page.locator('.lake > .dive:visible').count();
    assert.match(water, /A3.*15 ft.*Weed edge/);
    conditions.push({ water, bands });
    assert.equal(await tray.locator('meter').getAttribute('max'), '8');

    await press(tray.locator('[data-open-map]'), 'Enter');
    await map.waitFor();
    assert.equal(await cell('A3').getAttribute('data-hole-open'), '');
    await press(cell('E4'), 'Enter');
    assert.equal(await open.isDisabled(), false);
    await press(open, 'Enter');
    await finishDrilling(page);
    await tray.locator('[data-water]').filter({ hasText: 'E4' }).waitFor();
    await press(tray.locator('[data-open-map]'), 'Enter');
    await map.waitFor();
    assert.match(await map.locator('[data-map-allowance]').textContent(), /0 of 2 new holes/);

    const deepSpot = await map.locator('[data-map-cell][data-depth="deep"]:not([data-guest])').first().getAttribute('data-map-cell');
    assert.ok(deepSpot, 'an unoccupied deep-water spot is available');
    await press(map.locator('[data-layer-toggle]'), 'Enter');
    await map.getByRole('radio', { name: 'Temperature' }).check();
    await press(map.locator('#map-layers [data-info-close]'), 'Enter');
    await press(cell(deepSpot), 'Enter');
    assert.match(await map.locator('[data-map-permit]').textContent(), /Mille Lacs permit.*Owned/);
    assert.equal(await cell(deepSpot).locator('.fishing-map-lock-mark').isVisible(), false);
    assert.match(await map.locator('[data-map-info]').textContent(), new RegExp(`${deepSpot} · Unlocked · .*°F`));
    assert.equal(await open.isDisabled(), true, 'the daily limit applies to deep water too');

    await press(map.locator('[data-spot-close]'), 'Enter');
    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-return-fishing]'), 'Enter');
    await map.waitFor({ state: 'hidden' });
    await press(tray.locator('[data-exit]'), 'Enter');
    await press(page.locator('.fishing-pause [data-action="shop"]'), 'Enter');
    const shop = page.locator('.fishing-shop');
    await shop.locator('[data-shop-grid]').waitFor();
    const line = await qa.selectTackle('stronger-line');
    await press(line.getByRole('button', { name: 'Buy Stronger line', exact: true }), 'Enter');
    await press(line.getByRole('button', { name: 'Equip Stronger line', exact: true }), 'Enter');
    await line.getByText('Equipped for next outing', { exact: true }).waitFor();
    await qa.closeDialog(shop, shop.locator('[data-shop-back]'));
    const pause = page.locator('.fishing-pause');
    await qa.closeDialog(pause, pause.locator('[data-action="resume"]'));
    await press(tray.locator('[data-open-map]'), 'Enter');
    await map.waitFor();

    await press(cell('A3'), 'Enter');
    await press(open, 'Enter');
    await tray.locator('[data-water]').filter({ hasText: 'A3' }).waitFor();
    assert.equal(await drill.isVisible(), false);
    assert.equal(await tray.locator('[data-water]').textContent(), water);
    assert.equal(await tray.locator('meter').getAttribute('max'), '8', 'returning to an open hole keeps the active line');
    assert.match(await tray.locator('[data-run-progress]').textContent(), /1\/6/);

    await qa.leave();
    await press(page.locator('.fishing-title[open]').getByRole('button', { name: 'Exit Game' }), 'Enter');
    await page.locator('body:not([data-game-session])').waitFor();
    assert.equal(await page.locator('.lake > .dive:visible').count(), 7, 'exiting the game restores the site lake');
    await qa.openGame();
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    const recap = page.locator('.fishing-day-recap[open]');
    const packing = page.getByRole('dialog', { name: 'Pack your gear' });
    await map.and(page.locator('[open]')).or(recap).or(packing).waitFor();
    if (await map.isVisible()) {
      await endMapDay(map, press);
      await packing.or(recap).waitFor();
    }
    if (await packing.isVisible()) {
      const state = await page.evaluate(async () => (await (await import('./game/profile.mjs')).loadProfile()).gearPacking);
      for (const item of state.items) {
        let spot;
        for (let y = 0; y < state.rows && !spot; y++) for (let x = 0; x < state.columns && !spot; x++) {
          if (gearFits(state, item, { x, y, rotated: false })) spot = { x, y, rotated: false };
        }
        assert.ok(spot, `there is room to pack ${item.id}`);
        await press(packing.locator(`[data-packing-item="${item.id}"]`), 'Enter');
        await press(packing.locator(`[data-packing-cell="${spot.x},${spot.y}"]`), 'Enter');
        await packing.locator(`.packing-placed[data-packing-item="${item.id}"]`).waitFor();
        state.placements[item.id] = spot;
      }
      await press(packing.getByRole('button', { name: 'Finish packing' }), 'Enter');
    }
    await press(recap.locator('[data-recap-exit]'), 'Enter');
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await press(recap.locator('[data-recap-next]'), 'Enter');
    await map.waitFor();
    const nextDeep = await map.locator('[data-map-cell="C1"]:not([data-guest]), [data-map-cell="B2"]:not([data-guest]), [data-map-cell="C2"]:not([data-guest])').first().getAttribute('data-map-cell');
    assert.ok(nextDeep, 'an unoccupied deep-water spot is available next day');
    await press(cell(nextDeep), 'Enter');
    await press(open, 'Enter');
    await finishDrilling(page);
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.equal(await tray.locator('meter').getAttribute('max'), '12', 'new equipment applies next outing');
    assert.ok(await page.locator('.lake > .dive:visible').count() > bands, 'deep holes extend the playable water');
    assert.deepEqual(qa.errors, []);
    await page.close();
  }
  assert.deepEqual(conditions[0], conditions[1], 'manual drilling and deadline help open identical hole conditions');
});
console.log('Mouse, keyboard and touch drill progress, cancellation, deadline help, permit flow and gear passed.');
