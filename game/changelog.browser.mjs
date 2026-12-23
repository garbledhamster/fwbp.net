import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-qa.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

await withBrowser(async browser => {
  for (const [width, height] of [[1280, 800], [320, 568], [568, 320], [160, 370]]) {
    const touch = width < 800 && width > 250;
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block',
      isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    const art = [], errors = [];
    let delay104 = false, missingKey = false;
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const path = decodeURIComponent(url.pathname);
      if (request.method() !== 'GET' || url.origin !== 'https://game.invalid' ||
          /counter|analytics|^\/(api|functions)\//i.test(path)) return route.abort();
      const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
      const contentType = types[extname(file)];
      if (!file.startsWith(root) || !contentType) return route.abort();
      if (path.includes('/changelog/')) art.push(path);
      if (delay104 && path.endsWith('/v104-restore.webp')) await new Promise(resolve => setTimeout(resolve, 800));
      if (missingKey && path.endsWith('/v102-key.webp')) return route.fulfill({ status: 404 });
      const body = await readFile(file).catch(() => null);
      return body ? route.fulfill({ contentType, body }) : route.fulfill({ status: 404 });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('https://game.invalid/play/');
    const button = name => page.getByRole('button', { name, exact: true });
    const press = async locator => touch ? locator.tap() : locator.press('Enter');
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-' + width + '.png' });
    };
    await button('Start Game').waitFor();
    await shot('title');
    assert.deepEqual(art, []);
    const open = button('Changelog');
    await open.waitFor({ timeout: 3000 });
    await press(open);
    const reader = page.getByRole('dialog', { name: 'Changelog', exact: true });
    const select = reader.getByRole('combobox', { name: 'Build' });
    const image = reader.locator('.log-single img');
    const check = async version => {
      await image.waitFor();
      await image.evaluate(img => img.decode());
      assert.ok(new URL(await image.getAttribute('src')).pathname.endsWith('/' + version + '.webp'));
      assert.ok(await image.getAttribute('alt'));
      assert.equal(await reader.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    };
    const entries = JSON.parse(await readFile(resolve(root, 'game/changelog.json'), 'utf8'));
    const latest = entries.find(entry => entry.build === 'v112');
    if (select && await select.inputValue() !== latest.build) { await select.selectOption(latest.build); art.length = 0; }
    await check(latest.screenshots[0].file.replace(/\.webp$/, ''));
    assert.ok((await reader.locator('.log-date').textContent()).startsWith(latest.build + ' · '));
    assert.ok(art.length <= 1, 'only the selected image loads');
    await press(button('Next screenshot'));
    await check(latest.screenshots[1].file.replace(/\.webp$/, ''));
    await select.selectOption('v105');
    await check('v105');
    await press(button('Next screenshot'));
    await check('v105-practice');
    await press(button('Next screenshot'));
    await check('v105-crossing');
    await press(button('Next screenshot'));
    await check('v105-timer');
    await press(button('Previous screenshot'));
    await press(button('Previous screenshot'));
    await check('v105-practice');
    await press(button('Enlarge screenshot'));
    await page.getByRole('dialog', { name: 'Screenshot' }).waitFor();
    await press(button('Back'));
    assert.ok(await button('Enlarge screenshot').evaluate(el => el === document.activeElement));
    await check('v105-practice');
    const imageAndCaptionVisible = async () => reader.evaluate(el => {
      const area = el.querySelector('article').getBoundingClientRect();
      return ['.log-single', '.log-caption'].every(selector => {
        const rect = el.querySelector(selector).getBoundingClientRect();
        return rect.top >= area.top - 1 && rect.bottom <= area.bottom + 1;
      });
    });
    assert.ok(await imageAndCaptionVisible(), 'the photo and caption remain visible after picture changes and viewer return');
    await shot('preview-resting');
    const previewArticle = reader.locator('article');
    await previewArticle.focus();
    await page.keyboard.press('End');
    await page.waitForFunction(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 2, await previewArticle.elementHandle());
    assert.ok(await reader.locator('li').last().evaluate(el => {
      const item = el.getBoundingClientRect(), area = el.closest('article').getBoundingClientRect();
      return item.top >= area.top && item.bottom <= area.bottom;
    }), 'preview notes are reachable by keyboard');
    await press(button('Next screenshot'));
    await check('v105-crossing');
    assert.ok(await imageAndCaptionVisible(), 'changing a picture after reading notes reveals the full image');
    await press(button('Previous screenshot'));
    await check('v105-practice');
    assert.ok(await imageAndCaptionVisible(), 'returning to the previous picture reveals the full image');
    await shot('v105');
    art.length = 0;
    await select.selectOption('v104');
    await check('v104');
    assert.ok(await imageAndCaptionVisible(), 'changing builds reveals the photo and caption');
    await shot('v104');
    if (width === 320) {
      const article = reader.locator('article');
      const cue = reader.getByText('More ↓');
      await cue.waitFor();
      assert.ok(await cue.evaluate(el => el.closest('header') !== null), 'scroll cue has its own place outside the notes');
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 435 }] });
      for (const y of [410, 375, 340, 305, 270, 235, 200]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(el => el.scrollTop > 0, await article.elementHandle());
      await article.focus();
      await page.keyboard.press('End');
      await page.waitForFunction(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 2, await article.elementHandle());
      const finalLine = reader.locator('li').last();
      const visible = await finalLine.evaluate(el => {
        const item = el.getBoundingClientRect();
        const area = el.closest('article').getBoundingClientRect();
        return item.top >= area.top && item.bottom <= area.bottom;
      });
      assert.ok(visible, 'touch and keyboard reach the final note');
      await cue.waitFor({ state: 'hidden' });
      await shot('v104-scrolled');
      await page.keyboard.press('Home');
      await page.waitForFunction(el => el.scrollTop === 0, await article.elementHandle());
      await cdp.detach();
    }
    assert.equal(art.length, 1);
    const nextPicture = button('Next screenshot');
    const previousPicture = button('Previous screenshot');
    assert.equal(await reader.locator('.log-picture-count').textContent(), '1 / 2');
    await press(nextPicture);
    await check('v104-restore');
    assert.equal(await reader.locator('.log-caption').textContent(), 'Restore lake');
    assert.ok(await previousPicture.evaluate(el => el === document.activeElement));
    await press(button('Enlarge screenshot'));
    await page.getByRole('dialog', { name: 'Screenshot' }).waitFor();
    await shot('gallery-viewer');
    await press(button('Back'));
    assert.ok(await button('Enlarge screenshot').evaluate(el => el === document.activeElement));
    assert.equal(await reader.locator('.log-picture-count').textContent(), '2 / 2');
    await check('v104-restore');
    await press(button('Older'));
    await check('v103');
    await press(nextPicture);
    await check('v103-grant');
    assert.match(await image.getAttribute('alt'), /Grant/);
    await press(button('Older'));
    await check('v102');
    await press(nextPicture);
    await check('v102-start');
    await shot('gallery');
    if (width !== 320) {
      const boxes = await reader.evaluate(el => {
        const img = el.querySelector('.log-single').getBoundingClientRect();
        const area = el.querySelector('article').getBoundingClientRect();
        return { imgTop: img.top, imgBottom: img.bottom, top: area.top, bottom: area.bottom };
      });
      assert.ok(boxes.imgTop >= boxes.top && boxes.imgBottom <= boxes.bottom, 'the whole image stays visible beside long notes');
      const notes = reader.locator('.log-notes');
      const scrollArea = width === 160 ? reader : notes;
      await scrollArea.focus();
      await page.keyboard.press('End');
      await page.waitForFunction(el => el.scrollTop > 0, await scrollArea.elementHandle());
      assert.ok(await scrollArea.evaluate(el => el.scrollTop > 0), 'keyboard reaches long notes');
      await page.waitForTimeout(500);
      await select.focus();
      await select.selectOption('v103');
      await check('v103');
      await select.selectOption('v102');
      await check('v102');
      if (width !== 160) assert.equal(await notes.evaluate(el => el.scrollTop), 0, 'changing builds returns notes to the top');
      await press(nextPicture);
      await check('v102-start');
    }
    missingKey = true;
    await press(nextPicture);
    await reader.getByText('Screenshot unavailable').waitFor();
    assert.equal(await reader.locator('.log-picture-count').textContent(), '3 / 4');
    await press(nextPicture);
    await check('v102-notes');
    assert.equal(await reader.locator('.log-picture-count').textContent(), '4 / 4');
    // A stale delayed success cannot replace the newer build's visible image.
    delay104 = true;
    await select.selectOption('v104');
    await check('v104');
    await press(nextPicture);
    await select.selectOption('v102');
    await check('v102');
    await page.waitForTimeout(1000);
    await check('v102');
    assert.equal(await reader.locator('.log-caption').textContent(), 'Equip Hot dog');
    delay104 = false;
    await press(button('Older'));
    await check('v101');
    await press(button('Older'));
    await check('v100');
    await shot('catch');
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      const bounds = await reader.evaluate(el => {
        const select = el.querySelector('select');
        const close = el.querySelector('button');
        return { picker: select.clientWidth, available: el.querySelector('nav').clientWidth,
          closeRight: close.getBoundingClientRect().right, right: el.getBoundingClientRect().right };
      });
      assert.ok(bounds.picker >= bounds.available - 6);
      assert.ok(bounds.closeRight <= bounds.right);
      await shot('large');
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
    for (const version of ['v101', 'v99', 'v95', 'v78', 'v66', 'v53']) {
      await select.selectOption(version);
      await check(version);
      await press(nextPicture);
      await check(version + '-more');
      await shot('history-' + version);
      assert.ok((await image.getAttribute('alt')).length > 12);
      assert.equal(await reader.locator('.log-picture-count').textContent(), '2 / 2');
    }
    await select.selectOption('v7');
    await check('v7');
    await shot('first');
    assert.ok(await button('Older').isDisabled());
    await press(button('Newer'));
    await check('v8');
    await press(button('Enlarge screenshot'));
    await page.getByRole('dialog', { name: 'Screenshot' }).waitFor();
    await shot('zoom');
    const zoom = button('Zoom');
    await press(zoom);
    const detail = page.getByRole('dialog', { name: 'Screenshot' }).locator('div').first();
    assert.equal(await detail.evaluate(el => el.scrollWidth > el.clientWidth), true);
    await shot('detail');
    await press(zoom);
    if (touch) await button('Back').tap();
    else await page.keyboard.press('Escape');
    await reader.waitFor();
    if (touch) await button('Close').tap();
    else await page.keyboard.press('Escape');
    await reader.waitFor({ state: 'hidden' });
    assert.ok(await open.evaluate(el => el === document.activeElement));
    await press(button('Start Game'));
    await button('Campaign').waitFor();
    assert.deepEqual(errors, []);
    console.log(width, height, 'passed');
    await context.close();
  }
});
