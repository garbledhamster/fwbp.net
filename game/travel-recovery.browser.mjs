import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

// The Campaign may place a visiting angler at a non-starter hole.
const spot = 'E4';
const candidateScenarios = ['lost-reply', 'reload-after-commit', 'reload-after-abort', 'retry', 'changed-day'];

const useProfile = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs');
  return input ? applyProfile(input) : loadProfile();
}, command);

async function interruptArrival(page, scenario) {
  await page.evaluate(interruption => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (profile, key) {
      const match = Object.keys(profile?.travel?.receipts ?? {});
      const request = put.call(this, profile, key);
      if (this.name !== 'profile' || key !== 'campaign' || match.length !== 1) return request;

      window.interruptedTrip = match[0];
      IDBObjectStore.prototype.put = put;
      const transaction = this.transaction;
      if (interruption === 'lost-reply' || interruption === 'reload-after-commit') {
        transaction.oncomplete = () => {
          if (interruption === 'lost-reply') transaction.onabort(new Event('abort'));
        };
      } else {
        request.addEventListener('success', () => transaction.abort(), { once: true });
      }
      return request;
    };
  }, scenario);
}

async function checkArrival(browser, scenario) {
  const context = await browser.newContext();
  try {
    const qa = await practicePage(context);
    const { page, openGame, tray } = qa;
    const load = () => useProfile(page);
    const press = control => control.press('Enter');
    const campaign = () => press(page.getByRole('button', { name: 'Campaign', exact: true }));
    const trip = page.getByRole('dialog', { name: 'Crossing the ice' });
    const retry = trip.getByRole('button', { name: 'Retry arrival' });
    const arrival = trip.getByRole('button', { name: 'Fish', exact: true });
    const { profile } = await useProfile(page, { type: 'award', key: 'earlier-outing:0', outcome: 'landed', catch: { points: 100 } });
    await useProfile(page, { type: 'buy', id: 'starter-license', revision: profile.revision });
    await useProfile(page, { type: 'buy-vehicle', vehicleId: 'snowdog' });
    await useProfile(page, { type: 'equip-vehicle', vehicleId: 'snowdog' });
    const { profile: outing } = await useProfile(page, { type: 'begin-day' });
    assert.equal((await useProfile(page, { type: 'open-hole', dayId: outing.day.id, cellId: spot, drilled: true })).status, 'hole-opened');
    assert.equal((await useProfile(page, { type: 'open-hole', dayId: outing.day.id, cellId: 'A3', drilled: true })).status, 'hole-opened');
    await useProfile(page, { type: 'commit-attempt', dayId: outing.day.id, index: 0, key: 'earlier-attempt:0' });
    await useProfile(page, { type: 'clock', dayId: outing.day.id, elapsedMs: 14_000 });

    await openGame();
    await campaign();
    const map = page.locator('.fishing-map[open]');
    await press(map.locator(`[data-map-cell="${spot}"]`));
    assert.equal(await map.locator('.ride-picker').isVisible(), false, 'travel from an open hole is on foot');
    assert.match(await map.locator('[data-travel-active]').textContent(), /walk/i);
    const before = await load();
    assert.equal(before.elapsedMs, 14_000);
    assert.deepEqual(before.day.attempts, ['earlier-attempt:0']);
    await interruptArrival(page, scenario);
    await press(map.locator('[data-map-drill]'));
    await trip.waitFor();
    for (let tick = 0; tick < 180 && !await trip.locator('[data-overlay], [data-stop]').filter({ visible: true }).count(); tick++) {
      await page.clock.runFor(500);
      const pass = trip.locator('[data-encounter-continue]:visible');
      if (await pass.count()) await press(pass);
      const pull = trip.locator('[data-recovery-pull]:visible');
      if (await pull.count()) await press(pull);
    }

    const pending = trip.getByRole('heading', { name: `Arriving at ${spot}` });
    const expected = scenario === 'lost-reply' ? arrival : scenario === 'reload-after-commit' ? pending : retry;
    await expected.waitFor();
    const interruptedId = await page.evaluate(() => window.interruptedTrip);
    assert.ok(interruptedId);
    const interrupted = await load();
    const committed = scenario === 'lost-reply' || scenario === 'reload-after-commit';
    assert.equal(Object.keys(interrupted.travel.receipts).length, Number(committed));

    if (scenario === 'changed-day') {
      const other = await practicePage(context);
      await other.openGame();
      await press(other.page.getByRole('button', { name: 'Campaign', exact: true }));
      await press(other.page.locator('.fishing-map[open] [data-map-end]'));
      await packStarterGear(other.page, other.press);
      await press(other.page.locator('.fishing-day-recap[open] [data-recap-next]'));
      await other.page.locator('.fishing-map[open]').waitFor();
      const fresh = await useProfile(other.page);
      assert.notEqual(fresh.day.id, before.day.id);
      await page.bringToFront();
      await press(retry);
      await trip.getByRole('heading', { name: 'Fishing day changed' }).waitFor();
      await trip.getByText(/the fishing day changed in another tab/i).waitFor();
      await press(trip.getByRole('button', { name: 'Back to map' }));
      await map.getByText(/the map shows the current day/i).waitFor();
      assert.equal(await map.locator('[data-map-cell="A3"]').evaluate(cell => cell === document.activeElement), true);
      assert.equal(await map.locator('[data-spot-menu]').isVisible(), false);
      await press(map.locator('[data-map-cell="A3"]'));
      assert.equal(await map.locator('[data-map-drill]').isEnabled(), true);
      assert.deepEqual(await load(), fresh, 'the stale arrival never updates the new day or wallet');
      return;
    }

    if (scenario.startsWith('reload-')) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 15_000 });
      await openGame();
      await campaign();
    } else if (scenario === 'retry') {
      await press(retry);
    }
    await arrival.waitFor();
    const after = await load();
    const receipts = Object.entries(after.travel.receipts);
    assert.equal(receipts.length, 1);
    const [id, receipt] = receipts[0];
    assert.equal(id, interruptedId);
    assert.deepEqual(receipt, { dayId: before.day.id, cellId: spot, modeId: 'walk', coins: 0, saveEpoch: before.saveEpoch ?? null });
    assert.equal(after.coins, before.coins + receipt.coins);
    assert.equal(after.elapsedMs, before.elapsedMs);
    assert.deepEqual(after.day, { ...before.day, currentSpot: spot, arrivalTrip: id });
    await press(arrival);
    await tray.locator('[data-exit]:enabled').waitFor();
    assert.deepEqual((await load()).travel.receipts, after.travel.receipts);
  } finally {
    await context.close();
  }
}

await withBrowser(async browser => {
  for (const scenario of candidateScenarios) {
    try {
      await checkArrival(browser, scenario);
      console.log(`PASS homepage Campaign travel receipt: ${scenario}`);
    } catch (error) {
      console.error(`FAIL homepage Campaign travel receipt: ${scenario}`, error);
      process.exitCode = 1;
    }
  }
});
