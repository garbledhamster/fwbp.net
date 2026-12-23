import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { finishDrilling, packDayGear, practicePage, withBrowser } from './browser-qa.mjs';

const luresBySpecies = {
  perch: 'Jig', 'rock-bass': 'Jig', walleye: 'Minnow',
  pike: 'Spoon', smallmouth: 'Minnow', muskie: 'Spoon',
};

async function checkOuting(browser) {
  const { page, tray, launch, button, press, enter, findFish, waitForBite, tick, closeDialog, reelToHole, errors } =
    await practicePage(browser);
  const meter = page.getByRole('meter', { name: 'Reel feedback' });
  const tapWater = async () => {
    const box = await tray.boundingBox();
    await page.mouse.click(30, box.y * .42);
  };
  const lures = tray.getByRole('group', { name: 'Lures' });
  const lureButton = name => lures.getByRole('button', { name, exact: true });
  const pause = page.locator('.fishing-pause');
  const resultButton = name => tray.getByRole('button', { name, exact: true });
  const reward = page.locator('.fishing-catch-popup');
  const map = page.locator('.fishing-map');
  const nextFish = reward.locator('[data-reward-next]');
  const viewCatch = reward.getByRole('button', { name: 'My Lake', exact: true });
  const evidence = process.env.FISHING_EVIDENCE_DIR;
  const savedDay = () => page.evaluate(async () => {
    const { loadProfile } = await import('./game/profile.mjs');
    return (await loadProfile()).day;
  });

  async function capture(label) {
    if (!evidence) return;
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: join(evidence, `campaign-tray-desktop-${label}.png`) });
  }

  async function assertLiveControlsVisible() {
    const primary = tray.locator('.fishing-action');
    assert.ok(await primary.isVisible(), 'the primary action remains available');
    assert.equal(await tray.locator('[data-loosen]').isVisible(), false, 'Campaign does not offer the tension-only action');
  }

  async function assertBaitTargets() {
    for (const name of ['Jig', 'Spoon', 'Minnow']) {
      const bounds = await lureButton(name).boundingBox();
      assert.ok(bounds?.width >= 44 && bounds.height >= 44, `${name} has a full-size target`);
      assert.ok(await lureButton(name).evaluate(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }), `${name} is in the hit-test path`);
    }
  }

  try {
    await page.evaluate(() => {
      // Use small fish so this replay exercises saves and the hole transition.
      const rolls = [.05, .05, .4].flatMap(species => [species, .2, .5, .1, .1]);
      let draw = 0;
      Math.random = () => rolls[draw++ % rolls.length];
    });
    await enter('Campaign');
    const openedDay = await savedDay();
    assert.equal(openedDay?.opened.length, 1, 'the outing starts with one saved hole');
    await assertLiveControlsVisible();
    await assertBaitTargets();
    await page.evaluate(() => {
      window.campaignTraySaves = [];
      document.addEventListener('fishing:catch-saved', ({ detail }) => window.campaignTraySaves.push(detail.key));
    });
    const saves = () => page.evaluate(() => window.campaignTraySaves);

    {
      await button('Menu').focus();
      const visited = new Set();
      let foundAction = false;
      for (let step = 0; step < 16; step++) {
        await page.keyboard.press('Tab');
        const focus = await page.evaluate(() => ({
          live: document.activeElement.matches('.fishing-action, [data-loosen]'),
          lure: document.activeElement.dataset.lure,
        }));
        if (focus.live) foundAction = true;
        if (focus.lure) visited.add(focus.lure);
      }
      assert.equal(foundAction, true, 'Tab reaches the primary action');
      assert.deepEqual([...visited], ['jig', 'spoon', 'minnow'], 'Tab reaches all three bait slots');
    }

    await press(button('Menu'), 'Enter');
    await press(pause.getByRole('button', { name: 'Controls', exact: true }), 'Enter');
    assert.match(await pause.innerText(), /tap the water to jig.*keep tapping to reel/i);
    assert.match(await pause.locator('dl').innerText(), /R\s+Set the hook.*reel/i);
    await press(pause.getByRole('button', { name: 'Back to Pause', exact: true }), 'Enter');
    await closeDialog(pause, pause.getByRole('button', { name: 'Resume fishing', exact: true }));

    for (let attempt = 1; attempt <= 6; attempt++) {
      let journal;
      assert.match(await tray.locator('[data-run-progress]').innerText(), new RegExp(`${attempt}/6$`));
      const swimmer = page.locator('.fishing-swimmer').first();
      await swimmer.waitFor();
      const species = await swimmer.getAttribute('data-species');
      const lure = luresBySpecies[species];
      assert.ok(lure, `the current fish has a known bait: ${species}`);
      if (await lureButton(lure).isDisabled()) await press(button('Reel up'));
      if (attempt === 1) await press(lureButton(lure === 'Spoon' ? 'Jig' : 'Spoon'));
      await press(lureButton(lure));
      assert.equal(await lureButton(lure).getAttribute('aria-pressed'), 'true');
      await findFish({ species });
      if (attempt === 1) await capture('jig');
      await tapWater();
      await waitForBite();
      assert.equal(await tray.locator('.fishing-action').innerText(), 'Wait');
      await tray.locator('.fishing-action').focus();
      await tick(700);
      assert.equal(await tray.locator('.fishing-action').innerText(), 'Set hook');
      assert.equal(await tray.locator('.fishing-action').evaluate(el => document.activeElement === el), true);
      await tapWater();
      await meter.waitFor();
      assert.equal(await lureButton(lure).isDisabled(), true, 'bait locks once hooked');
      await assertLiveControlsVisible();
      if (attempt === 1) {
        await capture('fight');
        await page.evaluate(() => {
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key.startsWith('fwbp:pending-landing:')) {
              Storage.prototype.setItem = set;
              throw new DOMException('Storage unavailable', 'QuotaExceededError');
            }
            return set.call(this, key, value);
          };
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (value, ...args) {
            const request = put.call(this, value, ...args);
            if (Object.keys(value?.landedFish ?? {}).length) {
              IDBObjectStore.prototype.put = put;
              queueMicrotask(() => this.transaction.abort());
            }
            return request;
          };
        });
      }
      await reelToHole();
      if (attempt === 1) {
        const save = resultButton('Save catch');
        await save.waitFor();
        assert.deepEqual(await saves(), [], 'a failed write has no saved catch');
        assert.equal(await reward.isVisible(), false, 'the reward opens only after a successful save');
        assert.match(await tray.locator('.fishing-status').innerText(), /unsaved in this session.*closing could lose/i);
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 0);
        await capture('retry');
        await press(save, 'Enter');
        await tray.locator('.fishing-status').filter({ hasText: /recovery pending/i }).waitFor();
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fwbp:pending-landing:')).length), 1);
        journal = await page.evaluate(() => {
          const key = Object.keys(localStorage).find(k => k.startsWith('fwbp:pending-landing:'));
          return JSON.parse(localStorage.getItem(key));
        });
        await press(save, 'Enter');
        const landing = page.locator('[data-landing-beat]');
        await landing.waitFor({ state: 'visible' });
        assert.equal(await reward.isVisible(), false, 'the fish clears the ice before the catch card');
        assert.equal(await landing.getAttribute('data-species'), journal.speciesId);
        assert.equal(await landing.locator('.fishing-landing-fish').evaluate(el => getComputedStyle(el).animationName), 'landing-rise');
        const animationPositions = await landing.locator('.fishing-landing-fish').evaluate(el => {
          const animation = el.getAnimations()[0];
          animation.pause();
          animation.currentTime = 0;
          const atHole = el.getBoundingClientRect().top;
          animation.currentTime = 650;
          const aboveHole = el.getBoundingClientRect().top;
          return { atHole, aboveHole };
        });
        assert.ok(animationPositions.aboveHole < animationPositions.atHole, 'the same fish rises from the hole');
        assert.deepEqual(await page.evaluate(async key => (await (await import('./game/profile.mjs')).loadProfile()).landedFish[key], journal.key), journal.catch,
          'the exact fish is saved before the landing presentation');
        await page.clock.runFor(800);
        await capture('landing');
        await page.clock.runFor(700);
      }
      if (attempt > 1 && !await reward.isVisible()) {
        await page.locator('[data-landing-beat]').waitFor({ state: 'visible' });
        await page.clock.runFor(1500);
      }
      await nextFish.waitFor();
      assert.equal(await nextFish.textContent(), attempt === 6 ? 'Finish outing' : attempt === 3 ? 'Move hole' : 'Next fish');
      const savedKeys = await saves();
      assert.equal(savedKeys.length, attempt, 'each landed fish saves once');
      assert.equal(new Set(savedKeys).size, attempt, 'each landed fish has its own catch key');
      if (attempt === 1) {
        const savedFish = await page.evaluate(async key => (await (await import('./game/profile.mjs')).loadProfile()).landedFish[key], journal.key);
        assert.deepEqual(savedFish, journal.catch, 'retry saved the exact journaled specimen');
        await capture('saved');
        const species = await reward.getByRole('heading').innerText();
        await press(viewCatch, 'Enter');
        const lake = page.getByRole('dialog', { name: 'My Lake', exact: true });
        await lake.getByRole('heading', { name: species, exact: true }).waitFor();
        await capture('my-lake');
        await closeDialog(lake, lake.getByRole('button', { name: 'Back to catch', exact: true }));
        await nextFish.waitFor();
        assert.equal(await viewCatch.evaluate(el => el === document.activeElement), true,
          'My Lake returns to the same catch');
      }
      await closeDialog(reward, nextFish);
      if (attempt === 3) {
        await map.waitFor();
        assert.equal(await map.locator('[data-map-drill]').isDisabled(), true, 'the fished-out hole stays quiet');
        await press(map.locator('[data-map-cell="E4"]'), 'Enter');
        await press(map.locator('[data-map-drill]'), 'Enter');
        await finishDrilling(page);
        await map.waitFor({ state: 'hidden' });
        await tray.locator('[data-water]').filter({ hasText: 'E4' }).waitFor();
      }
      await tick(300);
    }
    await tray.getByRole('status').filter({ hasText: 'Outing complete.' }).waitFor();
    const deadline = Date.now() + 3000;
    let remainingDay = await savedDay();
    while (remainingDay && Date.now() < deadline) {
      await page.waitForTimeout(25);
      remainingDay = await savedDay();
    }
    assert.equal(remainingDay, undefined, 'Finish outing clears the saved day before Fish again');
    await press(resultButton('Day Recap'), 'Enter');
    await packDayGear(page, press);
    await page.getByRole('dialog', { name: 'Day Recap' }).waitFor();
    assert.equal(await page.locator('[data-recap-catch]').count(), 6, 'all six real landings reach the recap');
    await press(page.locator('[data-recap-next]'), 'Enter');
    await tray.waitFor({ state: 'hidden' });
    await map.waitFor();
    await press(map.locator('[data-map-start]'), 'Enter');
    await press(map.locator('[data-map-main]'), 'Enter');
    const picker = page.getByRole('dialog', { name: 'Choose an outing' });
    await picker.waitFor();
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await launch.waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

await withBrowser(checkOuting);
console.log('PASS: six Campaign catches, tap-only fights, save retry, My Lake focus and outing finish');
