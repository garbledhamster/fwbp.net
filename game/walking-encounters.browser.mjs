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

async function checkQuest(page, trip, press, label, shot) {
  const card = trip.locator('[data-encounter]');
  await card.waitFor();
  const buttons = card.getByRole('button');
  assert.deepEqual(await buttons.allTextContents(), [label], 'one action resumes the current crossing');
  const message = card.locator('[data-encounter-message]');
  await message.filter({ hasText: /yellow perch/i }).waitFor();
  assert.match(await message.innerText(), /2 yellow perch.*15 coins.*[A-F][1-5]/i);
  assert.equal(await buttons.evaluate(button => button === document.activeElement), true);
  const progress = trip.getByRole('progressbar');
  const paused = await progress.getAttribute('value');
  await page.clock.runFor(700);
  assert.equal(await progress.getAttribute('value'), paused);
  await card.locator('img:not([data-loading])').waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + shot + '.png' });
  await press(buttons, 'Enter');
  await card.waitFor({ state: 'hidden' });
  await page.clock.runFor(500);
  assert.ok(Number(await progress.getAttribute('value')) > Number(paused));
  assert.equal(await trip.locator('[data-destination]').textContent(), 'To A3');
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
      const tentHelp = trip.getByRole('button', { name: 'Help set up tent' });
      await until(tentHelp);
      if (mobile) {
        await press(trip.getByRole('button', { name: 'Ask about rare fish' }), 'Enter');
        await trip.locator('[data-encounter-message]').filter({ hasText: /trophy/i }).waitFor();
        assert.match(await trip.locator('[data-encounter-message]').textContent(), /trophy .* at [A-F][1-4]/i);
        assert.deepEqual(await trip.locator('[data-encounter]').getByRole('button').allTextContents(), ['Continue walk']);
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
      await until(trip.locator('[data-encounter]'));
      await checkQuest(page, trip, press, 'Continue walk', mobile ? 'walk-phone' : 'walk-desktop');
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
  if (!process.env.FISHING_WALK_CASE) {
    const { page, press, errors } = await practicePage(browser);
    try {
      await page.evaluate(async () => {
        const { runIceTravel } = await import('./game/ice-travel.mjs');
        const { default: lake } = await import('./game/lake-map-data.mjs');
        void runIceTravel({
          cell: lake.cells.find(cell => cell.id === 'A3'), modeId: 'truck',
          getQuestLead: async () => { throw new Error('Quest unavailable'); },
        });
      });
      const trip = page.locator('.ice-travel[open]');
      const meet = trip.getByRole('button', { name: 'Talk to angler' });
      for (let i = 0; i < 160 && !await meet.isVisible(); i++) await page.clock.runFor(100);
      await press(meet, 'Enter');
      const card = trip.locator('[data-encounter]');
      await card.getByText(/couldn’t check today’s quest/i).waitFor();
      assert.deepEqual(await card.getByRole('button').allTextContents(), ['Continue ride']);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await card.waitFor({ state: 'hidden' });
      const progress = trip.getByRole('progressbar');
      const resumed = await progress.getAttribute('value');
      await page.clock.runFor(500);
      assert.ok(Number(await progress.getAttribute('value')) > Number(resumed));
      assert.deepEqual(errors, []);
      console.log('PASS: unavailable quest still resumes the truck ride with the keyboard');
    } finally {
      await page.close();
    }
  }

  if (!process.env.FISHING_WALK_CASE) {
    const { page, press, openGame, errors } = await practicePage(browser, {
      mobile: true, viewport: { width: 720, height: 320 }, autoFinishTravel: false,
    });
    try {
      await page.evaluate(async () => {
        const { applyProfile } = await import('./game/profile.mjs');
        const { profile } = await applyProfile({ type: 'award', key: 'ride:0', outcome: 'landed', catch: { points: 100 } });
        await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
        await applyProfile({ type: 'buy-vehicle', vehicleId: 'snowdog' });
        await applyProfile({ type: 'equip-vehicle', vehicleId: 'snowdog' });
      });
      await openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }));
      const map = page.locator('.fishing-map[open]');
      await press(map.locator('[data-map-cell="A3"]'));
      await press(map.locator('[data-map-drill]'));
      const trip = page.locator('.ice-travel[open]');
      await trip.waitFor();
      assert.match(await trip.locator('[data-context]').innerText(), /Snowdog/);
      const meet = trip.getByRole('button', { name: 'Talk to angler' });
      for (let i = 0; i < 400 && !await meet.isVisible(); i++) await page.clock.runFor(100);
      await press(meet);
      await checkQuest(page, trip, press, 'Continue ride', 'ride-landscape');
      const drill = trip.getByRole('button', { name: 'Drill', exact: true });
      for (let i = 0; i < 200 && !await drill.isVisible(); i++) await page.clock.runFor(250);
      await drill.waitFor();
      assert.equal((await read(page)).day.currentSpot, 'A3');
      assert.deepEqual(errors, []);
      console.log('PASS: Snowdog quest, one tap back to the ride and A3 arrival');
    } finally {
      await page.close();
    }
  }
});
