import assert from 'node:assert/strict';
import { practicePage, withBrowser, finishDrilling } from './browser-qa.mjs';

const read = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());

function matchingSwap(board) {
  for (let a = 0; a < 25; a++) {
    const neighbors = [a % 5 === 4 ? -1 : a + 1, a + 5];
    for (const b of neighbors.filter(i => i >= 0 && i < 25)) {
      const trial = [...board];
      [trial[a], trial[b]] = [trial[b], trial[a]];
      if (trial.some((tile, i) => (i % 5 < 3 && tile === trial[i + 1] && tile === trial[i + 2])
        || (i < 15 && tile === trial[i + 5] && tile === trial[i + 10]))) return [a, b];
    }
  }
  throw new Error('Saved board has no matching move');
}

const mobileCases = process.env.FISHING_WALK_CASE ? [process.env.FISHING_WALK_CASE === 'touch'] : [false, true];
await withBrowser(async browser => {
  for (const mobile of mobileCases) {
    const { page, press, openGame, errors } = await practicePage(browser, { mobile, viewport: mobile ? { width: 390, height: 844 } : undefined });
    try {
      await page.evaluate(async () => {
        const { applyProfile, loadProfile } = await import('./game/profile.mjs');
        const profile = await loadProfile();
        await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
      });
      await openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
      const map = page.locator('.fishing-map[open]');
      await map.waitFor();
      const before = await read(page);
      await press(map.locator('[data-map-cell="A3"]'), 'Enter');
      const start = map.locator('[data-map-drill]');
      if (mobile) await start.tap(); else await start.press('Enter');
      await press(map.locator('[data-ride-go]'), 'Enter');
      const trip = page.getByRole('dialog', { name: 'Crossing the ice' });
      await trip.waitFor();
      const until = async locator => {
        for (let step = 0; step < 700 && !(await locator.isVisible()); step++) await page.clock.runFor(100);
        await locator.waitFor();
      };
      const steer = side => press(trip.getByRole('button', { name: 'Steer ' + side }), 'Enter');
      await steer('left');
      const lead = page.locator('.fishing-walking-lead[open]');
      const tentHelp = trip.getByRole('button', { name: 'Help set up tent' });
      await until(tentHelp);
      if (mobile) {
        await press(trip.getByRole('button', { name: 'Ask about rare fish' }), 'Enter');
        await until(trip.getByRole('button', { name: 'Show on map' }));
        assert.match(await trip.locator('[data-encounter-message]').textContent(), /trophy .* at [A-F][1-4]/i);
        await press(trip.getByRole('button', { name: 'Show on map' }), 'Enter');
        await press(lead.getByRole('button', { name: 'Back to crossing' }), 'Enter');
        assert.equal((await read(page)).day.tentChoice.branch, 'hint');
      } else {
        await press(tentHelp, 'Enter');
        const tent = page.getByRole('dialog', { name: 'Tackle tent' });
        await press(tent.getByRole('button', { name: 'Help set up', exact: true }), 'Enter');
        const first = tent.locator('[data-tile="0"]');
        await first.waitFor();
        const savedBoard = (await read(page)).day.tentChoice.board;
        await press(tent.getByRole('button', { name: 'Return to walk' }), 'Enter');
        await press(tentHelp, 'Enter');
        await first.waitFor();
        assert.deepEqual((await read(page)).day.tentChoice.board, savedBoard);
        for (let n = 0; n < 6; n++) {
          const choice = (await read(page)).day.tentChoice;
          if (choice.won) break;
          const [a, b] = matchingSwap(choice.board);
          await press(tent.locator(`[data-tile="${a}"]`), 'Enter');
          await press(tent.locator(`[data-tile="${b}"]`), 'Enter');
          await page.waitForFunction(() => !document.querySelector('.tent-puzzle')?.hasAttribute('aria-busy'));
        }
        await tent.getByText(/Tent set up/).waitFor();
        await press(tent.getByRole('button', { name: 'Return to walk' }), 'Enter');
        assert.equal((await read(page)).coins, before.coins + 5);
      }
      await press(trip.locator('[data-encounter-continue]'), 'Enter');
      await steer('right');
      const pull = trip.getByRole('button', { name: 'Pull up' });
      await until(pull);
      const progress = trip.getByRole('progressbar', { name: 'Trip progress' });
      const frozen = await progress.getAttribute('value');
      await page.clock.runFor(5000);
      assert.equal(await progress.getAttribute('value'), frozen);
      const count = trip.locator('[data-recovery-count]');
      assert.equal(await count.textContent(), '0 / 6');
      await press(pull, 'Enter');
      assert.equal(await count.textContent(), '1 / 6');
      await press(trip.getByRole('button', { name: 'Pause' }), 'Enter');
      await page.clock.runFor(1500);
      await press(trip.getByRole('button', { name: 'Resume', exact: true }), 'Enter');
      assert.equal(await count.textContent(), '1 / 6');
      if (!mobile) {
        await pull.focus();
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        assert.equal(await count.textContent(), '2 / 6');
      }
      for (let i = mobile ? 1 : 2; i < 6; i++) await press(pull, 'Enter');
      await page.clock.runFor(mobile ? 32 : 3100);
      assert.equal(await pull.isVisible(), false);

      // A3's first patch recovers into the left lane. Cross to the rival on the right.
      await steer('right');
      await steer('right');
      const quest = trip.getByRole('button', { name: 'Ask about quest' });
      await until(quest);
      await press(quest, 'Enter');
      const showQuest = trip.getByRole('button', { name: 'Show on map' });
      await until(showQuest);
      assert.match(await trip.locator('[data-encounter-message]').textContent(), /yellow perch.*[A-F][1-4]/i);
      await press(showQuest, 'Enter');
      await lead.getByText('Still walking to A3.').waitFor();
      await press(lead.getByRole('button', { name: 'Back to crossing' }), 'Enter');
      await press(trip.locator('[data-encounter-continue]'), 'Enter');
      const drill = trip.getByRole('button', { name: 'Drill', exact: true });
      await until(drill);
      await press(drill, 'Enter');
      await finishDrilling(page);
      const after = await read(page);
      assert.equal(after.day.currentSpot, 'A3');
      assert.equal(after.day.manualDrills, 1);
      assert.equal(after.day.rare.fishKey, before.day.rare.fishKey);
      assert.equal(Object.values(after.travel.receipts).at(-1).coins, 0);
      assert.deepEqual(errors, []);
      console.log(`PASS: ${mobile ? 'touch rare lead' : 'keyboard tent puzzle'}, rival lead, six pulls with pause, and A3 arrival`);
    } catch (error) {
      console.error(await page.locator('dialog[open]').allTextContents());
      throw error;
    } finally {
      await page.close();
    }
  }
});
