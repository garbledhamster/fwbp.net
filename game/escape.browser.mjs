import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';
import { apply, publicRun, start } from './rules.mjs';

async function checkOuting(browser, mobile) {
  const { leave, enter, page, tray, action, status, press, tick, findFish, errors } =
    await practicePage(browser, { mobile });
  const countdown = tray.getByRole('timer');
  const advance = ms => page.clock.fastForward(ms);
  const expectSeconds = async seconds => {
    assert.equal(await countdown.isVisible(), true, 'the committed seek countdown must be visible');
    assert.match(await countdown.textContent(), new RegExp(`\\b${seconds}\\s*s\\b`));
  };
  const positionAway = async () => {
    await findFish();
    await page.locator('.fishing-route').evaluate(el => el.dispatchEvent(new WheelEvent('wheel', { deltaY: 1500, bubbles: true, cancelable: true })));
    await tick(1800);
  };
  await enter();
  assert.equal(await countdown.isHidden(), true, 'an uncommitted practice hole has no search deadline');
  await advance(10000);
  assert.equal(await countdown.isHidden(), true, 'searching without a jig does not start a deadline');
  await positionAway();
  await press(action);
  await countdown.waitFor();
  await expectSeconds(30);
  await advance(10000);
  await expectSeconds(20);
  await advance(19999);
  await expectSeconds(1);
  await advance(1);
  assert.match(await status.textContent(), /search time ran out/i);
  assert.equal(await countdown.isHidden(), true);
  assert.match(await action.textContent(), /fish again/i);
  await page.setViewportSize({ width: mobile ? 330 : 1100, height: 720 });
  await tick(100);
  assert.match(await status.textContent(), /search time ran out/i, 'resizing cannot restart an expired search');
  assert.match(await action.textContent(), /fish again/i);
  await press(action);
  assert.equal(await countdown.isHidden(), true, 'a fresh hole is uncommitted');
  await positionAway();
  await press(action);
  await countdown.waitFor();
  await expectSeconds(30);
  await advance(29000);
  await leave();
  assert.equal(await tray.isHidden(), true);
  await enter();
  assert.equal(await countdown.isHidden(), true);
  await positionAway();
  await press(action);
  await advance(1000);
  await expectSeconds(29);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkLateJig(browser) {
  const { enter, page, action, press, findFish, status, timing, errors } = await practicePage(browser);
  await enter();
  await findFish();
  await press(action); // Commit before suspending the monotonic clock.
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    Object.defineProperty(performance, 'now', { configurable: true, value: () => now() + 30000 });
  });
  await press(action, 'Enter');
  assert.match(await status.textContent(), /search time ran out/i);
  assert.equal(await timing.isHidden(), true);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkHeldJig(browser, mobile) {
  const { enter, page, tray, action, press, findFish, status, errors } = await practicePage(browser, { mobile });
  const countdown = tray.getByRole('timer');
  await enter();
  await findFish();
  await press(action); // First Jig starts the search deadline.
  await page.clock.fastForward(29999);
  const touch = mobile ? await page.context().newCDPSession(page) : null;
  if (touch) {
    const box = await action.boundingBox();
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
  } else {
    await action.focus();
    await page.keyboard.down('Space');
  }
  await page.clock.fastForward(1);
  assert.match(await action.textContent(), /fish again/i);
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await page.keyboard.up('Space');
  assert.match(await status.textContent(), /search time ran out/i, 'releasing Jig must leave the missed encounter in place');
  assert.match(await action.textContent(), /fish again/i);
  await press(action);
  assert.equal(await countdown.isHidden(), true, 'a new press starts a fresh uncommitted hole');
  await findFish();
  assert.match(await action.textContent(), /jig/i);
  assert.deepEqual(errors, []);
  await page.close();
}

// The legacy six-encounter outing still exists in Ranked. Exercise that
// contract through an entirely local fixture; no live ranking API is used.
async function checkRankedSixFish(browser, mobile) {
  const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
  const token = 'a'.repeat(43);
  const seed = [.05, .35, .55, .98, .05, .35].flatMap(species => [species, .2, .5, .4, .1]);
  let run, draw = 0;
  const { enter, page, tray, action, button, status, press, tick, findFish, errors } = await practicePage(browser, {
    mobile,
    async configure(page) {
      await page.route(url, async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace('<head>', '<head><meta name="fishing-api" content="/ranked-fixture">');
        await route.fulfill({ response, body });
      });
      await page.route('**/ranked-fixture', async route => {
        const { action, version, ...move } = route.request().postDataJSON();
        const now = await page.evaluate(() => Date.now()) + 2 * 60 * 60 * 1000;
        if (action === 'start') {
          draw = 0;
          run = start(now, () => seed[draw++ % seed.length]);
        } else {
          assert.equal(route.request().headers().authorization, 'Bearer ' + token);
          assert.equal(version, run.version);
          apply(run, { action, ...move }, now);
        }
        return route.fulfill({ json: { token, state: publicRun(run), serverNow: now } });
      });
    },
  });
  await enter('Ranked');
  const countdown = tray.getByRole('timer');
  const target = page.locator('.fishing-target');
  const score = tray.locator('[data-score]');
  assert.match(await countdown.textContent(), /30s/);
  await page.clock.fastForward(10000);
  assert.match(await countdown.textContent(), /20s/);
  await findFish();
  await press(button('Spoon'));
  await press(action);
  await tray.getByText(/different lure/i).waitFor();
  assert.match(await countdown.textContent(), /20s/);
  await page.clock.fastForward(20000);
  await status.filter({ hasText: /fish swam away/i }).waitFor();
  assert.equal(await countdown.isHidden(), true);
  assert.match(await score.textContent(), /0 pts.*1\/6/);
  if (!mobile) {
    assert.match(await target.getAttribute('class'), /is-escaping/);
    await tick(750);
  }
  assert.equal(await target.count(), 0);
  await page.setViewportSize({ width: mobile ? 330 : 1100, height: 720 });
  await tick(100);
  assert.equal(await target.count(), 0, 'resizing must not restore an expired fish');
  assert.match(await status.textContent(), /fish swam away/i);
  for (const seconds of [30, 25, 20, 30, 30]) {
    await press(action);
    await countdown.waitFor();
    assert.match(await countdown.textContent(), new RegExp(`\\b${seconds}\\s*s\\b`));
    await page.clock.fastForward(seconds * 1000);
    await status.filter({ hasText: /fish swam away/i }).waitFor();
  }
  assert.match(await status.textContent(), /outing complete/i);
  assert.match(await score.textContent(), /0 pts.*6\/6/);
  assert.match(await action.textContent(), /fish again/i);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkRankedDelay(browser) {
  const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
  const token = 'a'.repeat(43);
  const actions = [];
  let run, holdResponse, releaseResponse;
  const responseHeld = new Promise(resolve => { holdResponse = resolve; });
  const release = new Promise(resolve => { releaseResponse = resolve; });
  const { enter, page, tray, action, press, tick, findFish, errors } = await practicePage(browser, {
    async configure(page) {
      await page.route(url, async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace('<head>', '<head><meta name="fishing-api" content="/ranked-fixture">');
        await route.fulfill({ response, body });
      });
      await page.route('**/ranked-fixture', async route => {
        const { action, version, ...move } = route.request().postDataJSON();
        const now = (await page.evaluate(() => Date.now())) + 2 * 60 * 60 * 1000;
        actions.push(action);
        if (action === 'start') {
          run = start(now, () => 0);
          return route.fulfill({ json: { token, state: publicRun(run), serverNow: now } });
        }
        assert.equal(route.request().headers().authorization, 'Bearer ' + token);
        assert.equal(version, run.version);
        const state = apply(run, { action, ...move }, now);
        if (action === 'jig') {
          holdResponse();
          await release;
        }
        return route.fulfill({ json: { state, serverNow: now } });
      });
    },
  });

  await enter('Ranked');
  await tray.getByText(/Ranked/).waitFor();
  await findFish();
  await tick(10000);
  await press(tray.locator('[data-lure="spoon"]'), 'Enter');
  await press(action, 'Enter');
  await responseHeld;
  await tick(3000);
  const countdown = tray.getByRole('timer');
  assert.match(await countdown.textContent(), /17s/);
  releaseResponse();
  await tray.getByText(/different lure/).waitFor();
  assert.match(await countdown.textContent(), /17s/, 'the delayed ranked response cannot add time');
  await tick(16999);
  assert.deepEqual(actions, ['start', 'jig']);
  await tick(1);
  await tray.getByText(/fish swam away/i).waitFor();
  assert.deepEqual(actions, ['start', 'jig', 'expire']);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkExpiredOuting(browser) {
  const { enter, page, tray, action, press, status, findFish, errors } = await practicePage(browser);
  await enter();
  await page.clock.fastForward(20 * 60 * 1000);
  assert.match(await status.textContent(), /outing expired/i);
  assert.match(await action.textContent(), /fish again/i);
  assert.equal(await tray.getByRole('timer').isHidden(), true);
  assert.equal(await page.locator('.fishing-target').count(), 0);
  await press(action, 'Enter');
  assert.equal(await tray.getByRole('timer').isHidden(), true, 'fresh Practice stays uncommitted');
  await findFish();
  await press(action);
  await tray.getByRole('timer').waitFor();
  assert.match(await tray.getByRole('timer').textContent(), /30s/);
  assert.deepEqual(errors, []);
  await page.close();
}

const checks = [
  ['desktop countdown and escape', browser => checkOuting(browser, false)],
  ['phone countdown and reduced-motion escape', browser => checkOuting(browser, true)],
  ['Ranked six-fish escape, desktop', browser => checkRankedSixFish(browser, false)],
  ['Ranked six-fish escape, phone reduced motion', browser => checkRankedSixFish(browser, true)],
  ['late Jig before the timer callback', checkLateJig],
  ['held Space release at expiry', browser => checkHeldJig(browser, false)],
  ['held touch release at expiry', browser => checkHeldJig(browser, true)],
  ['delayed ranked response preserves the deadline', checkRankedDelay],
  ['return after the entire outing expires', checkExpiredOuting],
];
await withBrowser(async browser => {
  // Each scenario boots a fresh game; serial runs avoid starving the loader.
  const results = [];
  for (const [, check] of checks) {
    try { await check(browser); results.push({ status: 'fulfilled' }); }
    catch (reason) { results.push({ status: 'rejected', reason }); }
  }
  for (const [i, result] of results.entries()) {
    if (result.status === 'fulfilled') console.log(`PASS: ${checks[i][0]}`);
    else console.error(`FAIL: ${checks[i][0]}`, result.reason);
  }
  if (results.some(result => result.status === 'rejected')) process.exitCode = 1;
});
