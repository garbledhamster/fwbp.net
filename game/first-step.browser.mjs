import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

// Use a disposable context and intercept every request before navigating.
const base = new URL(process.env.FISHING_QA_URL ?? 'http://127.0.0.1:18816/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 320, height: 640 }, { width: 720, height: 320 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === base.origin && !/^\/api(?:\/|$)/i.test(url.pathname) && !/count/i.test(url.pathname)
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    // Verify the route guard itself before loading the application.
    const blocked = await page.evaluate(async url => {
      try { await fetch(url); return false; } catch { return true; }
    }, new URL('/api/probe', base).href);
    assert.equal(blocked, true);
    await page.goto(new URL('/play/', base).href);
    await page.getByRole('button', { name: 'Start Game', exact: true }).click({ timeout: 45000 });
    await page.getByRole('button', { name: 'Campaign', exact: true }).click();
    const map = page.locator('.fishing-map[open]');
    await map.waitFor();
    assert.equal(await map.locator('[data-spot-menu][open]').count(), 0);
    assert.match(await map.locator('[data-map-guidance]').textContent(), /free.*permit/i);
    if (process.env.FISHING_EVIDENCE) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE}/map-before-permit-${viewport.width}.png` });
    if (viewport.width === 1280) {
      const visible = await map.locator('.map-extras-actions').evaluate(el => {
        const box = el.getBoundingClientRect();
        const parent = el.closest('.fishing-map-scroll').getBoundingClientRect();
        return box.bottom <= parent.bottom && box.top >= parent.top;
      });
      assert.equal(visible, true, 'map actions are visible before claiming the permit');
    }
    // Fail one save transaction, then retry the same UI action.
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        IDBDatabase.prototype.transaction = original;
        throw new Error('Simulated save failure');
      };
    });
    await map.locator('[data-map-free-permit]').click();
    await map.locator('[data-map-alert]').filter({ hasText: 'Couldn’t save' }).waitFor();
    assert.equal(await map.locator('[data-map-free-permit]').isEnabled(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-map-free-permit')), true);
    await page.keyboard.press('Enter');
    await map.locator('[data-map-alert]').filter({ hasText: 'Permit claimed' }).waitFor();
    assert.equal(await map.locator('[data-map-free-permit]').isVisible(), false);
    assert.match(await map.locator('[data-map-guidance]').textContent(), /(?:try A3|choose a spot)/i);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-map-cell')), true);
    assert.equal(await map.locator('[data-spot-menu][open]').count(), 0);
    if (process.env.FISHING_EVIDENCE) await page.screenshot({ path: `${process.env.FISHING_EVIDENCE}/map-${viewport.width}.png` });
    const hole = map.locator('[data-map-cell]:not([data-guest])').first();
    await hole.click();
    const menu = map.locator('[data-spot-menu][open]');
    await menu.waitFor();
    assert.ok(await menu.locator('[data-map-goal]').isVisible());
    await menu.locator('[data-map-drill]').click();
    const picker = map.locator('[data-ride-menu][open]');
    await picker.waitFor();
    assert.equal(await picker.locator('.ride-picker-card:not([hidden])').count(), 3);
    assert.equal(await picker.locator('.ride-picker-card[aria-pressed="true"]').count(), 1);
    await page.reload();
    const persisted = await page.evaluate(async () => {
      const { hasAreaAccess, loadProfile } = await import('/game/profile.mjs');
      return hasAreaAccess(await loadProfile());
    });
    assert.equal(persisted, true, 'permit persists after reload');
    await context.close();
    console.log(`PASS ${viewport.width}x${viewport.height}: permit, map selection and ride picker`);
  }
} finally { await browser.close(); }
