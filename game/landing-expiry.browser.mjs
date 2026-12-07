import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

async function check(browser, durable, nextDay = false) {
  let context;
  const sharedProfile = { async newPage(options) {
    context = await browser.newContext(options);
    return context.newPage();
  } };
  const q = await practicePage(sharedProfile, { mobile: durable, configure: async page => {
    // Keep the live site's analytics from advancing the fixture's random sequence.
    await page.route('https://www.googletagmanager.com/**', route => route.abort());
  } });
  const { page, tray, status, press } = q;
  try {
    await q.enter('Campaign');
    await q.findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await q.waitForBite();
    await q.tick(700);
    await page.keyboard.press('r');
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    await page.evaluate(durable => {
      if (!durable) {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith('fwbp:pending-landing:') && !window.interruptedCatch) {
            window.interruptedCatch = JSON.parse(value);
            Storage.prototype.setItem = setItem;
            throw Error('The initial journal write failed');
          }
          return setItem.call(this, key, value);
        };
        return;
      }
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const request = put.call(this, value, ...args);
        if (Object.keys(value.landedFish ?? {}).length) {
          IDBObjectStore.prototype.put = put;
          queueMicrotask(() => this.transaction.abort());
        }
        return request;
      };
    }, durable);
    await q.reelToHole({ keyboard: true });
    const statusText = durable ? /Recovery pending/ : /Unsaved in this session.*Closing could lose this fish/;
    await status.filter({ hasText: statusText }).waitFor();
    const { journals, interruptedCatch } = await page.evaluate(() => ({
      journals: Object.keys(localStorage).filter(key => key.startsWith('fwbp:pending-landing:'))
        .map(key => JSON.parse(localStorage.getItem(key))),
      interruptedCatch: window.interruptedCatch,
    }));
    assert.equal(journals.length, Number(durable));
    const pending = durable ? journals[0] : interruptedCatch;

    await page.clock.fastForward(20 * 60 * 1000);
    await status.filter({ hasText: statusText }).waitFor();
    await press(tray.getByRole('button', { name: 'Save catch', exact: true }));
    const landing = page.getByRole('dialog', { name: 'Fish landed' });
    const catchCard = page.locator('.fishing-catch-popup[open]');
    if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      await catchCard.waitFor();
      assert.equal(await landing.count(), 0, 'reduced-motion landing goes straight to the same fish receipt');
    } else {
      assert.equal(await landing.getAttribute('data-fish-key'), pending.fishKey);
      await press(landing.locator('[data-landing-continue]'));
    }
    await catchCard.getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
    let newerDayId;
    if (nextDay) {
      const other = await page.context().newPage();
      try {
        await other.goto(new URL('./privacy/', page.url()).href);
        newerDayId = await other.evaluate(async ({ module, dayId }) => {
          const { applyProfile } = await import(module);
          const ended = await applyProfile({ type: 'end-day', dayId });
          if (ended.status !== 'day-ended') throw Error(ended.status);
          for (const [itemId, x, y] of [['starter-line', 0, 0], ['starter-hook', 3, 0], ['hand-auger', 0, 1]]) {
            const placed = await applyProfile({ type: 'pack-gear', dayId, action: 'place', itemId, x, y });
            if (placed.status !== 'packing-updated') throw Error(placed.status);
          }
          const finished = await applyProfile({ type: 'pack-gear', dayId, action: 'finish' });
          if (finished.status !== 'packing-finished') throw Error(finished.status);
          const next = await applyProfile({ type: 'next-day', dayId });
          return next.profile.day.id;
        }, { module: new URL('./game/profile.mjs', page.url()).href, dayId: pending.dayId });
      } finally {
        await other.close();
      }
      assert.notEqual(newerDayId, pending.dayId);
    }
    if (durable) await press(catchCard.getByRole('button', { name: 'Day Recap', exact: true }));
    else {
      await q.closeSavedCatch();
      await press(tray.getByRole('button', { name: 'Day Recap', exact: true }));
    }
    if (nextDay) await page.getByText('This day ended in another tab.', { exact: true }).waitFor();
    else {
      await packStarterGear(page, press);
      await page.getByRole('dialog', { name: 'Day Recap' }).getByRole('heading', { name: 'Yellow perch', exact: true }).waitFor();
    }
    const saved = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    assert.deepEqual(Object.keys(saved.awards), [pending.key]);
    assert.deepEqual(saved.landedFish[pending.key], pending.catch);
    if (nextDay) assert.equal(saved.day.id, newerDayId, 'the second tab’s newer outing stays open');
    else assert.deepEqual(saved.dayRecap.catchKeys, [pending.key]);
    assert.equal(await page.evaluate(key => localStorage.getItem(`fwbp:pending-landing:${key}`), pending.key), null);
    assert.deepEqual(q.errors, []);
  } finally {
    await context.close();
  }
}

await withBrowser(async browser => {
  await check(browser, true);
  await check(browser, false);
  await check(browser, true, true);
});
console.log('PASS: expired outings save exact catches once, open Day Recap, and respect another tab’s new day');
