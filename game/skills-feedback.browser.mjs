import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

const savedProfile = page => page.evaluate(async () => (await import('./game/profile.mjs')).loadProfile());

await withBrowser(async browser => {
  for (const viewport of [{width:1200,height:720}, {width:320,height:568}, {width:720,height:320}]) {
  const qa = await practicePage(browser, { viewport });
  const { page, press, tick, tray, findFish, waitForBite, reelToHole, closeDialog } = qa;
  const reefId = await page.evaluate(async () => {
    Math.random = () => .05;
    const { applyProfile } = await import('./game/profile.mjs');
    const prior = await applyProfile({ type: 'award', key: 'rank-fixture:0', outcome: 'landed', catch: { points: 400 } });
    if (prior.status !== 'awarded') throw Error(`Rank fixture: ${prior.status}`);
    // This test exercises rank persistence, not permit checkout. Own the free
    // permit before entry so a closing shop cannot race the A2 inspector.
    const { loadProfile } = await import('./game/profile.mjs');
    const profile = await loadProfile();
    const permit = await applyProfile({ type: 'buy', id: 'starter-license', revision: profile.revision });
    if (permit.status !== 'bought') throw Error(`Permit fixture: ${permit.status}`);
    const started = await applyProfile({ type: 'begin-day' });
    if (started.status !== 'day-started') throw Error(`Day fixture: ${started.status}`);
    const { campaignDayAnglers } = await import('./game/profile.mjs');
    const occupied = new Set(campaignDayAnglers(started.profile.day).map(a => a.cellId));
    const available = ['A2', 'B1', 'D1', 'D4', 'C5'].find(id => !occupied.has(id));
    if (!available) throw Error('No unoccupied deep reef');
    return available;
  });
  await qa.openGame();
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  await press(picker.getByRole('button', { name: 'Angler Skills', exact: true }));
  const skills = page.getByRole('dialog', { name: 'Angler Skills' });
  const add = skills.getByRole('button', { name: 'Add one rank to Hook timing' });
  await add.waitFor();
  const bank = skills.locator('[data-skill-bank]');
  const available = Number((await bank.textContent()).match(/(\d+) practice points? available/)[1]);
  assert.equal(available, 1);
  const beforeAbort=await savedProfile(page);
  await page.evaluate(()=>{
    const write=IDBObjectStore.prototype.put;
    window.abortedWrites=0;
    IDBObjectStore.prototype.put=function(...args){
      IDBObjectStore.prototype.put=write;
      window.abortedWrites++;
      const queued=write.apply(this,args);
      this.transaction.abort();
      return queued
    };
  });
  await press(add);
  const failure=skills.getByText('Couldn’t save your skills. Try again.',{exact:true});
  await failure.waitFor({timeout:4000});
  const assertUnobscured = async locator => {
    const result = await locator.evaluate(el => {
      const r = el.getBoundingClientRect();
      const hits = [0.1, 0.5, 0.9].flatMap(y => [0.15, 0.5, 0.85].map(x => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
      return { inView: r.top >= 0 && r.bottom <= innerHeight, hits: hits.map(hit => hit === el || el.contains(hit)) };
    });
    assert.ok(result.inView && result.hits.every(Boolean), `Feedback must be visible and unobscured: ${JSON.stringify(result)}`);
  };
  await assertUnobscured(failure);
  await assertUnobscured(add);
  assert.equal(await page.evaluate(()=>window.abortedWrites),1);
  assert.equal(await add.isEnabled(),true);
  assert.equal(await add.evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(await savedProfile(page),beforeAbort);
  assert.match(await bank.textContent(),/1 practice point available/);
  console.log('failed once, retry available, profile unchanged, focus on Hook timing');
  console.log('VIEW',await failure.evaluate(el=>{let b=el.getBoundingClientRect(), d=el.closest('dialog'),r=d.getBoundingClientRect();return {b:b.toJSON(),text:el.innerText,visible:el.checkVisibility(),dialog:r.toJSON(),top:d.scrollTop,scroll:d.scrollHeight,hit:document.elementFromPoint(b.x+20,b.y+b.height/2)?.outerHTML.slice(0,90)}}));
  if (process.env.FISHING_EVIDENCE_DIR) await page.screenshot({path:process.env.FISHING_EVIDENCE_DIR+`/retry-${viewport.width}x${viewport.height}.png`});
  await page.keyboard.press('Enter');
  await skills.getByText('Rank added.', { exact: true }).waitFor();
  await assertUnobscured(skills.getByText('Rank added.', { exact: true }));
  const reset = skills.getByRole('button', { name: 'Reset points for free' });
  await reset.focus();
  await assertUnobscured(reset);
  await page.evaluate(() => { const write=IDBObjectStore.prototype.put; IDBObjectStore.prototype.put=function(...args) { IDBObjectStore.prototype.put=write; const queued=write.apply(this,args); this.transaction.abort(); return queued; }; });
  const beforeReset = await savedProfile(page);
  await page.keyboard.press('Enter');
  await failure.waitFor();
  await assertUnobscured(failure);
  assert.deepEqual(await savedProfile(page), beforeReset);
  assert.equal(await reset.evaluate(el=>document.activeElement===el), true);
  await page.keyboard.press('Enter');
  const resetSuccess = skills.getByText('Points returned. Choose a new path.', { exact: true });
  await resetSuccess.waitFor();
  await assertUnobscured(resetSuccess);
  await add.focus();
  await assertUnobscured(add);
  await assertUnobscured(resetSuccess);
  await page.keyboard.press('Enter');
  await skills.getByText('Rank added.', { exact: true }).waitFor();
  assert.match(await bank.textContent(), new RegExp(`${available - 1} practice points available`));
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });

  const reloaded = await savedProfile(page);
  assert.deepEqual(reloaded.catchLocations, beforeAbort.catchLocations);
  assert.deepEqual(reloaded.day, beforeAbort.day);
  assert.equal(reloaded.angler.ranks.hook, 1);
  await qa.openGame();
  await press(picker.getByRole('button', { name: 'Angler Skills', exact: true }));
  await skills.getByText('Rank 1 / 3', { exact: true }).waitFor();
  assert.match(await bank.textContent(), new RegExp(`${available - 1} practice points available`));
  await closeDialog(skills, skills.getByRole('button', { name: 'Back', exact: true }));
  assert.deepEqual(qa.errors, []);
  console.log(`PASS ${viewport.width}x${viewport.height}: rank and reset failure, keyboard retry, feedback and focus, reload`);
  await page.close();
  }
});
