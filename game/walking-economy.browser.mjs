import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { page } = await practicePage(browser);
  try {
    const result = await page.evaluate(async () => {
      const { applyProfile, loadProfile } = await import('./game/profile.mjs');
      const initial = await loadProfile();
      const permit = await applyProfile({ type: 'buy', id: 'starter-license', revision: initial.revision });
      const { profile: started } = await applyProfile({ type: 'begin-day' });
      const arrived = await applyProfile({
        type: 'complete-travel', dayId: started.day.id, cellId: 'A3',
        tripId: 'wallet-proof', modeId: 'walk', coins: 0, saveEpoch: started.saveEpoch ?? null,
      });
      const catchResults = [];
      for (let index = 0; index < 2; index++) {
        const key = `perch-wallet:${index}`;
        const catchResult = await applyProfile({ type: 'award', key, mode: 'campaign', speciesId: 'perch',
          outcome: 'landed', catch: { speciesId: 'perch', points: 20, quality: 1, length: 8, age: 3,
            offense: 8, grade: 'Standard', hook: { id: 'starter-hook', name: 'Starter hook' },
            line: { id: 'starter-line', name: 'Starter line' } } });
        catchResults.push(catchResult.status);
      }
      const catchReward = await applyProfile({ type: 'collect-fish', speciesId: 'perch' });
      const questReward = await applyProfile({ type: 'collect-quest' });
      const buy = await applyProfile({ type: 'buy-vehicle', vehicleId: 'snowdog' });
      return { permit: permit.status, arrived: arrived.status, routeCoins: arrived.profile.travel.receipts['wallet-proof'].coins,
        catchResults, catchClaim: catchReward.status, questClaim: questReward.status, balance: questReward.profile.coins, bought: buy.status };
    });
    assert.deepEqual(result, { permit: 'bought', arrived: 'travel-arrived', routeCoins: 0,
      catchResults: ['awarded', 'awarded'], catchClaim: 'claimed', questClaim: 'claimed', balance: 45, bought: 'vehicle-bought' });
    console.log('PASS: two saved perch rewards and Daily Perch can buy the Snowdog without route coins');
  } finally {
    await page.close();
  }
});
