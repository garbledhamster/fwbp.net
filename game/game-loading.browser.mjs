import assert from 'node:assert/strict';
import { join } from 'node:path';

const playwright = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.FISHING_LOADING_ENGINE ?? 'chromium';
const browser = await playwright[engine].launch({ executablePath: process.env.CHROME_PATH });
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
  const bryan = title.locator('.fishing-title-bryan');
  assert.match(await bryan.getAttribute('src'), /\/bryan-camera\.webp$/);
  await bryan.evaluate(async img => {
    await img.decode();
    const bounds = img.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0 || img.naturalWidth < bounds.width) {
      throw new Error('Bryan must be visible on the title ice at native resolution or smaller.');
    }
  });
  const viewport = page.viewportSize();
  await record(page, `title-${viewport.width}x${viewport.height}`);
  const start = title.getByRole('button', { name: 'Start Game' });
  await checkFont(start);
  await start.click();
  const outings = page.getByRole('dialog', { name: 'Choose an outing' });
  await checkFont(outings.getByRole('button', { name: 'Back to the site', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Settings', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Campaign', exact: true }));
  await checkFont(outings.getByRole('button', { name: 'Tutorial', exact: true }));
  assert.equal(await outings.getByRole('button', { name: 'Compare first fish', exact: true }).isVisible(), true);
  return outings;
}

async function checkTips(page, started) {
  const loader = page.locator('.fishing-loader');
  const line = loader.locator('[data-load-tip]');
  const tips = ['Try a new depth if it’s quiet.', 'Wait for “Set hook.”', 'Search for walleye and jumbo perch.'];
  for (const [index, text] of tips.entries()) {
    await line.getByText(text, { exact: true }).waitFor();
    assert.ok(Date.now() - started >= index * 3250 - 150, `tip ${index + 1} did not advance early`);
    assert.equal(await line.evaluate(el => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1), true, `one-line tip: ${text}`);
    const portrait = loader.getByRole('img', { name: 'Bryan' });
    assert.equal(await portrait.isVisible(), true);
    assert.match(await portrait.getAttribute('src'), /bryan-headshot\.webp$/);
    await portrait.evaluate(img => img.decode());
    assert.equal(await line.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  }
  assert.equal(await page.getByRole('button', { name: 'Start Game' }).isVisible(), false);
  await loader.waitFor({ state: 'hidden' });
  assert.ok(Date.now() - started >= 9600, 'the tips have about ten seconds before Start');
}

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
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
    const jig = loader.locator('.fishing-loader-jig span');
    await jig.locator('img').evaluate(img => img.decode());
    await page.waitForFunction(() => {
      const pose = getComputedStyle(document.querySelector('.fishing-loader-jig span')).transform;
      return pose !== 'none' && new DOMMatrixReadOnly(pose).m42 < -4;
    });
    await record(page, 'loading-desktop');
    await page.setViewportSize({ width: 320, height: 660 });
    await record(page, 'loading-phone');
    await page.setViewportSize({ width: 568, height: 320 });
    const back = loader.getByRole('link', { name: 'Back to the site' });
    const bounds = await back.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 320);
    await record(page, 'loading-landscape');
    await page.setViewportSize({ width: 320, height: 660 });
  } finally { releaseArt(); }
  await loader.getByText('Some game assets couldn’t load.').waitFor();
  assert.equal(await loader.locator('.fishing-loader-jig span').evaluate(el => getComputedStyle(el).animationName), 'none');
  const retry = loader.getByRole('button', { name: 'Retry', exact: true });
  assert.equal(await retry.evaluate(el => el === document.activeElement), true);
  const retried = Date.now();
  await page.keyboard.press('Enter');
  await Promise.all([
    checkTips(page, retried),
    (async () => {
      await loader.getByText('Getting ready to fish…').waitFor();
      const samples = await loader.locator('progress').evaluate(async bar => {
        const samples = [];
        for (let i = 0; i < 5; i++) {
          samples.push({ time: performance.now(), value: bar.value });
          await new Promise(resolve => setTimeout(resolve, 240));
        }
        return samples;
      });
      const rates = samples.slice(1).map((point, index) =>
        (point.value - samples[index].value) / (point.time - samples[index].time));
      assert.ok(rates.every(rate => rate > 0), 'the bar continues filling after the files finish');
      assert.ok(Math.max(...rates) - Math.min(...rates) < .002, 'the rest of the bar fills at a steady rate');
      assert.ok(samples.at(-1).value < 100, 'the progress bar keeps time for the remaining tips');
    })(),
  ]);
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
  await home.locator('.fishing-loader').waitFor();
  assert.equal(await home.locator('.fishing-loader-jig span').evaluate(el => getComputedStyle(el).animationName), 'none');
  const menu = await openMenu(home);
  await record(home, 'outings-desktop');
  await menu.getByRole('button', { name: 'Back to the site', exact: true }).click();
  const returning = Date.now();
  await home.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }).click();
  await checkTips(home, returning);
  const refreshed = await home.evaluate(() => ({ urls: window.gameRefreshes, local: localStorage.getItem('game-load-keep') }));
  assert.equal(refreshed.local, 'keep');
  for (const path of ['/index.html', '/game/fishing.mjs?', '/carter-one.woff2', '/mille-lacs-deep-basin.webp', '/landing-ice.webp']) {
    assert.equal(refreshed.urls.filter(url => url.includes(path)).length, 2, `${path} refreshed on each entry`);
  }
  await home.close();

  const slow = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let releaseSlow;
  const slowArt = new Promise(resolve => { releaseSlow = resolve; });
  await slow.route('**/mille-lacs-deep-basin.webp', async route => {
    await slowArt;
    await route.continue();
  }, { times: 1 });
  try {
    const start = Date.now();
    await slow.goto(new URL('play/', origin).href, { waitUntil: 'domcontentloaded' });
    await slow.locator('[data-load-tip]').getByText('Search for walleye and jumbo perch.').waitFor();
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 10_200 - (Date.now() - start))));
    assert.equal(await slow.locator('.fishing-loader').isVisible(), true);
    assert.equal(await slow.getByRole('button', { name: 'Start Game' }).isVisible(), false);
    assert.ok(await slow.locator('.fishing-loader progress').evaluate(el => el.value < 100));
  } finally { releaseSlow(); }
  await slow.getByRole('button', { name: 'Start Game' }).waitFor();
  await slow.close();

  const stale = await browser.newPage();
  await stale.route('**/index.html', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/<meta name="fishing-build" content="v\d+">/,
      '<meta name="fishing-build" content="v999999">');
    await route.fulfill({ response, body });
  }, { times: 1 });
  const refreshedEntry = stale.waitForRequest(request => {
    const url = new URL(request.url());
    return request.isNavigationRequest() && url.searchParams.get('build') === 'v999999' &&
      url.searchParams.get('play') === '1';
  });
  await stale.goto(new URL('play/', origin).href, { waitUntil: 'domcontentloaded' });
  await refreshedEntry;
  await stale.waitForURL(url => url.searchParams.get('build') === 'v999999' && !url.searchParams.has('play'));
  assert.equal(await stale.locator('.fishing-loader').isVisible(), true);
  await stale.close();

  const keyboard = await browser.newPage({ reducedMotion: 'reduce' });
  await keyboard.goto(origin, { waitUntil: 'load' });
  const play = keyboard.locator('.mast-game');
  const pending = keyboard.locator('.fishing-loader');
  await play.click();
  await pending.waitFor();
  await keyboard.keyboard.press('Escape');
  await pending.waitFor({ state: 'hidden' });
  await keyboard.waitForFunction(() => document.activeElement === document.querySelector('.mast-game'));
  await play.click();
  const choices = await openMenu(keyboard);
  await keyboard.keyboard.press('Escape');
  await choices.waitFor({ state: 'hidden' });
  await keyboard.waitForFunction(() => document.activeElement === document.querySelector('.mast-game'));
  await keyboard.close();
  console.log(`PASS ${engine}: timed tips, smooth progress, animated jig, slow load, retry, warm-cache refresh, current-release navigation and game lettering`);
} finally {
  await browser.close();
}
