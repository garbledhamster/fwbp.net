import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: true });
const page = await browser.newPage();
try {
  const origin = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
  await page.route('**/ice-map-test.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' }));
  await page.goto(new URL('ice-map-test.html', origin).href);
  await page.evaluate(async () => {
    const { openCampaignMap } = await import('./game/campaign-map.mjs');
    const { starterAuger } = await import('./game/drilling.mjs');
    window.trips = []; window.tripResult = 'back';
    openCampaignMap({ selected: 'E4', day: { id: 'day-one', allowance: 5, opened: [], rosters: {} }, hasAccess: () => true,
      recognizedSpecies: [], pastCatchSpots: [], auger: starterAuger, onSelect() {}, onBack() {},
      travelModes: [{ id: 'walk', name: 'Walk' }, { id: 'snowdog', name: 'Snowdog' }], equippedTravel: 'snowdog',
      travelRoute: (cell, mode) => ({ durationMs: (cell.id === 'E4' ? 10000 : 30000) / (mode === 'walk' ? 1 : 2) }),
      onTravel: async (cell, mode) => { window.trips.push({ cell: cell.id, mode }); return { result: window.tripResult };  },
    });
  });
  const map = page.locator('.fishing-map');
  const ride = id => map.locator(`[data-ride="${id}"]`);
  assert.equal(await map.locator('[data-spot-menu]').isVisible(), false);
  await map.locator('[data-map-cell="E4"]').click();
  assert.equal(await ride('snowdog').getAttribute('aria-pressed'), 'true');
  const first = await map.locator('[data-map-trip-summary]').innerText();
  await ride('walk').click();
  assert.notEqual(await map.locator('[data-map-trip-summary]').innerText(), first);
  assert.equal(await map.locator('[data-travel-equip]').isVisible(), true);
  await map.locator('[data-map-drill]').click();
  await page.waitForFunction(() => window.trips.length === 1);
  assert.deepEqual(await page.evaluate(() => window.trips[0]), { cell: 'E4', mode: 'walk' });
  assert.equal(await map.isVisible(), true, 'Back returns to the same map');
  assert.equal(await ride('walk').getAttribute('aria-pressed'), 'true', 'one-trip selection remains on return');
  await page.evaluate(() => { window.tripResult = 'arrived'; });
  await map.locator('[data-map-cell="C5"]').click();
  const farther = await map.locator('[data-map-trip-summary]').innerText();
  assert.match(farther, /30 sec/);
  await map.locator('[data-map-drill]').click();
  const drill = page.locator('.fishing-drill');
  await drill.waitFor({ state: 'visible' });
  assert.match(await drill.locator('[data-drill-hole]').innerText(), /C5/);
  assert.deepEqual(await page.evaluate(() => window.trips[1]), { cell: 'C5', mode: 'walk' });
  await page.reload();
  await page.evaluate(async () => {
    const { openCampaignMap } = await import('./game/campaign-map.mjs');
    const { changeVehicle } = await import('./game/profile.mjs');
    const { travelOptions, travelVehicles, routeFor } = await import('./game/ice-travel-catalog.mjs');
    window.testProfile = { revision: 1, saveEpoch: 'epoch', coins: 100, owned: ['starter-license'],
      travel: { owned: ['walk'], equipped: 'walk', receipts: {} }, day: { id: 'day', allowance: 5, opened: [], rosters: {} } };
    openCampaignMap({ selected: 'E4', day: window.testProfile.day, hasAccess: () => true, recognizedSpecies: [], pastCatchSpots: [],
      get travelModes() { return travelOptions(window.testProfile); }, get equippedTravel() { return window.testProfile.travel.equipped; },
      get travelCoins() { return window.testProfile.coins; }, allTravelModes: travelVehicles, travelRoute: routeFor,
      async onTravelChange(type, vehicleId) { const result = changeVehicle(window.testProfile, { type, vehicleId }); window.testProfile = result.profile; return result; }
    });
  });
  await map.locator('[data-map-cell="E4"]').click();
  await ride('snowdog').click();
  await map.locator('[data-travel-purchase]').click();
  await page.getByText('Vehicle purchased.', { exact: true }).waitFor();
  assert.equal(await ride('snowdog').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => window.testProfile.coins), 76);
  await map.locator('[data-travel-equip]').click();
  await page.getByText('Default updated.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.testProfile.travel.equipped), 'snowdog');
  // Preview the locked rides without changing the saved trip choice to Walk.
  await map.locator('[data-ride-next]').click();
  await map.locator('[data-ride-next]').click();
  await ride('truck').click();
  await map.locator('[data-travel-purchase]').click();
  await page.getByText('Not enough coins for this vehicle.', { exact: true }).waitFor();
  assert.match(await map.locator('[data-map-trip-summary]').innerText(), /Trip ride · Snowdog/, 'a rejected purchase keeps the current trip choice');
  await map.locator('[data-ride-next]').click();
  await ride('walk').click();
  assert.equal(await page.evaluate(() => window.testProfile.travel.equipped), 'snowdog');
  console.log('ice map: mode, estimate, captured spot, Back, purchase and one-trip override passed');
} finally { await browser.close(); }
