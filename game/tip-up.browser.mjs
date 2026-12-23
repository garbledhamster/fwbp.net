import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

async function equipHotDog(page) {
  await page.evaluate(async () => {
    const { applyProfile } = await import('./game/profile.mjs');
    const credit = await applyProfile({ type: 'award', key: 'bait:0', outcome: 'landed', catch: { points: 100 } });
    const bought = await applyProfile({ type: 'buy', id: 'live-minnow', revision: credit.profile.revision });
    const equipped = await applyProfile({ type: 'equip', id: 'live-minnow', revision: bought.profile.revision });
    if (equipped.status !== 'equipped') throw Error('Could not equip Hot dog');
  });
}

await withBrowser(async browser => {
  for (const [width, height, mobile, reduced, bait] of process.env.FISHING_RECOVERY_ONLY ? [] : [
    [1200, 760, false, false, 'Hot dog'],
    [320, 640, true, true, 'Hot dog'],
    [720, 320, true, false, 'Hot dog'],
  ]) {
    const { page, press, enter, tick, errors } = await practicePage(browser, {
      viewport: { width, height }, mobile,
      configure: page => page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' }),
    });
    const shot = async name => {
      if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({
        path: process.env.FISHING_EVIDENCE_DIR + '/tip-' + width + '-' + name + '.png',
      });
    };
    const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
    const button = page.locator('[data-tip-up]');
    const panel = page.locator('.tip-panel[open]');
    const choose = name => press(panel.getByRole('button', { name, exact: true }), 'Enter');
    const stage = name => page.locator('.tip-panel[open][data-step="' + name + '"]').waitFor();
    page.setDefaultTimeout(10000);
    try {
      await equipHotDog(page);
      await enter('Campaign', 'A3');
      await page.evaluate(() => { window.__tipCatchEvents = 0; document.addEventListener('fishing:catch-saved', () => window.__tipCatchEvents++); });
      await press(page.locator('button[data-lure="hotdog"]'), 'Enter');
      assert.match(await page.locator('[data-rig-art]').getAttribute('href'), /hotdog\.webp$/);
      assert.equal(await page.locator('.fishing-bobber use[href$="#hotdog"]').count(), 0);
      await shot('controls');
      await press(button, 'Enter');
      assert.equal(await page.locator('.fishing-drill[open]').count(), 0);
      await stage('bait');
      assert.equal(await panel.locator('.tip-lake image[href$="hole.webp"]').count(), 1);
      assert.doesNotMatch(await panel.locator('.tip-station').evaluate(el => getComputedStyle(el).backgroundImage), /\/angler\.webp/);
      await shot('bait');
      assert.equal(await panel.locator('.tip-controls img').evaluate(img => img.complete && img.naturalWidth > 0), true);
      await choose('Back to fishing');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await press(button, 'Enter');
      await stage('bait');
      assert.deepEqual(await panel.locator('.tip-controls button').allTextContents(), ['Hot dog']);
      await choose(bait);
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await tick(300);
      const armed = await profile();
      assert.equal(armed.day.tipHole, undefined);
      assert.equal(await page.locator('button[data-lure="minnow"]:visible').count(), 0);
      assert.equal(await page.locator('button[data-lure="hotdog"]:visible').count(), 1);
      assert.equal(await page.locator('button[data-lure="hotdog"]').isDisabled(), true);
      assert.equal(armed.day.attempts?.length ?? 0, 0);
      assert.equal(await page.locator('.fishing-line').evaluate(el => getComputedStyle(el).visibility), 'hidden');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('j');
      const competing = await page.evaluate(async () => (await import('./game/profile.mjs')).applyProfile({ type: 'commit-attempt', dayId: (await (await import('./game/profile.mjs')).loadProfile()).day.id, key: 'competing-tab:0', index: 0 }));
      assert.equal(competing.status, 'tip-busy');
      await press(button, 'Enter');
      await stage('waiting');
      await choose('Pick up tip-up');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      assert.equal((await profile()).day.tipUp, undefined);
      assert.equal(await page.locator('button[data-lure="hotdog"]').isEnabled(), true);
      await press(button, 'Enter');
      await choose('Hot dog');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await press(button, 'Enter');
      await stage('waiting');
      await tick(12500);
      await choose('Back to fishing');
      await tick(300);
      assert.equal(await button.locator('span').textContent(), 'Set · A3', 'the paused outing never trips the flag');
      await tick(12000);
      await page.locator('[data-tip-up][data-flag-up]').waitFor();
      await page.getByText(/Flag up!.*pull/i).first().waitFor();
      await shot('flag');
      await press(button, 'Enter');
      await stage('flag');
      await choose('Pull the line');
      await stage('pull');
      for (let i = 0; i < 3; i++) await choose('Pull line');
      await shot('pull');
      assert.equal((await profile()).day.attempts?.length ?? 0, 0);
      await choose('Pull line');
      await stage('landed');
      assert.ok(await panel.locator('.tip-catch img').evaluate(img => img.complete && img.naturalWidth > 0));
      await shot('landed');
      const saved = await profile();
      assert.equal(saved.day.attempts.length, 1);
      assert.equal(saved.day.catchKeys.length, 1);
      assert.equal(saved.day.tipUp, undefined);
      const points = saved.landedFish[saved.day.catchKeys[0]].points;
      assert.match(await page.locator('[data-run-progress]').innerText(), new RegExp(`${points} pts.*2/6`), 'saved catch updates the visible outing score and attempt');
      assert.equal(await button.locator('span').innerText(), 'Tip-up', 'saved catch clears the raised flag label while the receipt is open');
      assert.equal(await button.getAttribute('data-flag-up'), null);
      assert.equal(await button.getAttribute('title'), 'Set a tip-up in this hole');
      assert.equal(await page.locator('.tip-on-ice').isVisible(), false, 'the retrieved tip-up leaves the ice');
      assert.doesNotMatch(await page.locator('.fishing-status').innerText(), /flag up/i);
      assert.equal(await page.evaluate(() => window.__tipCatchEvents), 1);
      assert.equal(await panel.getByRole('button', { name: 'Keep fishing' }).evaluate(el => el === document.activeElement), true);
      const suspendedTime = await page.locator('[data-outing-time]').innerText();
      await tick(1000);
      assert.equal(await page.locator('[data-outing-time]').innerText(), suspendedTime, 'receipt continues to suspend the outing clock');
      assert.deepEqual(saved.day.rosters, armed.day.rosters);
      assert.equal(saved.landedFish[saved.day.catchKeys[0]].tipBait, 'hotdog');
      if (mobile) await page.keyboard.press('Escape');
      else await choose('Keep fishing');
      await panel.waitFor({state:'detached'});
      assert.equal(await button.evaluate(el => el === document.activeElement), true, 'closing returns focus to tip-up');
      await tick(300);
      const notice = page.locator('.fishing-announcement[role="status"]');
      assert.equal(await notice.textContent(), '', 'the handled flag announcement clears');
      await press(button, 'Enter');
      await stage('bait');
      await choose('Hot dog');
      await page.locator('.tip-panel').waitFor({ state: 'detached' });
      await tick(12500);
      await page.locator('[data-tip-up][data-flag-up]').waitFor();
      assert.match(await notice.textContent(), /Flag up at A3/, 'a later flag is announced again');
      await press(button, 'Enter');
      await choose('Pull the line');
      for (let i = 0; i < 4; i++) await choose('Pull line');
      await stage('landed');
      const twice = await profile();
      assert.equal(twice.day.attempts.length, 2);
      assert.equal(twice.day.catchKeys.length, 2);
      const total = twice.day.catchKeys.reduce((sum, key) => sum + twice.landedFish[key].points, 0);
      assert.match(await page.locator('[data-run-progress]').innerText(), new RegExp(`${total} pts.*3/6`));
      assert.equal(await button.locator('span').innerText(), 'Tip-up');
      assert.equal(await button.getAttribute('data-flag-up'), null);
      assert.equal(await page.locator('.tip-on-ice').isVisible(), false);
      assert.equal(twice.coins, saved.coins, 'the receipt does not collect pending coins');
      assert.equal(await page.evaluate(() => window.__tipCatchEvents), 2);
      await shot('repeat-landed');
      assert.deepEqual(errors, []);
      console.log('PASS', width, height, bait, 'shared hole, pause, flag, pull, save and reuse');
    } catch (e) {
      console.log(width, errors, await panel.allTextContents());
      await shot('failure');
      throw e;
    } finally { await page.close(); }
  }
});

// Start with five spent attempts to check the last saved tip-up without
// replaying five unrelated rod interactions.
await withBrowser(async browser => {
  const q = await practicePage(browser);
  const {page, press, enter, tick} = q;
  try {
    await equipHotDog(page); await enter('Campaign', 'A3');
    await page.evaluate(async () => {
      const {applyProfile, loadProfile} = await import('./game/profile.mjs');
      const dayId = (await loadProfile()).day.id;
      for (let index=0; index<5; index++) {
        const result = await applyProfile({type:'commit-attempt', dayId, index, key:`prior:${index}`});
        if (result.status !== 'attempt-committed') throw Error(result.status);
      }
    });
    await page.reload({waitUntil:'domcontentloaded'}); await enter('Campaign', 'A3');
    const button=page.locator('[data-tip-up]'), panel=page.locator('.tip-panel[open]');
    const choose=name=>press(panel.getByRole('button',{name,exact:true}),'Enter');
    await press(button,'Enter');await choose('Hot dog');await panel.waitFor({state:'detached'});
    await tick(12500);await page.locator('[data-tip-up][data-flag-up]').waitFor();
    await press(button,'Enter');await choose('Pull the line');for(let i=0;i<4;i++)await choose('Pull line');
    await panel.filter({has:page.getByRole('button',{name:'Continue',exact:true})}).waitFor();
    await panel.getByText(/Outing complete\. Continue to Day Recap\./).waitFor();
    const saved=await page.evaluate(async()=>(await import('./game/profile.mjs')).loadProfile());
    assert.equal(saved.day.attempts.length,6);
    assert.equal(saved.day.catchKeys.length,1);
    assert.match(await page.locator('[data-run-progress]').innerText(), /6\/6/);
    assert.equal(await button.isVisible(),false);
    assert.equal(await page.locator('.tip-on-ice').isVisible(),false);
    assert.equal(await page.locator('.fishing-rack').isVisible(),false, 'finished outing hides obsolete tackle controls');
    assert.equal(await page.locator('[data-outing-time]').isVisible(),false, 'finished outing hides its clock');
    assert.equal(await page.getByRole('dialog',{name:'Day Recap'}).count(),0,'recap does not open underneath the receipt');
    assert.equal(await panel.getByRole('button',{name:'Continue',exact:true}).evaluate(el => el === document.activeElement),true);
    if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({path:process.env.FISHING_EVIDENCE_DIR+'/tip-sixth-receipt.png'});
    await choose('Continue');
    await q.action.filter({hasText:/Day Recap/i}).waitFor();
    assert.equal(await q.action.evaluate(el => el === document.activeElement), true);
    if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({path:process.env.FISHING_EVIDENCE_DIR+'/tip-sixth-focused.png'});
    await press(q.action,'Enter');
    await page.getByRole('dialog',{name:'Pack your gear'}).or(page.getByRole('dialog',{name:'Day Recap'})).first().waitFor();
    const after=await page.evaluate(async()=>(await import('./game/profile.mjs')).loadProfile());
    assert.deepEqual(after.landedFish,saved.landedFish);
    assert.deepEqual(after.awards,saved.awards);
    assert.equal(after.coins,saved.coins);
    assert.deepEqual(q.errors,[]); console.log('PASS sixth tip-up holds recap until receipt closes');
  } finally {await page.close();}
});

// A saved flag must survive reload, an aborted local transaction must remain
// retryable, and a stale landing command must not spend or award twice.
await withBrowser(async browser => {
  const context = await browser.newContext({ viewport: { width: 1200, height: 720 } });
  const sharedBrowser = { newPage: () => context.newPage() };
  const q = await practicePage(sharedBrowser);
  const { page, press, enter, tick, errors } = q;
  let second;
  const profile = () => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());
  const tipButton = page.locator('[data-tip-up]');
  const panel = page.locator('.tip-panel[open]');
  const choose = name => press(panel.getByRole('button', { name, exact: true }), 'Enter');
  const stage = name => page.locator(`.tip-panel[open][data-step="${name}"]`).waitFor();
  const reenter = async () => {
    const reloadStarted = Date.now();
    try {
      await page.reload({ waitUntil: 'load', timeout: 15000 });
    } finally {
      const reloadMs = Date.now() - reloadStarted;
      console.log(`Recovery reload: ${reloadMs} ms${reloadMs > 5000 ? ' (above 5000 ms)' : ''}`);
    }
    await enter('Campaign', 'A3');
  };
  try {
    await equipHotDog(page);
    await enter('Campaign', 'A3');
    const initial = await profile();
    await press(tipButton, 'Enter');
    await stage('bait');
    await choose('Hot dog');
    await page.locator('.tip-panel').waitFor({ state: 'detached' });
    const armed = await profile();
    assert.equal(armed.day.tipUp.bait, 'hotdog');
    assert.equal(armed.day.attempts?.length ?? 0, 0);
    await reenter();
    const restored = await profile();
    assert.deepEqual(restored.day.tipUp, armed.day.tipUp);
    assert.deepEqual(restored.day.rosters, initial.day.rosters);
    assert.equal(await page.locator('.fishing-line').evaluate(el => getComputedStyle(el).visibility), 'hidden');
    console.log('PASS armed flag and rod roster survive reload');
    await tick(13000);
    await page.locator('[data-tip-up][data-flag-up]').waitFor();
    await page.waitForFunction(async () => {
      const p = await (await import('./game/profile.mjs')).loadProfile();
      return p.elapsedMs >= p.day.tipUp.flagAt;
    });
    await reenter();
    await page.locator('[data-tip-up][data-flag-up]').waitFor();
    const flagged = await profile();
    assert.equal(flagged.day.tipUp.id, armed.day.tipUp.id);
    console.log('PASS raised flag survives reload');
    // Another tab sees the same saved flag and starts pulling before this tab
    // finishes. Its stale final pull must not award a second catch.
    second = await practicePage(sharedBrowser);
    await second.enter('Campaign', 'A3');
    const otherPanel = second.page.locator('.tip-panel[open]');
    const otherChoose = name => second.press(otherPanel.getByRole('button', { name, exact: true }), 'Enter');
    await second.press(second.page.locator('[data-tip-up]'), 'Enter');
    await otherPanel.locator('button').filter({ hasText: 'Pull the line' }).waitFor();
    await otherChoose('Pull the line');
    for (let i = 0; i < 3; i++) await otherChoose('Pull line');
    await press(tipButton, 'Enter');
    await stage('flag');
    await choose('Pull the line');
    await stage('pull');
    for (let i = 0; i < 3; i++) await choose('Pull line');
    // Abort precisely the landing write, leaving all earlier IDB transactions real.
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value, ...args) {
        if (value.day?.catchKeys?.length && !value.day?.tipUp && !window.__tipSaveAborted) {
          window.__tipSaveAborted = true;
          throw new DOMException('Simulated interrupted landing', 'AbortError');
        }
        return original.call(this, value, ...args);
      };
    });
    await choose('Pull line');
    await panel.getByText('Couldn’t save. Try again or return to fishing.', { exact: true }).waitFor();
    const failed = await profile();
    assert.equal(failed.day.tipUp.id, armed.day.tipUp.id);
    assert.equal(failed.day.attempts?.length ?? 0, 0);
    assert.equal(failed.day.catchKeys?.length ?? 0, 0);
    assert.equal(await tipButton.locator('span').innerText(), 'Flag up!');
    assert.notEqual(await tipButton.getAttribute('data-flag-up'), null);
    assert.match(await page.locator('[data-run-progress]').innerText(), /0 pts.*1\/6/);
    console.log('PASS interrupted landing leaves flag and attempt intact');
    await reenter();
    await page.locator('[data-tip-up][data-flag-up]').waitFor();
    assert.equal((await profile()).day.tipUp.id, armed.day.tipUp.id);
    await press(tipButton, 'Enter');
    await stage('flag');
    await choose('Pull the line');
    for (let i = 0; i < 4; i++) await choose('Pull line');
    await stage('landed');
    const saved = await profile();
    assert.equal(saved.day.attempts.length, 1);
    assert.equal(saved.day.catchKeys.length, 1);
    assert.equal(saved.day.tipUp, undefined);
    assert.equal(await tipButton.locator('span').innerText(), 'Tip-up');
    assert.equal(await tipButton.getAttribute('data-flag-up'), null);
    assert.match(await page.locator('[data-run-progress]').innerText(), new RegExp(`${saved.landedFish[saved.day.catchKeys[0]].points} pts.*2/6`));
    assert.deepEqual(saved.day.rosters, initial.day.rosters);
    assert.equal(saved.landedFish[saved.day.catchKeys[0]].tipBait, 'hotdog');
    await otherChoose('Pull line');
    await otherPanel.getByText('The saved day changed. Reopen Campaign before trying again.', { exact: true }).waitFor();
    console.log('PASS stale second tab receives recovery guidance');
    assert.deepEqual(second.errors, []);
    const stale = await page.evaluate(async ({ armed, flagged }) => {
      const { applyProfile } = await import('./game/profile.mjs');
      return applyProfile({ type: 'land-tip', id: armed.day.tipUp.id, bait: 'hotdog',
        dayId: armed.day.id, saveEpoch: armed.saveEpoch, elapsedMs: flagged.elapsedMs,
        cellId: armed.day.tipUp.cellId, index: 0 });
    }, { armed, flagged });
    assert.notEqual(stale.status, 'awarded');
    const after = await profile();
    assert.deepEqual(after.day.attempts, saved.day.attempts);
    assert.deepEqual(after.day.catchKeys, saved.day.catchKeys);
    assert.deepEqual(after.day.rosters, initial.day.rosters);
    assert.deepEqual(errors, []);
    console.log(`PASS retry saves once; stale command rejected (${stale.status})`);
  } catch (error) {
    console.log('RECOVERY FAILURE', await panel.allTextContents(), errors);
    throw error;
  } finally { await context.close(); }
});
