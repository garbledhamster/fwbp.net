import assert from 'node:assert/strict';
import { packStarterGear, practicePage, withBrowser } from './browser-qa.mjs';

const command = (page, input) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs');
  return input ? applyProfile(input) : loadProfile();
}, input);

async function seedCatch(page, day, cellId, index, fish, quality) {
  return command(page, {
    type: 'award', key: `recap-test:${index}`, mode: 'campaign', outcome: 'landed',
    dayId: day.id, cellId, fishKey: fish.key, speciesId: fish.speciesId,
    catch: {
      speciesId: fish.speciesId, length: 9.5, age: 4, offense: 8, quality, points: 10, grade: 'Standard',
      line: { id: 'starter-line', name: 'Starter line' }, hook: { id: 'starter-hook', name: 'Standard hooks' },
    },
  });
}

await withBrowser(async browser => {
  for (const viewport of [{ width: 1200, height: 760 }, { width: 320, height: 720 }, { width: 720, height: 320 }]) {
    const mobile = viewport.width < 800;
    const context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' });
    const { page, press, openGame, errors, tick } = await practicePage(context, { viewport, mobile });
    const openCampaign = async () => {
      await openGame();
      await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    };
    const map = page.getByRole('dialog', { name: /Campaign.*Mille Lacs/ });
    const recap = page.getByRole('dialog', { name: 'Day Recap' });
    const permit = await command(page, { type: 'begin-day' });
    await command(page, { type: 'buy', id: 'starter-license', revision: permit.profile.revision });
    const day = (await command(page)).day;
    const holes = await page.evaluate(async dayId => {
      const { applyProfile } = await import('./game/profile.mjs');
      const random = Math.random;
      const draws = [.05, .2, .5, .4, .1, .72, .2, .5, .4, .1, .41, .2, .5, .4, .1];
      Math.random = () => draws.shift() ?? .05;
      try { return await applyProfile({ type: 'open-hole', dayId, cellId: 'A3' }); }
      finally { Math.random = random; }
    }, day.id);
    const roster = holes.profile.day.rosters.A3;
    assert.equal(roster[0].speciesId, roster[1].speciesId, 'both specimens are for the same species reward');
    const first = await seedCatch(page, day, 'A3', 0, roster[0], 1);
    const second = await seedCatch(page, day, 'A3', 1, roster[1], 2);
    assert.equal(first.status, 'awarded');
    assert.equal(second.status, 'awarded');
    const total = first.pendingCoins + second.pendingCoins;
    await openGame();
    if (process.env.FISHING_SCREENSHOTS) await page.screenshot({
      path: `${process.env.FISHING_SCREENSHOTS}/outings-${viewport.width}.png`,
    });
    await press(page.getByRole('button', { name: 'Campaign', exact: true }), 'Enter');
    await press(map.getByRole('button', { name: 'End day' }), 'Enter');
    await packStarterGear(page, press);
    await recap.waitFor();
    await recap.getByText('Catch coins earned', { exact: true }).waitFor();
    await recap.getByText('Campaign XP', { exact: true }).waitFor();
    assert.equal((await command(page)).day, undefined);
    assert.equal((await command(page)).bestDayCoins, total);
    if (!mobile) {
      assert.match(await recap.locator('[data-recap-total]').textContent(), /^0 coins$/);
      await tick(300);
      const halfway = parseInt(await recap.locator('[data-recap-total]').textContent(), 10);
      assert.ok(halfway > 0 && halfway < total);
      await tick(900);
    }
    assert.equal(await recap.locator('[data-recap-total]').textContent(), `${total} coins`);
    assert.equal(await recap.locator('[data-recap-best]').textContent(), `${total} coins`);
    assert.equal(await recap.locator('[data-recap-points]').textContent(), '2');
    assert.equal(await recap.locator('[data-recap-catch]').count(), 2);
    assert.equal(await recap.locator('[data-recap-details]').getByText('9.5 in').count(), 1);
    assert.equal(await recap.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await recap.getByRole('region', { name: 'Today’s fish rewards' }).waitFor();
    const art = recap.locator('[data-recap-art]');
    const decoded = await art.locator('image').evaluate(async artwork => {
      const image = new Image();
      image.src = artwork.href.baseVal;
      await image.decode();
      return image.naturalWidth;
    });
    assert.ok(decoded > 0, 'the selected catch portrait is available');
    const portrait = await art.boundingBox();
    const details = await recap.locator('[data-recap-details]').boundingBox();
    assert.ok(portrait && details);
    if (viewport.width > 600 && viewport.height <= 460) {
      const claim = await recap.locator('[data-recap-claim]').boundingBox();
      const body = await recap.locator('.recap-body').boundingBox();
      assert.ok(portrait.x + portrait.width <= details.x, 'compact landscape places portrait beside details');
      assert.ok(claim.y >= body.y && claim.y + claim.height <= body.y + body.height, 'collect is visible without scrolling');
    } else {
      assert.ok(portrait.y + portrait.height <= details.y, 'fish portrait sits above its details');
    }

    const evidence = process.env.FISHING_SCREENSHOTS;
    if (evidence) await page.screenshot({ path: `${evidence}/day-recap-${viewport.width}.png` });
    const claim = recap.locator('[data-recap-claim]');
    await press(claim, 'Enter');
    await recap.locator('[data-recap-status]').filter({ hasText: 'collected' }).waitFor();
    assert.equal((await command(page)).coins, first.pendingCoins);
    assert.equal(await claim.isDisabled(), true);
    assert.equal((await command(page, { type: 'collect-catch', key: 'recap-test:0' })).status, 'nothing-to-claim');
    // A My Lake claim made elsewhere settles the individual recap entry too.
    const rival = await page.context().newPage();
    await rival.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await rival.evaluate(async speciesId => {
      const { openYourLake } = await import('./game/collection.mjs?v=first-fish');
      openYourLake({ initialSpecies: speciesId });
    }, roster[1].speciesId);
    const lake = rival.getByRole('dialog', { name: 'My Lake', exact: true });
    const remaining = (await command(rival)).fishRewards[roster[1].speciesId].coins;
    assert.equal(remaining, second.pendingCoins, 'the species total now excludes only the first receipt');
    await lake.getByText(`${remaining} coins to collect`, { exact: true }).waitFor();
    await lake.getByRole('button', { name: 'Collect Reward', exact: true }).click();
    await lake.getByText(`${remaining} coins collected.`, { exact: true }).waitFor();
    assert.equal((await command(page, { type: 'collect-catch', key: 'recap-test:1' })).status, 'nothing-to-claim');
    await rival.close();
    assert.equal((await command(page)).coins, total);

    await press(recap.getByRole('button', { name: 'Tackle Shop', exact: true }), 'Enter');
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    await shop.locator('[data-shop-balance]').filter({ hasText: `${total} coins` }).waitFor();
    const pictures = shop.locator('[data-shop-grid] .tackle-art');
    const itemIds = await page.evaluate(async () => (await import('./game/profile.mjs')).shopItems.map(item => item.id));
    for (const id of itemIds) {
      assert.equal(await shop.locator(`[data-shop-grid] [data-shop-select="${id}"] .tackle-art`).count(), 1);
    }
    await pictures.evaluateAll(images => Promise.all(images.map(image => image.decode())));
    if (evidence) await page.screenshot({ path: `${evidence}/tackle-shop-${viewport.width}.png` });
    await press(shop.getByRole('button', { name: 'Back to recap' }), 'Enter');
    await recap.waitFor();
    await recap.locator('[data-recap-catch]').nth(1).getByText('Collected').waitFor();
    await press(recap.locator('[data-recap-catch]').nth(1), 'Enter');
    assert.equal(await claim.isDisabled(), true);
    await press(recap.getByRole('button', { name: 'Angler Skills' }), 'Enter');
    const skills = page.getByRole('dialog', { name: 'Angler Skills' });
    await press(skills.getByRole('button', { name: /Add one rank/ }).first(), 'Enter');
    await skills.getByRole('status').filter({ hasText: 'Rank added' }).waitFor();
    await press(skills.getByRole('button', { name: 'Back to recap' }), 'Enter');
    await recap.locator('[data-recap-points]').filter({ hasText: '1' }).waitFor();

    await page.reload({ waitUntil: 'load' });
    await openCampaign();
    await recap.waitFor();
    await press(recap.getByRole('button', { name: 'Start next day' }), 'Enter');
    await map.waitFor();
    const { day: next } = await command(page);
    assert.notEqual(next.id, day.id);
    assert.deepEqual(next.opened, []);
    assert.ok(next.rare?.fishKey, 'a fresh rare opportunity is available on the next Campaign day');
    assert.equal(next.tentChoice, undefined);
    const selected = map.locator('[data-map-cell][aria-pressed="true"]');
    const spot = await selected.getAttribute('data-map-cell');
    const expected = await page.evaluate(async spot => {
      const { default: lake } = await import('./game/lake-map-data.mjs');
      const { campaignGoal, loadProfile } = await import('./game/profile.mjs');
      const goal = campaignGoal(await loadProfile());
      const { habitat, depthFt } = lake.cells.find(cell => cell.id === spot);
      return { habitat, depthFt, goalHabitat: goal.habitat };
    }, spot);
    assert.equal(expected.habitat, expected.goalHabitat);
    assert.equal(await selected.getAttribute('data-guest'), null);
    assert.equal(await map.locator('#map-hole-title').textContent(), `${spot} · ${expected.habitat}`);
    assert.equal(await map.locator('[data-selected-depth]').textContent(), `${expected.depthFt} ft`);
    await press(map.getByRole('button', { name: 'End day' }), 'Enter');
    await packStarterGear(page, press);
    await recap.getByText('No fish caught today.').waitFor();
    assert.equal(await recap.locator('[data-recap-best]').textContent(), `${total} coins`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
console.log('PASS: day recap, tally, rewards, shop, skills, reload, and next-day map on desktop and touch');
