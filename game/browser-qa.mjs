import assert from 'node:assert/strict';
import { gearFits } from './gear-packing.mjs';

const defaultUrl = 'http://127.0.0.1:9867/';
const clockStart = Date.UTC(2026, 0, 1);

export function lineDepth(page) {
  return page.locator('.fishing-line-path').evaluate(path =>
    path.getPointAtLength(path.getTotalLength()).y - path.getPointAtLength(0).y);
}

// Standard perch, rock bass, walleye, muskie, perch, rock bass.
const outingSeed = [.05, .35, .55, .98, .05, .35].flatMap(species =>
  [species, .2, .5, .4, .1]);

export async function endMapDay(map, press) {
  await press(map.locator('[data-map-start]'), 'Enter');
  await press(map.locator('[data-map-end]'), 'Enter');
  await press(map.locator('[data-end-day-confirm]'), 'Enter');
}

export async function packDayGear(page, press) {
  const packing = page.getByRole('dialog', { name: 'Pack your gear' });
  await packing.waitFor();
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
  await packing.waitFor({ state: 'hidden' });
}

export async function packStarterGear(page, press) {
  const packing = page.getByRole('dialog', { name: 'Pack your gear' });
  await packing.waitFor();
  for (const [item, spot] of [['starter-line', '0,0'], ['starter-hook', '3,0'], ['hand-auger', '0,1']]) {
    await press(packing.locator(`[data-packing-item="${item}"]`), 'Enter');
    await press(packing.locator(`[data-packing-cell="${spot}"]`), 'Enter');
    await packing.locator(`.packing-placed[data-packing-item="${item}"]`).waitFor();
  }
  await press(packing.getByRole('button', { name: 'Finish packing' }), 'Enter');
  await packing.waitFor({ state: 'hidden' });
}

// Archived builds have no crossing. Advance only the real modal when a current
// Campaign map action opens it; normal scene and arrival handlers still run.
export async function finishIceTravel(page, { chooseAction = true } = {}) {
  const trip = page.locator('.ice-travel[open]');
  if (!await trip.count()) return false;
  // Stop advancing as soon as arrival closes the scene; extra virtual time
  // would otherwise run the fishing clock after the map suspension releases.
  for (let elapsed = 0; elapsed < 150000 && await trip.count(); elapsed += 250) {
    await page.clock.runFor(250);
    const encounter = trip.locator('[data-encounter-continue]:visible');
    if (await encounter.count()) await encounter.click();
    const pull = trip.locator('[data-recovery-pull]:visible');
    if (await pull.count()) await pull.click();
    const continueTrip = trip.locator('[data-continue]:visible');
    if (await continueTrip.count()) await continueTrip.click();
    const action = trip.locator('[data-stop-action]:visible');
    if (await action.count()) {
      if (!chooseAction) return true;
      const label = (await action.textContent()).trim();
      if (['Drill', 'Fish', 'Scout'].includes(label)) await action.click();
    }
    // A new hole remains in the same scene until the caller drills it.
    if (await trip.locator('.ice-travel-drill .fishing-drill:visible').count()) return true;
  }
  await trip.waitFor({ state: 'hidden', timeout: 15000 });
  return true;
}

export async function finishDrilling(page) {
  const drill = page.locator('.fishing-drill[open], .ice-travel-drill .fishing-drill:visible').first();
  const turn = drill.locator('[data-drill-turn]');
  await turn.waitFor({ state: 'visible' });
  await turn.focus();
  const oneHold = /hold to drill/i.test(await turn.textContent());
  if (oneHold) {
    await page.keyboard.down('Space');
    await page.clock.runFor(2500);
    await page.keyboard.up('Space');
  }
  for (let pass = 0; !oneHold && pass < 3; pass++) {
    const strokes = await drill.locator('.drill-strokes span:not([data-cleared])').count();
    for (let i = 0; i < strokes; i++) await page.keyboard.press('Space');
    await page.keyboard.down('Space');
    await page.clock.runFor(700);
    await page.keyboard.up('Space');
  }
  await page.clock.runFor(450);
  await drill.waitFor({ state: 'hidden' });
}

export async function withBrowser(check) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--mute-audio'],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
}

export async function practicePage(browser, { mobile = false, viewport, configure, seeded = true, campaignLiveButtons = false, chooseRide = false, autoFinishTravel = true, realtimeLoader = false } = {}) {
  const page = await browser.newPage({
    viewport: viewport ?? { width: mobile ? 320 : 1200, height: 720 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    ...(realtimeLoader ? { serviceWorkers: 'block' } : {}),
  });
  page.setDefaultTimeout(5000);
  // Game fixtures own Math.random. The site's YouTube widget otherwise
  // consumes it asynchronously before an outing. Site player tests mock it.
  await page.route('https://www.youtube.com/iframe_api', route => route.fulfill({
    contentType: 'application/javascript', body: '',
  }));
  // An unrelated homepage thumbnail should not delay game entry in browser QA.
  await page.route('https://i.ytimg.com/**', route => route.abort());
  await page.route('https://www.googletagmanager.com/**', route => route.abort());
  await page.route('https://counts.fwbp.net/**', route => route.fulfill({
    json: { anglers: 24, hotdog: 8 },
  }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (!realtimeLoader) {
    await page.clock.install({ time: clockStart });
    await page.clock.pauseAt(clockStart + 1000);
  }
  if (seeded) await page.addInitScript(seed => {
    let draw = 0;
    Math.random = () => seed[draw++ % seed.length];
  }, outingSeed);
  await configure?.(page);
  const url = new URL(process.env.FISHING_QA_URL ?? defaultUrl);
  if (campaignLiveButtons) url.searchParams.set('campaign-live-buttons', '1');
  const response = await page.goto(url.href, { waitUntil: 'load', timeout: 15000 });
  assert.ok(response?.ok(), 'the site must load');
  const tray = page.getByRole('region', { name: 'Fishing controls' });
  const button = name => tray.getByRole('button', { name, exact: true });
  const action = tray.locator('.fishing-action');
  const timing = tray.locator('.fishing-timing');
  const launch = page.getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('button', { name: 'Go ice fishing with Bryan', exact: true });

  async function press(locator, key = 'Space') {
    // Keyboard focus/touch dispatch do not auto-wait for enabled controls.
    await locator.and(page.locator(':not(:disabled)')).waitFor();
    const selectedSpot = await locator.evaluate(el => el.matches('[data-map-drill], [data-map-scout]')
      ? el.closest('.fishing-map')?.querySelector('[data-map-cell][aria-pressed="true"]')?.dataset.mapCell : null);
    if (mobile) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      assert.ok(box, 'a touch control must be in view');
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await locator.focus();
      await page.keyboard.press(key);
    }
    if (selectedSpot) {
      // Full journeys take the remembered ride. Picker tests drive this step themselves.
      const departure = page.locator('[data-ride-menu][open] [data-ride-go]');
      if (!chooseRide && await departure.isVisible()) await press(departure, 'Enter');
      const trip = page.locator('.ice-travel[open]');
      if (await trip.count()) assert.equal(await trip.locator('.ice-travel-destination').textContent(), `To ${selectedSpot}`);
      if (autoFinishTravel) await finishIceTravel(page);
    }
  }

  async function closeDialog(dialog, control, key = 'Enter') {
    // Native .close() removes [open] before its close event releases the hold
    // and restores the parent. Observe that event after the source handlers.
    const completion = await dialog.evaluateHandle(el => {
      const state = { closed: false };
      el.addEventListener('close', () => { state.closed = true; }, { once: true });
      return state;
    });
    try {
      await press(control, key);
      await page.waitForFunction(state => state.closed, completion, { polling: 25 });
    } finally {
      await completion.dispose();
    }
  }

  async function closeSavedCatch() {
    const popup = page.locator('.fishing-catch-popup');
    if (await tray.getAttribute('data-mode') !== 'campaign' || !await popup.count()) return;
    await popup.waitFor();
    await closeDialog(popup, popup.locator('[data-reward-close]'));
  }

  async function selectTackle(id) {
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const item = shop.locator(`[data-item="${id}"]`);
    // The dialog opens before its asynchronous profile read renders the grid.
    await shop.locator('[data-shop-grid]').waitFor({ state: 'attached' });
    if (await shop.getAttribute('data-pane') !== 'details' || !await item.isVisible()) {
      const back = shop.locator('[data-shop-grid-back]');
      if (await back.isVisible()) await press(back, 'Enter');
      await press(shop.locator(`[data-shop-select="${id}"]`), 'Enter');
    }
    await item.waitFor();
    return item;
  }

  async function chooseMode(name = 'Practice', spot) {
    const picker = page.getByRole('dialog', { name: 'Choose an outing' });
    const training = name === 'Practice' || name === 'Tutorial with Bryan';
    if (training) await press(picker.getByRole('button', { name: 'Tutorial', exact: true }), 'Enter');
    const menu = training ? page.getByRole('dialog', { name: 'Tutorial', exact: true }) : picker;
    await press(menu.getByRole('button', { name, exact: true }), 'Enter');
    if (name === 'Practice') {
      const fish = page.getByRole('dialog', { name: 'Choose a fish' });
      await press(fish.getByRole('button', { name: spot ?? 'Yellow perch', exact: true }), 'Enter');
    }
    if (name === 'Campaign') {
      const map = page.locator('.fishing-map');
      const permit = page.locator('.fishing-permit');
      const drill = page.locator('.fishing-drill:visible').first();
      const wallet = tray.locator('[data-wallet]');
      const recap = page.locator('.fishing-day-recap[open]');
      const packing = page.getByRole('dialog', { name: 'Pack your gear' });
      await map.and(page.locator('[open]')).or(recap).or(packing).waitFor();
      if (await packing.isVisible()) {
        // Pack the visible inventory, including purchases, through the real UI.
        // Largest pieces first mirrors a player avoiding blocked spaces.
        const pieces = await packing.locator('.packing-pieces [data-packing-item]').evaluateAll(items => items.map(item => {
          const [, width, height] = item.getAttribute('aria-label').match(/(\d+) by (\d+)/);
          return { id: item.dataset.packingItem, width: Number(width), height: Number(height) };
        }));
        pieces.sort((a, b) => b.height - a.height || b.width - a.width);
        for (const { id } of pieces) {
          await press(packing.locator(`[data-packing-item="${id}"]`), 'Enter');
          await press(packing.locator('[data-packing-cell]:enabled').first(), 'Enter');
          await packing.locator(`.packing-placed[data-packing-item="${id}"]`).waitFor();
        }
        await press(packing.getByRole('button', { name: 'Finish packing' }), 'Enter');
        await packing.waitFor({ state: 'hidden' });
      }
      if (await recap.isVisible()) await press(recap.locator('[data-recap-next]'), 'Enter');
      await map.waitFor();
      const openSpot = async () => {
        // The current Campaign opens a trip menu only on spot activation.
        // Archived builds can still drill directly from the chart.
        if (spot || await map.locator('[data-spot-menu]').count()) {
          await press(map.locator(spot ? `[data-map-cell="${spot}"]` : '[data-map-cell][aria-pressed="true"]'), 'Enter');
        }
      };
      await openSpot();
      await press(map.locator('[data-map-drill]'), 'Enter');
      await permit.or(drill).or(wallet).filter({ visible: true }).first().waitFor();
      if (await permit.isVisible()) {
        await press(permit.getByRole('button', { name: 'Get this permit' }), 'Enter');
        const shop = page.getByRole('dialog', { name: 'Tackle shop' });
        await press(shop.locator('[data-item="starter-license"]').getByRole('button', { name: /^(?:Buy|Claim) Mille Lacs permit$/ }), 'Enter');
        await shop.locator('[data-item="starter-license"]').getByText('Owned', { exact: true }).waitFor();
        await closeDialog(shop, shop.locator('[data-shop-back]'));
        await map.waitFor();
        await openSpot();
        await press(map.locator('[data-map-drill]'), 'Enter');
        await drill.or(wallet).filter({ visible: true }).first().waitFor();
      }
      if (await drill.isVisible()) await finishDrilling(page);
      await wallet.waitFor();
    }
    // Both local modes read the saved profile before the outing is ready.
    await tray.locator('[data-exit]:enabled').waitFor();
  }

  async function startGame() {
    const loader = page.locator('.fishing-loader[open]');
    const start = page.locator('.fishing-title').getByRole('button', { name: 'Start Game' });
    if (await loader.count()) {
      const prepared = loader.getByText('Getting ready to fish…', { exact: true });
      await prepared.or(start).waitFor({ timeout: 15000 });
      await page.clock.fastForward(10000);
    }
    await press(start, 'Enter');
  }

  async function openGame() {
    if (await page.locator('.fishing-title[open]').count()) return startGame();
    if (await page.getByRole('dialog', { name: 'Choose an outing' }).isVisible()) return;
    const training = page.getByRole('dialog', { name: 'Tutorial', exact: true });
    if (await training.isVisible()) {
      await press(training.getByRole('button', { name: 'Back to outings' }), 'Enter');
      return;
    }
    await page.locator('.fishing-title').waitFor({ state: 'attached' });
    await press(launch, 'Enter');
    await page.clock.runFor(700);
    await startGame();
  }

  async function enter(name = 'Practice', spot) {
    await openGame();
    await chooseMode(name, spot);
  }

  async function leave() {
    const reward = page.locator('.fishing-catch-popup[open]');
    if (await reward.count()) await closeSavedCatch();
    if (await button('Menu').isVisible()) {
      await press(button('Menu'), 'Enter');
      const pause = page.locator('.fishing-pause');
      await press(pause.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
      const confirmation = page.getByRole('dialog', { name: 'Leave outing?' });
      await Promise.race([confirmation.waitFor(), tray.waitFor({ state: 'hidden' })]);
      if (await confirmation.isVisible()) await press(confirmation.locator('[data-settings-confirm]'), 'Enter');
    } else await press(button('Exit fishing'), 'Enter');
    await tray.waitFor({ state: 'hidden' });
  }

  async function findFish({ species, depthTolerance = 12 } = {}) {
    if (await page.locator('body[data-campaign-angler]').count()) {
      const swimmers = page.locator(species
        ? `.fishing-swimmer[data-species="${species}"]`
        : '.fishing-swimmer');
      await swimmers.first().waitFor();
      // Aiming is setup for these checks. The jig, hook and reel still use
      // the same player inputs as the rest of the test.
      let alignment;
      for (let attempt = 0; attempt < 18; attempt++) {
        alignment = await swimmers.evaluateAll((fish, tolerance) => {
          const lake = document.querySelector('.lake').getBoundingClientRect();
          const rig = document.querySelector('.fishing-line-rig');
          const lure = new DOMPoint(0, 0).matrixTransform(rig.getScreenCTM());
          const positions = fish.map(el => ({
            x: lake.left + parseFloat(el.style.getPropertyValue('--x')),
            y: lake.top + parseFloat(el.style.getPropertyValue('--y')),
            species: el.dataset.species,
          }));
          const withinReach = positions.filter(fish => Math.abs(fish.x - lure.x) <= lake.width * .54);
          const nearest = withinReach.sort((a, b) => Math.abs(a.y - lure.y) - Math.abs(b.y - lure.y))[0]
            ?? positions.sort((a, b) => Math.abs(a.x - lure.x) - Math.abs(b.x - lure.x))[0];
          const depthGap = nearest.y - lure.y;
          if (Math.abs(depthGap) > tolerance) {
            const surface = document.querySelector('.fishing-route');
            const wheel = deltaY => surface.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
            wheel(depthGap / .54);
          }
          return { depthGap, horizontalGap: Math.abs(nearest.x - lure.x), width: lake.width, species: nearest.species };
        }, depthTolerance);
        if (Math.abs(alignment.depthGap) <= depthTolerance && alignment.horizontalGap <= alignment.width * .54) {
          return alignment.species;
        }
        await page.clock.runFor(Math.ceil(Math.abs(alignment.depthGap) / .82) + 650);
      }
      assert.fail(`could not bring the Campaign lure near ${species ?? 'a fish'}: ${JSON.stringify(alignment)}`);
    }
    await page.locator('.fishing-target').evaluate(el => {
      const box = el.getBoundingClientRect();
      window.scrollBy({ top: box.top + box.height / 2 - innerHeight * .35, behavior: 'instant' });
    });
    await page.waitForFunction(() => {
      const button = document.querySelector('.fishing-action');
      return !button.disabled && button.getAttribute('aria-disabled') !== 'true';
    }, null, { polling: 25 });
  }

  async function waitForBite() {
    // Campaign timing starts at the actual bite, after the fish swims to
    // the jig. Advance in frame increments so timing-boundary tests stay exact.
    for (let frame = 0; frame < 150; frame++) {
      if (await timing.isVisible()) return;
      await page.clock.runFor(16);
    }
    assert.fail(`the fish did not bite: ${await tray.getByRole('status').textContent()}`);
  }

  async function reelToHole({ keyboard = false, keepLandingOpen = false } = {}) {
    if (await page.locator('body[data-campaign-angler]').count()) {
      const meter = page.locator('.fishing-angler-meter');
      const landing = page.locator('[data-landing-beat]:not([hidden])');
      const revealIsOpen = () => keepLandingOpen && landing.isVisible();
      const random = await page.evaluateHandle(() => Math.random);
      await page.evaluate(() => { Math.random = () => .95; });
      try {
        let taps = 0;
        while (await meter.isVisible() && !await revealIsOpen() && taps < 180) {
          await page.clock.runFor(260);
          if (!await meter.isVisible() || await revealIsOpen()) break;
          if (keyboard) await page.keyboard.press('r');
          else {
            const y = (await tray.boundingBox()).y * .42;
            if (mobile) await page.touchscreen.tap(32, y);
            else await page.mouse.click(32, y);
          }
          taps++;
        }
        if (!await revealIsOpen()) {
          assert.equal(await meter.isVisible(), false, 'the Campaign fish reached the hole');
        }
        if (await tray.getAttribute('data-tutorial') === null && await tray.getAttribute('data-mode') !== 'practice') {
          await landing.or(page.locator('.fishing-catch-popup[open]'))
            .or(action.filter({ hasText: /^(Save catch|Return to Campaign)$/ })).first().waitFor();
          if (!keepLandingOpen && await landing.isVisible()) await page.clock.runFor(1500);
        }
        return taps;
      } finally {
        await page.evaluate(value => { Math.random = value; }, random);
        await random.dispose();
      }
    }
    let reels = 0;
    for (let move = 0; move < 24; move++) {
      await page.clock.runFor(300);
      const label = await action.textContent();
      if (label === 'Pull up') return reels;
      assert.equal(label, 'Reel', 'the fish is still hooked');
      const cue = await tray.getByRole('status').textContent();
      const tight = /line’s tight/i.test(cue);
      if (!tight) reels++;
      if (keyboard) await page.keyboard.press(tight ? 'l' : 'r');
      else await press(tight ? button('Loosen') : action);
    }
    assert.fail('the fish did not reach the ice hole');
  }

  return {
    page, tray, action, launch, button, press, closeDialog, closeSavedCatch, selectTackle, leave, errors, findFish, chooseMode, enter, openGame, startGame, reelToHole,
    status: tray.getByRole('status'),
    timing, waitForBite,
    tick: ms => page.clock.runFor(ms),
  };
}
