import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_ART_EVIDENCE_DIR;

async function capture(page, name) {
  if (!evidence) return;
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: join(evidence, `${name}.png`), animations: 'disabled' });
}

async function inDialogViewport(dialog, target) {
  const frame = await dialog.boundingBox();
  const bounds = await target.boundingBox();
  // Chromium rounds a scroll container's maximum scroll offset to whole pixels.
  const edgeTolerance = .5;
  return Boolean(frame && bounds && bounds.width > 0 && bounds.height > 0 &&
    bounds.x >= frame.x - edgeTolerance && bounds.x + bounds.width <= frame.x + frame.width + edgeTolerance &&
    bounds.y >= frame.y - edgeTolerance && bounds.y + bounds.height <= frame.y + frame.height + edgeTolerance);
}


async function fillsViewport(page, locator, label) {
  const rect = await locator.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(rect && Math.abs(rect.x) <= 1 && Math.abs(rect.y) <= 1 &&
    Math.abs(rect.width - viewport.width) <= 1 && Math.abs(rect.height - viewport.height) <= 1,
    `${label} fills ${viewport.width}×${viewport.height}: ${JSON.stringify(rect)}`);
}

async function checkArt(dialog, file, { alt = '' } = {}) {
  const art = dialog.locator(`img[src$="/${file}"]:visible`);
  assert.equal(await art.count(), 1, `the open dialog must show ${file}`);
  const decoded = await art.evaluate(async (img, expectedAlt) => {
    await img.decode();
    return img.naturalWidth > 0 && img.alt === expectedAlt;
  }, alt);
  assert.ok(decoded, `${file} must decode as decorative art`);
  assert.ok(await inDialogViewport(dialog, art), `${file} must be fully visible when the dialog opens`);
}

await withBrowser(async browser => {
  for (const size of ['desktop', 'phone', 'landscape']) {
    const { page, openGame, press, selectTackle, closeDialog, errors, tick } = await practicePage(browser, {
      mobile: size !== 'desktop',
      viewport: size === 'landscape' ? { width: 720, height: 320 } : undefined,
    });

    page.setDefaultTimeout(20000);
    const title = page.getByRole('dialog', { name: 'Ice Fishing with Bryan' });
    await page.locator('.fishing-title').waitFor({ state: 'attached' });
    await press(page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'Go ice fishing with Bryan', exact: true }), 'Enter');
    await tick(700);
    await title.waitFor();
    const start = title.getByRole('button', { name: 'Start Game' });
    const prepared = page.locator('.fishing-loader[open]').getByText('Getting ready to fish…', { exact: true });
    await prepared.or(start).waitFor({ timeout: 15000 });
    await page.clock.fastForward(10000);
    await start.waitFor();
    await fillsViewport(page, title, `${size} title`);
    await checkArt(title, 'bryan-camera.webp');
    await capture(page, `${size}-title`);
    await press(title.getByRole('button', { name: 'Start Game' }), 'Enter');
    const picker = page.getByRole('dialog', { name: 'Choose an outing' });
    const campaign = picker.getByRole('button', { name: 'Campaign', exact: true });
    const tutorial = picker.getByRole('button', { name: 'Tutorial', exact: true });
    const openShop = picker.getByRole('button', { name: 'Tackle shop', exact: true });
    const openSkills = picker.getByRole('button', { name: 'Angler Skills', exact: true });
    await picker.waitFor();
    await fillsViewport(page, picker, `${size} outings`);
    const cards = [
      [campaign, 'campaign-map.webp'],
      [tutorial, 'tutorial.webp'],
      [openShop, 'tackle-shop.webp'],
      [openSkills, 'skills.webp'],
    ];
    for (const [card, file] of cards) {
      await checkArt(card, file);
      assert.ok(await inDialogViewport(picker, card), `${size}: ${await card.innerText()} fits on screen`);
      const art = await card.locator(`img[src$="/${file}"]`).boundingBox();
      const copy = await card.locator('strong').boundingBox();
      assert.ok(art.y + art.height <= copy.y, `${size}: ${file} sits above the label`);
      assert.match(await card.evaluate(el => getComputedStyle(el).borderImageSource), /plate-(rest|hover)/);
      assert.match(await picker.evaluate(el => getComputedStyle(el).borderImageSource), /case-frame/);
      assert.equal(await card.evaluate(el => getComputedStyle(el).borderImageSlice), '75 80 fill');
      assert.equal(await picker.evaluate(el => getComputedStyle(el).borderImageRepeat), 'round');
    }
    assert.ok(await picker.evaluate(el => el.scrollWidth <= el.clientWidth), 'the outing menu has no horizontal overflow');
    if (size === 'desktop') {
      await tutorial.hover();
      const help = picker.locator('.fishing-art-help');
      await help.waitFor();
      assert.match(await tutorial.evaluate(el => getComputedStyle(el).borderImageSource), /plate-hover/);
      await page.mouse.down();
      assert.match(await tutorial.evaluate(el => getComputedStyle(el).borderImageSource), /plate-held/);
      await page.mouse.move(0, 0);
      await page.mouse.up();
    }
    if (size === 'phone') {
      const touch = await page.context().newCDPSession(page);
      const { x, y, width, height } = await tutorial.boundingBox();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x: x + width / 2, y: y + height / 2}] });
      await tick(500);
      await picker.locator('.fishing-art-help').waitFor();
      assert.match(await tutorial.evaluate(el => getComputedStyle(el).borderImageSource), /plate-held/);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.ok(await picker.isVisible(), 'a touch hold previews the card without activating it');
    }
    await checkArt(picker, 'campaign.webp', { alt: 'An angler pulls a loaded sled across Mille Lacs toward a red fishing tent.' });
    assert.equal(await picker.locator('.fishing-card-art img').count(), 4, 'each outing has one scene');
    assert.match(await campaign.locator('strong').evaluate(el => getComputedStyle(el).fontFamily), /Carter One/);
    assert.equal(await page.locator('dialog.fishing-picker img[src*="bryan-jig-portrait"]').count(), 0, 'old lure portrait is absent from the game');
    await capture(page, `${size}-outings`);

    await press(openSkills);
    const skills = page.getByRole('dialog', { name: 'Angler Skills', exact: true });
    await skills.locator('[data-skill-bank]').waitFor();
    await closeDialog(skills, skills.getByRole('button', { name: 'Back', exact: true }));
    assert.ok(await openSkills.evaluate(el => document.activeElement === el), 'return focus to the Skills entry');

    await press(tutorial);
    const training = page.getByRole('dialog', { name: 'Tutorial', exact: true });
    await fillsViewport(page, training, `${size} tutorial`);
    await capture(page, `${size}-tutorial`);
    await checkArt(training, 'tutorial.webp');
    const lesson = training.getByRole('button', { name: 'Tutorial with Bryan', exact: true });
    const practice = training.getByRole('button', { name: 'Practice', exact: true });
    for (const target of [lesson, practice, training.getByRole('button', { name: 'Back to outings' })]) {
      assert.ok(await inDialogViewport(training, target), `${size}: "${await target.innerText()}" fits on screen`);
      assert.ok((await target.boundingBox()).height >= 44);
    }
    assert.ok(await training.evaluate(el => el.scrollWidth <= el.clientWidth), 'training has no horizontal overflow');
    await press(lesson);
    await page.locator('.fishing-tray [data-exit]:enabled').waitFor();
    assert.match(await page.locator('.fishing-tray').innerText(), /Bryan’s practice hole.*Tutorial/s);
    await capture(page, `${size}-tutorial-lesson`);
    await press(page.locator('[data-exit]'));
    const tutorialPause = page.getByRole('dialog', { name: 'Paused', exact: true });
    await closeDialog(tutorialPause, tutorialPause.getByRole('button', { name: 'Leave outing' }));
    await training.waitFor();
    await press(practice);
    const fishPicker = page.getByRole('dialog', { name: 'Choose a fish' });
    await capture(page, `${size}-practice-picker`);
    await press(fishPicker.getByRole('button', { name: 'Yellow perch', exact: true }));
    await page.locator('.fishing-tray[data-mode="practice"] [data-exit]:enabled').waitFor();
    await capture(page, `${size}-practice-game`);
    await press(page.locator('[data-exit]'));
    const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
    await fillsViewport(page, pause, `${size} pause`);
    await capture(page, `${size}-pause`);
    await closeDialog(pause, pause.getByRole('button', { name: 'Leave outing' }));
    await training.waitFor();
    await press(training.getByRole('button', { name: 'Back to outings' }));
    assert.ok(await tutorial.evaluate(el => document.activeElement === el), 'return focus to the Tutorial entry');

    await press(openShop);
    const shop = page.getByRole('dialog', { name: 'Tackle shop' });
    const lineTile = shop.locator('[data-shop-select="stronger-line"]');
    await lineTile.waitFor();
    await capture(page, `${size}-tackle-shop`);
    if (size === 'landscape') {
      assert.ok(await shop.locator('img[src$="/tackle-shop.webp"]').isHidden(), 'short landscape gives the shop controls more room');
      assert.equal(await shop.locator('img[src$="/marnie.webp"]').count(), 0, 'no separate Marnie portrait');
    } else {
      await checkArt(shop, 'tackle-shop.webp');
      assert.equal(await shop.locator('img[src$="/marnie.webp"]').count(), 0, 'Marnie belongs in the scene, without a portrait sticker');
      assert.ok(await shop.getByText('Marnie', { exact: true }).isVisible(), 'the shop names its keeper');
      assert.ok(await inDialogViewport(shop, shop.locator('[data-shop-select="fish-finder"]')), 'the first upgrade stays visible when the shop opens');
    }

    const categories = shop.getByRole('navigation', { name: 'Shop categories' });
    for (const name of ['Bait', 'Hooks', 'Training', 'Licenses', 'Fishing line']) {
      const category = categories.getByRole('button', { name, exact: true });
      await category.scrollIntoViewIfNeeded();
      assert.ok(await inDialogViewport(categories, category), `${name} category can be brought fully into view`);
      const bounds = await category.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44, `${name} has a usable touch target`);

      await press(category);
      const heading = shop.getByRole('heading', { name, exact: true });
      assert.ok(await inDialogViewport(shop, heading), `${name} category reaches its heading`);
      assert.equal(await heading.evaluate(el => el === document.activeElement), true, `${name} category receives focus`);
    }
    const line = await selectTackle('stronger-line');
    const buy = line.getByRole('button', { name: 'Buy Stronger line', exact: true });
    assert.ok(await inDialogViewport(shop, buy), 'the first Buy control is reachable inside the shop');
    assert.equal(await buy.isDisabled(), true, 'Stronger line is visible before Level 2 and cannot be bought yet');
    assert.ok(await shop.evaluate(el => el.scrollWidth <= el.clientWidth), 'shop has no horizontal overflow');
    await capture(page, `${size}-shop-purchase`);

    await closeDialog(shop, shop.getByRole('button', { name: 'Back to outings' }));
    await picker.waitFor();
    assert.ok(await openShop.evaluate(el => document.activeElement === el), 'return focus to the shop entry');
    await press(campaign);
    const map = page.locator('.fishing-map[open]');
    await map.waitFor();
    await capture(page, `${size}-campaign-map`);
    if (size === 'phone') {
      // ride-picker.css deliberately sizes the portrait chart to its contents.
      const bounds = await map.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 320 && bounds.y + bounds.height <= 720,
        'the portrait campaign map fits within the screen');
      assert.ok(await map.locator('[data-map-start]').isVisible(), 'the map start action remains visible');
    } else await fillsViewport(page, map, `${size} campaign map`);
    await press(map.locator('[data-map-start]'));
    await closeDialog(map, map.locator('[data-map-main]'));
    await picker.waitFor();
    await closeDialog(picker, picker.getByRole('button', { name: 'Back to the site' }));
    const launch = page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'Go ice fishing with Bryan', exact: true });
    await launch.waitFor();
    assert.ok(await launch.evaluate(el => document.activeElement === el), 'exit restores focus to the site launch control');
    assert.notEqual(await page.locator('body').evaluate(el => getComputedStyle(el).overflowY), 'hidden', 'site scrolling is restored');
    assert.deepEqual(errors, []);
    await page.close();
  }

  console.log('PASS: outing and shop art, controls, and focus on desktop, 320 px touch, and 720×320 landscape');
});
