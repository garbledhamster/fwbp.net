import assert from 'node:assert/strict';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = new URL(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/');
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 160, height: 370 }, hasTouch: touch, serviceWorkers: 'block' });
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', route => {
      const request = route.request(), target = new URL(request.url());
      return target.origin === url.origin && request.method() === 'GET' && !/counter|analytics|^\/(api|functions)\//i.test(target.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }).click();
    await page.getByRole('button', { name: 'Start Game', exact: true }).waitFor({ timeout: 45000 });
    await page.getByRole('button', { name: 'Changelog', exact: true }).click();
    const reader = page.getByRole('dialog', { name: 'Changelog', exact: true });
    await reader.getByRole('combobox', { name: 'Build' }).selectOption('v105');
    const next = reader.getByRole('button', { name: 'Next screenshot' });
    const prev = reader.getByRole('button', { name: 'Previous screenshot' });
    await next.waitFor();
    if (!touch) {
      for (let i = 0; i < 8 && !await next.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab');
      assert.ok(await next.evaluate(el => el === document.activeElement), 'Tab reaches next screenshot');
    } else await next.scrollIntoViewIfNeeded();
    for (let i = 2; i <= 4; i++) {
      if (touch) await next.tap(); else await page.keyboard.press('Enter');
      await reader.locator('.log-picture-count').filter({ hasText: `${i} / 4` }).waitFor();
      await reader.locator('.log-single:not(:disabled) img').waitFor();
      const state = await reader.evaluate(el => {
        const rect = s => { const r = el.querySelector(s).getBoundingClientRect(); return { top:r.top, bottom:r.bottom }; };
        return { image:rect('.log-single'), count:rect('.log-picture-count'), prev:rect('[data-picture-previous]'), next:rect('[data-picture-next]'), scroll:el.scrollTop, active:document.activeElement.getAttribute('aria-label') };
      });
      console.log(JSON.stringify({ touch, i, state }));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `${touch?'touch':'keyboard'}-${i}.png`) });
      assert.ok(state.image.top >= 0 && state.image.bottom <= 370 && state.count.top >= 0 && state.count.bottom <= 370 && state.prev.top >= 0 && state.prev.bottom <= 370 && state.next.top >= 0 && state.next.bottom <= 370, 'photo, count and arrows remain visible');
    }
    if (touch) {
      const cdp = await context.newCDPSession(page);
      const swipe = async (start, end) => {
        const t = Date.now() / 1000;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: t, touchPoints: [{ x: 80, y: start }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', timestamp: t + .25, touchPoints: [{ x: 80, y: end }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: t + .4, touchPoints: [] });
      };
      await swipe(300, 100);
      await page.waitForFunction(el => el.scrollTop > 0, await reader.elementHandle());
      const scrolled = await reader.evaluate(el => el.scrollTop);
      await swipe(100, 300);
      await page.waitForFunction(([el, previous]) => el.scrollTop < previous, [await reader.elementHandle(), scrolled]);
      await prev.tap();
      await reader.locator('.log-picture-count').filter({ hasText: '3 / 4' }).waitFor();
      await reader.locator('.log-single:not(:disabled) img').waitFor();
      const bounds = await reader.evaluate(el => {
        const r = el.querySelector('.log-single').getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, scroll: el.scrollTop };
      });
      console.log(JSON.stringify({ scenario: 'touch-swipe-previous', bounds }));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'touch-swipe-previous.png') });
      assert.ok(bounds.top >= 0 && bounds.bottom <= 370, 'photo is visible after touch scrolling and previous');
      await swipe(300, 100);
      await page.waitForFunction(el => el.scrollTop > 105, await reader.elementHandle());
      const beforePartial = await reader.evaluate(el => {
        const photo = el.querySelector('.log-single').getBoundingClientRect();
        const arrow = el.querySelector('[data-picture-next]').getBoundingClientRect();
        return { photoTop: photo.top, arrowTop: arrow.top, arrowBottom: arrow.bottom, scroll: el.scrollTop };
      });
      assert.ok(beforePartial.photoTop < 0 && beforePartial.arrowTop >= 0 && beforePartial.arrowBottom <= 370, JSON.stringify(beforePartial));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'partial-before.png') });
      await next.tap();
      await reader.locator('.log-picture-count').filter({ hasText: '4 / 4' }).waitFor();
      await reader.locator('.log-single:not(:disabled) img').waitFor();
      const afterPartial = await reader.evaluate(el => {
        const photo = el.querySelector('.log-single').getBoundingClientRect();
        const arrow = el.querySelector('[data-picture-previous]').getBoundingClientRect();
        const count = el.querySelector('.log-picture-count').getBoundingClientRect();
        return { photoTop: photo.top, photoBottom: photo.bottom, arrowTop: arrow.top, arrowBottom: arrow.bottom, countTop: count.top, countBottom: count.bottom, active: document.activeElement.getAttribute('aria-label'), scroll: el.scrollTop };
      });
      console.log(JSON.stringify({ scenario: 'partial-scroll-tap', beforePartial, afterPartial }));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'partial-after.png') });
      assert.ok(afterPartial.photoTop >= 0 && afterPartial.countTop >= 0 && afterPartial.countBottom <= 370 && afterPartial.arrowBottom <= 370 && afterPartial.active === 'Previous screenshot', 'new photo, count and focused arrow visible after partial-scroll tap');
      await cdp.detach();
    }
    if (!touch) {
      const select = reader.getByRole('combobox', { name: 'Build' });
      for (let i = 0; i < 12 && !await select.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab');
      assert.ok(await select.evaluate(el => el === document.activeElement), 'Tab reaches build selector after notes');
      await page.keyboard.press('ArrowDown');
      await page.waitForFunction(() => document.querySelector('.game-log select')?.value === 'v104');
      for (let i = 0; i < 12 && !await next.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Shift+Tab');
      assert.ok(await next.evaluate(el => el === document.activeElement), 'Shift+Tab reaches screenshot control');
      await page.keyboard.press('Enter');
      await reader.locator('.log-picture-count').filter({ hasText: '2 / 2' }).waitFor();
      await reader.locator('.log-single:not(:disabled) img').waitFor();
      const state = await reader.evaluate(el => {
        const rect = selector => { const r = el.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
        return { image: rect('.log-single'), count: rect('.log-picture-count'), prev: rect('[data-picture-previous]'), scroll: el.scrollTop };
      });
      console.log(JSON.stringify({ scenario: 'selector-shift-tab', state }));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'selector-shift-tab.png') });
      assert.ok(state.image.top >= 0 && state.prev.bottom <= 370, 'selected photo and focused arrow fit after returning from version selection');
      await page.keyboard.press('Shift+Tab');
      const photo = reader.getByRole('button', { name: 'Enlarge screenshot' });
      assert.ok(await photo.evaluate(el => el === document.activeElement), 'Shift+Tab reaches photo');
      await page.keyboard.press('Enter');
      const viewer = page.getByRole('dialog', { name: 'Screenshot', exact: true });
      await viewer.waitFor();
      await page.keyboard.press('Enter');
      await viewer.waitFor({ state: 'hidden' });
      assert.ok(await photo.evaluate(el => el === document.activeElement), 'viewer returns focus to photo');
      const beforeScroll = await reader.evaluate(el => el.scrollTop);
      await page.mouse.move(80, 300);
      await page.mouse.wheel(0, 900);
      await page.waitForFunction(([el, before]) => el.scrollTop > before, [await reader.elementHandle(), beforeScroll]);
      await page.keyboard.press('Tab');
      assert.ok(await prev.evaluate(el => el === document.activeElement), 'Tab returns from photo to previous arrow');
      await page.keyboard.press('Enter');
      await reader.locator('.log-picture-count').filter({ hasText: '1 / 2' }).waitFor();
      await reader.locator('.log-single:not(:disabled) img').waitFor();
      const afterScroll = await reader.evaluate(el => {
        const rect = selector => { const r = el.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
        return { image: rect('.log-single'), count: rect('.log-picture-count'), next: rect('[data-picture-next]'), scroll: el.scrollTop };
      });
      console.log(JSON.stringify({ scenario: 'wheel-notes-tab', state: afterScroll }));
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, 'wheel-notes-tab.png') });
      assert.ok(afterScroll.image.top >= 0 && afterScroll.next.bottom <= 370, 'photo and focused arrow fit after scrolling notes and changing image');

    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally { await browser.close(); }
