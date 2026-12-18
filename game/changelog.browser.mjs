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
  for (const [width, height] of [[1280, 800], [320, 568], [568, 320]]) {
    const touch = width < 800;
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block',
      isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    const art = [], errors = [];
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
    const image = reader.locator('img');
    const check = async version => {
      await image.waitFor();
      await image.evaluate(img => img.decode());
      assert.ok((await image.getAttribute('src')).endsWith('/' + version + '.webp'));
      assert.ok(await image.getAttribute('alt'));
      assert.equal(await reader.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    };
    await check('v103');
    await shot('v103');
    assert.equal(art.length, 1);
    await press(button('Older'));
    await check('v102');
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
