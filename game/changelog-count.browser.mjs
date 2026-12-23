import assert from 'node:assert/strict';
import { join } from 'node:path';

const url = new URL(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/');
assert.equal(url.protocol, 'http:', 'use a local HTTP test server');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'use a loopback server');
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.COUNT_WEBKIT ? webkit : chromium;
const browser = await engine.launch(process.env.COUNT_WEBKIT ? {} : {
  executablePath: process.env.CHROME_PATH,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-quic'],
});
const out = process.env.SHOTS ?? process.env.FISHING_EVIDENCE_DIR;
try {
  for (const [width, height, touch] of [[160, 370, false], [320, 568, true], [568, 320, true], [1280, 800, false]]) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', hasTouch: touch });
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', route => {
      const request = route.request(), target = new URL(request.url());
      return target.origin === url.origin && request.method() === 'GET' &&
        !/counter|analytics|^\/(api|functions)\//i.test(target.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href, { waitUntil: 'load' });
    const activate = async locator => touch ? locator.tap() : locator.press('Enter');
    await activate(page.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }));
    await page.getByRole('button', { name: 'Start Game', exact: true }).waitFor({ timeout: 45000 });
    await activate(page.getByRole('button', { name: 'Changelog', exact: true }));
    const reader = page.getByRole('dialog', { name: 'Changelog', exact: true });
    const img = reader.locator('.log-single img');
    await reader.waitFor();
    const prev = reader.getByRole('button', { name: 'Previous screenshot' });
    const next = reader.getByRole('button', { name: 'Next screenshot' });
    const check = async (name, count) => {
      await page.waitForFunction(([expected, n]) => {
        const image = document.querySelector('.game-log .log-single img');
        return image?.complete && image.naturalWidth > 0 && new URL(image.currentSrc).pathname.endsWith('/' + expected + '.webp') &&
          document.querySelector('.log-picture-count')?.textContent.trim() === n;
      }, [name, count]);
      for (const button of [prev, next]) {
        if (await button.isDisabled()) continue;
        await page.keyboard.press('Tab');
        await button.focus();
        const result = await reader.evaluate(el => {
          const rangeFor = node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].map(r => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }));
          };
          const texts = [...rangeFor(el.querySelector('.log-picture-count')), ...rangeFor(el.querySelector('.log-caption'))];
          const buttons = [...el.querySelectorAll('[data-picture-previous],[data-picture-next]')].map(button => {
            const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
            const outline = button === document.activeElement && style.outlineStyle !== 'none'
              ? parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset)) : 0;
            return { left: rect.left - outline, right: rect.right + outline, top: rect.top - outline,
              bottom: rect.bottom + outline, width: rect.width, height: rect.height, focus: button === document.activeElement };
          });
          return { texts, buttons };
        });
        for (const b of result.buttons) {
          assert.ok(b.width >= 44 && b.height >= 44, JSON.stringify(result));
          for (const t of result.texts) assert.ok(t.right <= b.left || t.left >= b.right || t.bottom <= b.top || t.top >= b.bottom,
            JSON.stringify({ width, name, count, ...result }));
        }
        const visibleCount = await reader.locator('.log-picture-count').evaluate(el => {
          const rect = el.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        });
        assert.ok(visibleCount, 'the count stays visible while a picture arrow has focus');
        if (out) await page.screenshot({ path: join(out, `${process.env.COUNT_WEBKIT ? 'webkit' : 'edge'}-${width}-${name}-${await button.getAttribute('data-picture-next') !== null ? 'next' : 'prev'}.png`) });
      }
    };
    const latest = await page.evaluate(async () => (await (await fetch('./game/changelog.json')).json()).find(entry => entry.build === 'v112'));
    await reader.getByRole('combobox', { name: 'Build' }).selectOption(latest.build);
    assert.ok(latest.screenshots.length >= 2);
    await activate(next);
    await check(latest.screenshots[1].file.replace(/\.webp$/, ''), '2 / ' + latest.screenshots.length);
    await reader.getByRole('combobox', { name: 'Build' }).selectOption('v105');
    await activate(next); await check('v105-practice', '2 / 4');
    await activate(next); await activate(next); await check('v105-timer', '4 / 4');
    await reader.getByRole('combobox', { name: 'Build' }).selectOption('v104');
    await activate(next); await check('v104-restore', '2 / 2');
    await reader.getByRole('combobox', { name: 'Build' }).selectOption('v7');
    await img.waitFor();
    assert.equal(await reader.locator('.log-picture-nav').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log(`PASS ${process.env.COUNT_WEBKIT ? 'WebKit' : 'Edge'} ${width}x${height}`);
    await context.close();
  }
} finally {
  await browser.close();
}
