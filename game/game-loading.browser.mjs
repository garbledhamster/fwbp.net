import assert from 'node:assert/strict';
import { join } from 'node:path';

const playwright = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.FISHING_LOADING_ENGINE ?? 'chromium';
const browser = await playwright[engine].launch();
const origin = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
const evidence = process.env.FISHING_EVIDENCE_DIR;

async function checkFont(control) {
  await control.waitFor();
  const type = await control.evaluate(el => ({
    font: getComputedStyle(el).fontFamily,
    loaded: [...document.fonts].some(face => face.family.replaceAll('"', '') === 'Carter One' && face.status === 'loaded'),
  }));
  assert.match(type.font, /^"?Carter One"?,/);
  assert.equal(type.loaded, true);
}

async function record(page, name) {
  if (evidence) await page.screenshot({ path: join(evidence, `${engine}-${name}.png`) });
}

async function openMenu(page) {
  const title = page.getByRole('dialog', { name: 'Ice Fishing with Bryan' });
  await title.locator('.fishing-title-bryan').evaluate(img => img.decode());
  const start = title.getByRole('button', { name: 'Start Game' });
  await checkFont(start);
  await start.click();
  const outings = page.getByRole('dialog', { name: 'Choose an outing' });
  await checkFont(outings.getByRole('button', { name: 'Back to the site', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Settings', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Campaign', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Tutorial', exact: true }));
  return outings;
}

async function checkTips(page, started) {
  const loader = page.locator('.fishing-loader');
  const line = loader.locator('[data-load-tip]');
  const tips = ['Try a new depth if it’s quiet.', 'Wait for “Set hook.”', 'The first jig costs one attempt.'];
  for (const [index, text] of tips.entries()) {
    await line.getByText(text, { exact: true }).waitFor();
    assert.ok(Date.now() - started >= index * 3250 - 150, `tip ${index + 1} did not advance early`);
    assert.equal(await line.evaluate(el => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1), true);
    assert.equal(await loader.getByRole('img', { name: 'Bryan' }).isVisible(), true);
  }
  assert.equal(await page.getByRole('button', { name: 'Start Game' }).isVisible(), false);
  await loader.waitFor({ state: 'hidden' });
  assert.ok(Date.now() - started >= 9600, 'the tips have about ten seconds before Start');
}

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
  const loader = page.locator('.fishing-loader');
  let releaseArt;
  const holdArt = new Promise(resolve => { releaseArt = resolve; });
  let requests = 0;
  await page.route('**/mille-lacs-deep-basin.webp', async route => {
    if (++requests !== 1) return route.continue();
    await holdArt;
    await route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' }, body: '' });
  });
  try {
    await page.goto(new URL('play/', origin).href, { waitUntil: 'domcontentloaded' });
    await loader.waitFor();
    await page.waitForFunction(() => {
      const bar = document.querySelector('.fishing-loader progress');
      return bar.value > 1 && bar.value < bar.max;
    });
    assert.equal(await page.getByRole('button', { name: 'Start Game' }).isVisible(), false);
    await record(page, 'loading-desktop');
    await page.setViewportSize({ width: 320, height: 660 });
    await record(page, 'loading-phone');
  } finally { releaseArt(); }
  await loader.getByText('Some game assets couldn’t load.').waitFor();
  const retry = loader.getByRole('button', { name: 'Retry', exact: true });
  assert.equal(await retry.evaluate(el => el === document.activeElement), true);
  const retried = Date.now();
  await page.keyboard.press('Enter');
  await checkTips(page, retried);
  assert.ok(requests >= 2, 'Retry requested the failed game art again');
  const outings = await openMenu(page);
  await record(page, 'outings-phone');
  await page.setViewportSize({ width: 720, height: 320 });
  const nav = outings.getByRole('navigation', { name: 'Game navigation' });
  const bounds = await nav.boundingBox();
  for (const button of await nav.getByRole('button').all()) {
    const rect = await button.boundingBox();
    assert.ok(rect.x >= bounds.x && rect.x + rect.width <= bounds.x + bounds.width + 1);
  }
  await record(page, 'outings-landscape');
  await page.close();

  const home = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
  await home.addInitScript(() => {
    const fetchFile = window.fetch.bind(window);
    window.gameRefreshes = [];
    window.fetch = (file, options) => {
      if (options?.cache === 'reload') window.gameRefreshes.push(String(file));
      return fetchFile(file, options);
    };
  });
  await home.goto(origin);
  await home.locator('.fishing-title').waitFor({ state: 'attached' });
  assert.equal(await home.locator('.fishing-loader').isVisible(), false);
  await home.evaluate(() => localStorage.setItem('game-load-keep', 'keep'));
  await home.getByRole('button', { name: 'Enter Ice Fishing with Bryan through the ice hole' }).click();
  const menu = await openMenu(home);
  await record(home, 'outings-desktop');
  await menu.getByRole('button', { name: 'Back to the site', exact: true }).click();
  const returning = Date.now();
  await home.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }).click();
  await checkTips(home, returning);
  const refreshed = await home.evaluate(() => ({ urls: window.gameRefreshes, local: localStorage.getItem('game-load-keep') }));
  assert.equal(refreshed.local, 'keep');
  for (const path of ['/index.html', '/game/fishing.mjs?', '/carter-one.woff2', '/mille-lacs-deep-basin.webp']) {
    assert.equal(refreshed.urls.filter(url => url.includes(path)).length, 2, `${path} refreshed on each entry`);
  }
  await home.close();

  const stale = await browser.newPage();
  await stale.route('**/index.html', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/<meta name="fishing-build" content="v\d+">/,
      '<meta name="fishing-build" content="v999999">');
    await route.fulfill({ response, body });
  }, { times: 1 });
  await stale.goto(new URL('play/', origin).href, { waitUntil: 'domcontentloaded' });
  await stale.waitForURL(url => url.searchParams.get('build') === 'v999999');
  assert.equal(new URL(stale.url()).searchParams.get('play'), '1');
  await stale.close();
  console.log(`PASS ${engine}: timed tips, retry, warm-cache refresh, current-release navigation and game lettering`);
} finally {
  await browser.close();
}
