import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

async function abortFirstCatchWrite(page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      const request = put.call(this, value, ...args);
      if (Object.keys(value.landedFish ?? {}).length) {
        IDBObjectStore.prototype.put = put;
        queueMicrotask(() => this.transaction.abort());
      }
      return request;
    };
  });
}

async function endDayInOtherTab(context, fromUrl, dayId, startNext) {
  const other = await context.newPage();
  try {
    await other.goto(new URL('./privacy/', fromUrl).href, { waitUntil: 'domcontentloaded' });
    return await other.evaluate(async ({ module, dayId, startNext }) => {
      const { applyProfile } = await import(module);
      const ended = await applyProfile({ type: 'end-day', dayId });
      if (ended.status !== 'day-ended') throw Error(ended.status);
      for (const [itemId, x, y] of [['starter-line', 0, 0], ['starter-hook', 3, 0], ['hand-auger', 0, 1]]) {
        const placed = await applyProfile({ type: 'pack-gear', dayId, action: 'place', itemId, x, y });
        if (placed.status !== 'packing-updated') throw Error(placed.status);
      }
      const finished = await applyProfile({ type: 'pack-gear', dayId, action: 'finish' });
      if (finished.status !== 'packing-finished') throw Error(finished.status);
      if (!startNext) return finished.profile;
      const next = await applyProfile({ type: 'next-day', dayId });
      if (next.status !== 'day-started') throw Error(next.status);
      return next.profile;
    }, { module: new URL('./game/profile.mjs', fromUrl).href, dayId, startNext });
  } finally { await other.close(); }
}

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
    if (durable) await abortFirstCatchWrite(page);
    else {
      await page.evaluate(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith('fwbp:pending-landing:') && !window.interruptedCatch) {
            window.interruptedCatch = JSON.parse(value);
            Storage.prototype.setItem = setItem;
            throw Error('The initial journal write failed');
          }
          return setItem.call(this, key, value);
        };
      });
    }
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
      newerDayId = (await endDayInOtherTab(context, page.url(), pending.dayId, true)).day.id;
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

async function checkClosedDayReturn(browser, startNext) {
  const context = await browser.newContext();
  const q = await practicePage(context);
  const { page, action, status } = q;
  const load = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
  try {
    await q.enter('Campaign');
    await q.findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await q.waitForBite();
    await q.tick(700);
    await page.keyboard.press('r');
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    const original = await load();
    const newer = await endDayInOtherTab(context, page.url(), original.day.id, startNext);
    if (startNext) assert.notEqual(newer.day.id, original.day.id);
    else assert.equal(newer.dayRecap.id, original.day.id);

    await page.bringToFront();
    await action.focus();
    await q.reelToHole({ keyboard: true });
    await status.filter({ hasText: /recovery pending.*day ended in another tab/i }).waitFor();
    assert.equal(await action.evaluate(control => control === document.activeElement), true);
    assert.match(await status.innerText(), /catch not saved/i);
    const more = q.tray.getByRole('button', { name: 'More from Bryan' });
    if (await more.isVisible()) await q.press(more);
    assert.match(await status.innerText(), /10 outing points/i, 'the local score is identified as outing points');
    const readJournal = () => page.evaluate(() => Object.keys(localStorage)
      .filter(key => key.startsWith('fwbp:pending-landing:'))
      .map(key => localStorage.getItem(key)));
    const entries = await readJournal();
    assert.equal(entries.length, 1);
    const pending = JSON.parse(entries[0]);
    assert.equal(pending.dayId, original.day.id);
    assert.equal(pending.catch.speciesId, 'perch');
    assert.equal(await action.innerText(), 'Return to Campaign');
    await action.focus();
    await page.keyboard.press('Enter');
    const map = page.locator('.fishing-map[open]');
    const recap = page.getByRole('dialog', { name: 'Day Recap' });
    const destination = startNext ? map : recap;
    await destination.waitFor();
    if (startNext) await map.getByText(/catch is still pending/i).waitFor();
    else await recap.getByText('No fish caught today.').waitFor();
    const resumed = await load();
    assert.deepEqual(resumed.day, newer.day);
    assert.deepEqual(resumed.dayRecap, newer.dayRecap);
    assert.deepEqual(resumed.awards, newer.awards);
    assert.deepEqual(resumed.fishRewards, newer.fishRewards);
    assert.deepEqual(resumed.landedFish, newer.landedFish);
    assert.deepEqual(await readJournal(), entries);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await q.openGame();
    await page.getByRole('dialog', { name: 'Choose an outing' }).getByText(/recovery pending/i).waitFor();
    await q.press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await destination.waitFor();
    assert.deepEqual((await load()).day, newer.day);
    assert.deepEqual((await load()).dayRecap, newer.dayRecap);
    assert.deepEqual(await readJournal(), entries);
    assert.deepEqual(q.errors, []);
  } finally { await context.close(); }
}

async function checkSameFishReturn(browser, mobile) {
  const context = await browser.newContext({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: { width: mobile ? 320 : 1200, height: 720 },
  });
  try {
    const q = await practicePage(context, { mobile });
    const { page, action, status, press } = q;
    await q.enter('Campaign');
    await q.findFish({ species: 'perch' });
    await page.keyboard.press('j');
    await q.waitForBite();
    await q.tick(700);
    await page.keyboard.press('r');
    await page.getByRole('meter', { name: 'Reel feedback' }).waitFor();
    await abortFirstCatchWrite(page);
    await q.reelToHole({ keyboard: true });
    await status.filter({ hasText: /Recovery pending/ }).waitFor();
    assert.equal(await action.innerText(), 'Save catch', 'an interrupted write can still be retried');

    const entry = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => key.startsWith('fwbp:pending-landing:'));
      return { key, raw: localStorage.getItem(key) };
    });
    const pending = JSON.parse(entry.raw);
    const other = await context.newPage();
    let winner;
    try {
      await other.goto(new URL('./privacy/', page.url()).href, { waitUntil: 'domcontentloaded' });
      winner = await other.evaluate(async ({ module, pending }) => {
        const { applyProfile } = await import(module);
        return applyProfile({ ...pending, key: 'other-tab-catch:0' });
      }, { module: new URL('./game/profile.mjs', page.url()).href, pending });
    } finally { await other.close(); }
    assert.equal(winner.status, 'awarded', 'the other tab commits the only available specimen');
    await page.bringToFront();
    await press(action, 'Enter');
    await status.filter({ hasText: /this fish is no longer/i }).waitFor();
    assert.equal(await action.innerText(), 'Return to Campaign');
    assert.equal(await action.evaluate(control => control === document.activeElement), true);
    await press(action, 'Enter');

    const map = page.locator('.fishing-map[open]');
    await map.getByText(/previous catch is still pending/i).waitFor();
    const assertSavedOutcome = async () => {
      const profile = await page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
      assert.deepEqual(profile.day, winner.profile.day);
      assert.deepEqual(profile.awards, winner.profile.awards);
      assert.deepEqual(profile.fishRewards, winner.profile.fishRewards);
      assert.deepEqual(profile.landedFish, winner.profile.landedFish);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), entry.key), entry.raw);
    };
    await assertSavedOutcome();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await q.openGame();
    const outings = page.getByRole('dialog', { name: 'Choose an outing' });
    await outings.getByText(/recovery pending/i).waitFor();
    await press(outings.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await map.waitFor();
    await assertSavedOutcome();
    assert.deepEqual(q.errors, []);
  } finally { await context.close(); }
}

await withBrowser(async browser => {
  await check(browser, true);
  await check(browser, false);
  await check(browser, true, true);
  await checkClosedDayReturn(browser, false);
  await checkClosedDayReturn(browser, true);
  await checkSameFishReturn(browser, false);
  await checkSameFishReturn(browser, true);
});
console.log('PASS: catch recovery, closed days and competing catches preserve the correct reward and allow a return to Campaign');
