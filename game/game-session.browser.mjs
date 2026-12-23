import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage } from './browser-qa.mjs';

const playwright = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.FISHING_SESSION_ENGINE ?? 'chromium';
const browser = await playwright[engine].launch({ executablePath: process.env.CHROME_PATH });
const origin = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
const evidence = process.env.FISHING_EVIDENCE_DIR;

async function checkGameSurface(page) {
  const body = page.locator('body');
  assert.equal(await body.getAttribute('data-game-session'), '');
  for (const selector of ['.mast', '.surface', '.footer']) {
    assert.equal(await page.locator(selector).isVisible(), false, `${selector} stays offscreen in the game`);
  }
  assert.equal(await page.getByRole('navigation', { name: 'Main', exact: true }).count(), 0);
}

async function checkHomepage(page) {
  await page.locator('.mast').waitFor();
  assert.equal(await page.locator('body').getAttribute('data-game-session'), null);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.title(), 'Fishing with Bryan Prokuski');
}

try {
  const viewport = engine === 'webkit' ? { width: 390, height: 780 } : { width: 1200, height: 800 };
  const { page, openGame, chooseMode, closeDialog, press, launch, tray, errors } = await practicePage(browser, {
    viewport,
    async configure(page) {
      await page.route('**/game/profile.mjs?v=v102', async route => {
        const response = await route.fetch();
        const entry = 'export function applyProfile(command) {';
        const script = await response.text();
        assert.ok(script.includes(entry));
        const body = script.replace(entry, `export async function applyProfile(command) {
          globalThis.gameSessionInjectionActive = true;
          if (command?.type === 'begin-day' && globalThis.holdGameMap) await globalThis.holdGameMap;
          if (command?.type === 'clock' && globalThis.failNextGameClock) {
            globalThis.failNextGameClock = false;
            throw new Error('Test clock save failure');
          }
        `);
        await route.fulfill({ response, body });
      });
    },
  });
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  const title = page.getByRole('dialog', { name: 'Ice Fishing with Bryan', exact: true });
  const pause = page.locator('.fishing-pause');
  const map = page.locator('.fishing-map');
  const progress = () => page.evaluate(async () => {
    const { loadProfile } = await import('./game/profile.mjs?v=catch-flow');
    const saved = await loadProfile();
    return { day: saved.day?.id, elapsed: saved.elapsedMs };
  });

  await openGame();
  await checkGameSurface(page);
  assert.equal(await picker.isVisible(), true);
  await page.evaluate(() => { window.holdGameMap = new Promise(resolve => { window.releaseGameMap = resolve; }); });
  await press(picker.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
  await picker.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => globalThis.gameSessionInjectionActive === true);
  assert.equal(await page.locator('dialog[open]').count(), 0, 'the map is still waiting for storage');
  assert.equal(await page.locator('main').isVisible(), false);
  await checkGameSurface(page);
  assert.match(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundImage), /mille-lacs-horizon/);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.closest('.mast, main, .footer') === null), true);
  if (evidence) await page.screenshot({ path: join(evidence, `${engine}-waiting-for-map.png`) });
  await page.evaluate(() => { window.releaseGameMap(); window.holdGameMap = undefined; });
  await map.waitFor();
  await checkGameSurface(page);
  await page.keyboard.press('Escape');
  await map.locator('[data-map-main]').waitFor();
  await press(map.locator('[data-map-main]'), 'Enter');
  await picker.waitFor();

  await chooseMode('Campaign');
  await checkGameSurface(page);
  assert.equal(await page.locator('main').isVisible(), true, 'the lake is visible while fishing');
  const original = await progress();
  assert.ok(original.day);
  await page.clock.fastForward(1800);
  await page.keyboard.press('Escape');
  await pause.waitFor();
  if (evidence) await page.screenshot({ path: join(evidence, `${engine}-pause-end-game.png`) });
  const end = pause.getByRole('button', { name: 'End game', exact: true });
  const confirmation = page.getByRole('dialog', { name: 'End game?' }).locator('[data-settings-confirm]');
  await page.evaluate(() => { window.failNextGameClock = true; });
  await press(end, 'Enter');
  await press(confirmation, 'Enter');
  await pause.getByText('Couldn’t save the outing clock. Try End game again.', { exact: true }).waitFor();
  await checkGameSurface(page);
  await press(end, 'Enter');
  await press(confirmation, 'Enter');
  await tray.waitFor({ state: 'hidden' });
  await checkHomepage(page);
  const saved = await progress();
  assert.equal(saved.day, original.day);
  assert.ok(saved.elapsed > original.elapsed, 'End game saves elapsed time before revealing the site');
  assert.equal(await launch.evaluate(el => el === document.activeElement), true);

  await openGame();
  await chooseMode('Campaign');
  await page.keyboard.press('Escape');
  await press(pause.getByRole('button', { name: 'Leave outing', exact: true }), 'Enter');
  await press(page.getByRole('dialog', { name: 'Leave outing?' }).locator('[data-settings-confirm]'), 'Enter');
  await title.waitFor();
  await checkGameSurface(page);
  await press(title.getByRole('button', { name: 'Exit Game', exact: true }), 'Enter');
  await checkHomepage(page);

  await openGame();
  await press(picker.getByRole('button', { name: 'Settings', exact: true }), 'Enter');
  await page.getByRole('dialog', { name: 'Settings', exact: true }).waitFor();
  await checkGameSurface(page);
  await page.keyboard.press('Escape');
  await picker.waitFor();
  await press(picker.getByRole('button', { name: 'Back to the site', exact: true }), 'Enter');
  await checkHomepage(page);
  await openGame();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await checkHomepage(page);
  assert.deepEqual(errors, []);
  await page.close();

  const direct = await browser.newPage({ viewport });
  await direct.goto(new URL('play/', origin).href, { waitUntil: 'commit' });
  await direct.locator('.fishing-loader[open]').waitFor();
  const entry = new URL(direct.url());
  assert.equal(entry.searchParams.has('play'), false);
  await checkGameSurface(direct);
  await direct.keyboard.press('Escape');
  await direct.locator('.fishing-loader').waitFor({ state: 'hidden' });
  await direct.reload({ waitUntil: 'domcontentloaded' });
  await checkHomepage(direct);

  await direct.goto(new URL('play/', origin).href, { waitUntil: 'commit' });
  await direct.locator('.fishing-loader[open]').getByRole('link', { name: 'Back to the site' }).click();
  await checkHomepage(direct);
  await direct.close();
  console.log(`PASS ${engine}: game background across delayed map, Escape, explicit exits, saved day, and refresh`);
} finally {
  await browser.close();
}
