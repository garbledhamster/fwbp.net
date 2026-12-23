import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { practicePage } from './browser-qa.mjs';

const evidence = process.env.FISHING_RENDER_EVIDENCE_DIR;
const viewport = { width: 1324, height: 769 };
const phases = ['day', 'dusk', 'night'];
const engines = process.env.FISHING_RENDER_BROWSERS?.split(',') ?? ['webkit'];
const playwright = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const failures = [];

if (evidence) await mkdir(evidence, { recursive: true });

async function capture(page, fish, label) {
  await fish.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const image = await fish.screenshot({ animations: 'disabled', scale: 'css' });
  const samples = await page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return [.36, .46, .57, .67, .79].map(y =>
      [...context.getImageData(Math.round(canvas.width * .52), Math.round(canvas.height * y), 1, 1).data].slice(0, 3));
  }, image.toString('base64'));
  const artwork = await fish.evaluate(async el => {
    const part = el.querySelector('use, image');
    assertPart(part);
    const { width, height } = part.getBBox();
    const href = part.getAttribute('href');
    let asset;
    if (part.tagName.toLowerCase() === 'image') {
      const response = await fetch(href);
      if (!response.ok) throw new Error(`Fish image request failed: ${response.status} ${href}`);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 32) painted++;
      asset = { width: bitmap.width, height: bitmap.height, painted };
      bitmap.close();
    }
    return { href, width, height, filter: getComputedStyle(el).filter, asset };
    function assertPart(value) { if (!value) throw new Error('Missing fish artwork'); }
  });
  assert.ok(artwork.width > 0 && artwork.height > 0, label + ' resolves the fish geometry');
  if (evidence) {
    await writeFile(join(evidence, label + '-fish.png'), image);
    await page.screenshot({ path: join(evidence, label + '.png'), animations: 'disabled', scale: 'css' });
  }
  return { ...artwork, samples };
}

async function check(browser, engine, gilded) {
  const network = [];
  const { page, tray, action, press, openGame, launch, chooseMode, leave, findFish, waitForBite, reelToHole, tick, errors } =
    await practicePage(browser, { viewport, seeded: engine !== 'webkit', realtimeLoader: engine === 'webkit', configure: async page => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      page.on('response', response => {
        if (/\/assets\/(?:lake-life|scenes|fish)\.svg$/.test(response.url())) {
          network.push([response.status(), response.url()]);
        }
      });
      page.on('requestfailed', request => {
        if (/\.svg$/.test(request.url())) network.push([request.failure().errorText, request.url()]);
      });
    } });
  const records = {};
  const recordPaint = (label, result, pixel, ranges) => {
    if (!result.samples[pixel].every((channel, index) =>
      channel >= ranges[index][0] && channel <= ranges[index][1])) {
      failures.push(prefix + ' did not paint ' + label + ' with the expected body color');
    }
  };
  const prefix = engine + '-' + (gilded ? 'gilded' : 'normal');
  const artwork = async (label, selector) => {
    const result = await capture(page, page.locator(selector).first(), prefix + '-' + label);
    records[label] = result;
    return result;
  };
  const painted = (label, result, path) => {
    assert.match(result.href, path, label + ' uses the expected painted asset');
    assert.ok(result.asset?.painted > 100, label + ' asset has drawable pixels');
    assert.ok(result.samples.some(([r, g, b]) => r > 80 && g > 60 && b < r * .9),
      label + ' paints warm fish pixels in the rendered view');
    const reds = result.samples.map(([r]) => r);
    assert.ok(Math.max(...reds) - Math.min(...reds) > 25, label + ' renders body detail');
  };
  try {
    await page.waitForLoadState('load');
    if (!gilded) {
      const pike = await artwork('site-pike', '.lure-fish[data-fish="pike"] svg');
      // The middle of the pike body is olive above and pale yellow below.
      // Transparent paint leaves only the dark lake behind its outline.
      if (pike.samples[0][0] < 85 || pike.samples[3][0] - pike.samples[0][0] < 45) {
        failures.push(engine + ' did not paint the Northern pike body gradient');
      }
      recordPaint('the site rock bass', await artwork('site-rock-bass', '.dive-actor[data-fish="rock-bass"] svg'),
        1, [[125, 165], [110, 145], [55, 95]]);
      await press(page.locator('#fish-guide-toggle'), 'Enter');
      await page.locator('.fish-mode-hint').filter({ hasText: /0 \/ 6/ }).waitFor();
      assert.equal(await page.locator('.fish-target:visible').count(), 0, 'uncaught site collection fish are hidden');
      await press(page.locator('#fish-guide-toggle'), 'Enter');
    }

    // Solo is temporary. Land the selected rock bass and prove the full
    // saved profile remains unchanged before beginning the earning route.
    const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const beforePractice = await profile();
    if (engine === 'webkit') {
      await press(launch, 'Enter');
      const start = page.locator('.fishing-title').getByRole('button', { name: 'Start Game' });
      await start.waitFor({ timeout: 40000 });
      const now = Date.now();
      await page.clock.install({ time: now });
      await page.clock.pauseAt(now + 1000);
      await press(start, 'Enter');
    } else await openGame();
    await chooseMode('Practice', 'Rock bass');
    await findFish({ species: 'rock-bass' });
    await press(action);
    await waitForBite();
    await tick(700);
    await press(action);
    await reelToHole();
    const practiceLanding = page.locator('[data-landing-beat]:visible');
    if (await practiceLanding.isVisible()) await press(practiceLanding.locator('[data-landing-continue]'));
    await action.filter({ hasText: 'Fish again' }).waitFor();
    assert.deepEqual(await profile(), beforePractice, 'Solo landing leaves the saved profile unchanged');
    await leave();
    const tutorialMenu = page.getByRole('dialog', { name: 'Tutorial', exact: true });
    if (await tutorialMenu.isVisible()) await press(tutorialMenu.getByRole('button', { name: 'Back to outings' }), 'Enter');

    // Supported saved roster fixture keeps one actual Campaign rock bass in
    // the water through the real clock transitions and subsequent landing.
    await page.evaluate(async gilded => {
      const { applyProfile, loadProfile } = await import('./game/profile.mjs');
      const initial = await loadProfile();
      await applyProfile({ type: 'buy', id: 'starter-license', revision: initial.revision });
      const { profile: begun } = await applyProfile({ type: 'begin-day' });
      const { profile: opened } = await applyProfile({ type: 'open-hole', dayId: begun.day.id, cellId: 'A3' });
      opened.day.rosters.A3 = [{ key: 'A3:0:0', lane: 0, speciesId: 'rock-bass', sizeRoll: .4, colorRoll: gilded ? .99 : .1 }];
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('fwbp-campaign', 1);
        request.onsuccess = () => { const db = request.result; const tx = db.transaction('profile', 'readwrite');
          tx.objectStore('profile').put(opened, 'campaign'); tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => reject(tx.error); };
        request.onerror = () => reject(request.error);
      });
    }, gilded);
    await chooseMode('Campaign', 'A3');
    for (const phase of phases) {
      await tray.locator(`[data-phase="${phase}"]`).waitFor();
      await findFish({ species: 'rock-bass' });
      const result = await artwork('live-' + phase, '.fishing-swimmer svg');
      painted('live ' + phase, result, /\/rock-bass\.webp$/);
      assert.equal(result.filter.includes('sepia'), false, 'pre-bite swimmers remain neutral');
      if (phase !== 'night') await page.clock.runFor(31000);
    }
    await findFish({ species: 'rock-bass' });
    await press(action);
    await waitForBite();
    const target = await artwork('disclosed-target', '.fishing-target svg');
    painted('disclosed target', target, /\/rock-bass\.webp$/);
    assert.equal(target.filter.includes('sepia'), gilded, 'disclosed target shows its actual gilded state');
    await tick(700);
    await press(action);
    await reelToHole();
    const landing = page.locator('[data-landing-beat]:visible');
    const caught = page.locator('.fishing-catch-popup[open]');
    await landing.or(caught).first().waitFor();
    if (await landing.isVisible()) {
      assert.equal(await landing.locator('.fishing-landing-fish').evaluate(el => el.classList.contains('gilded')), gilded);
      await press(landing.locator('[data-landing-continue]'));
    }
    await caught.waitFor();
    assert.ok(Object.values((await profile()).landedFish).some(fish => fish.speciesId === 'rock-bass' && fish.gilded === gilded), 'receipt saved the disclosed specimen');
    await press(caught.locator('[data-reward-lake]'), 'Enter');
    const collection = page.getByRole('dialog', { name: 'My Lake', exact: true });
    await collection.getByRole('heading', { name: 'Rock bass', exact: true }).waitFor();
    painted('saved rock bass', await artwork('caught-your-lake', '#your-lake .collection-fish-art'), /\/rock-bass\.webp$/);
    await press(collection.getByRole('button', { name: 'Back to catch', exact: true }), 'Enter');
    await press(caught.locator('[data-reward-close]'), 'Enter');
    await leave();
    await page.goto(new URL('./', page.url()).href, { waitUntil: 'domcontentloaded' });
    assert.ok((await profile()).caughtSpecies.includes('rock-bass'), 'Campaign catch persists after normal homepage reload');
    if (!gilded) {
      await press(page.locator('#fish-guide-toggle'), 'Enter');
      await page.locator('.fish-mode-hint').filter({ hasText: /1 \/ 6/ }).waitFor();
      assert.equal(await page.locator('.fish-target:visible:not([data-fish="rock-bass"])').count(), 0,
        'site collection hides uncaught species after a save');
      const savedFish = page.locator('.fish-target[data-fish="rock-bass"]:visible').first();
      await press(savedFish, 'Enter');
      await page.locator('#fish-card[open]').waitFor();
      recordPaint('the site collection rock bass', await artwork('site-your-lake', '#fish-card .collection-fish-art'),
        2, [[135, 190], [115, 165], [65, 105]]);
    }
    const references = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
      const seen = new Set();
      const duplicates = ids.filter(id => {
        if (seen.has(id)) return true;
        seen.add(id);
        return false;
      });
      const localUses = [...document.querySelectorAll('use[href^="#fwbp-"]')];
      const brokenUses = localUses.map(use => use.getAttribute('href').slice(1))
        .filter(id => !document.getElementById(id));
      return { duplicates, brokenUses };
    });
    assert.deepEqual(references, { duplicates: [], brokenUses: [] });
    assert.deepEqual(errors, []);
    for (const asset of ['lake-life', 'fish', 'scenes']) {
      assert.ok(network.some(([status, url]) => status === 200 && url.endsWith('/' + asset + '.svg')),
        asset + ' SVG loaded successfully');
    }
    return records;
  } finally {
    console.log(prefix, JSON.stringify({ records, network, errors }));
    if (evidence) await writeFile(join(evidence, prefix + '.json'),
      JSON.stringify({ version: browser.version(), viewport, records, network, errors }, null, 2));
    await page.close();
  }
}

for (const engine of engines) {
  assert.ok(['webkit', 'chromium'].includes(engine), 'choose webkit or chromium');
  const browser = await playwright[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const normal = await check(browser, engine, false);
    const gilded = await check(browser, engine, true);
    const meanRed = record => record.samples.reduce((sum, pixel) => sum + pixel[0], 0) / record.samples.length;
    assert.ok(meanRed(gilded['disclosed-target']) > meanRed(normal['disclosed-target']) + 15,
      'gilded fish visibly paints a warmer, brighter body');
  } finally {
    await browser.close();
  }
}
assert.deepEqual(failures, []);
console.log('PASS: site fish gradients, live normal and gilded fish, and saved collection art');
