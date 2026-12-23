import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { drillPasses, augers } from './drilling.mjs';
import { packDayGear, endMapDay, practicePage, withBrowser } from './browser-qa.mjs';

const evidence = process.env.FISHING_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const profileCommand = (page, command) => page.evaluate(async input => {
  const { applyProfile, loadProfile } = await import('./game/profile.mjs?v=auger');
  return input ? applyProfile(input) : loadProfile();
}, command);

await withBrowser(async browser => {
  const context = await browser.newContext({
    hasTouch: true, isMobile: true, reducedMotion: 'no-preference', viewport: { width: 320, height: 568 },
  });
  const qa = await practicePage(context, { mobile: true, configure: page => page.addInitScript(() => {
    // Check the visible renderer, independently of the hidden CSS stage.
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const ellipse = CanvasRenderingContext2D.prototype.ellipse;
    window.drillPaint = { chips: 0 };
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (this.canvas.closest('.ice-travel') && image.src?.includes('/augers/')) {
        window.drillPaint = { bit: image.src, chips: 0 };
      }
      return draw.call(this, image, ...args);
    };
    CanvasRenderingContext2D.prototype.ellipse = function (...args) {
      if (this.canvas.closest('.ice-travel') && ['#f6fbff', '#96d4ea'].includes(this.fillStyle)) {
        window.drillPaint.chips++;
      }
      return ellipse.apply(this, args);
    };
    const Audio = window.AudioContext;
    window.drillAudioProbe = { started: [], stopped: 0 };
    window.AudioContext = class extends Audio {
      constructor(...args) {
        super(...args);
        window.drillAudioProbe.context = this;
      }
      createBufferSource() {
        const source = super.createBufferSource();
        const start = source.start.bind(source);
        const stop = source.stop.bind(source);
        source.start = (...args) => { window.drillAudioProbe.started.push(source.buffer.duration); start(...args); };
        source.stop = (...args) => { window.drillAudioProbe.stopped++; stop(...args); };
        return source;
      }
    };
  }) });
  const { page, press, tray, closeDialog } = qa;
  const publicPlay = new URL(process.env.FISHING_QA_URL ?? page.url()).pathname.endsWith('/play/');
  if (publicPlay) await page.waitForURL(/play=1/);
  const cdp = await page.context().newCDPSession(page);
  const picker = page.getByRole('dialog', { name: 'Choose an outing' });
  const map = page.locator('.fishing-map');
  const drill = page.locator('.ice-travel-drill .fishing-drill');
  const turn = drill.locator('[data-drill-turn]');
  const stage = drill.locator('.drill-stage');
  const help = drill.locator('[data-drill-progress]');
  const pressure = drill.locator('[data-drill-pressure]');
  const water = drill.locator('.drill-water');
  const burst = drill.locator('.drill-spray');
  const splash = drill.locator('.drill-splash');
  const audioCounts = () => page.evaluate(() => ({
    started: window.drillAudioProbe.started,
    stopped: window.drillAudioProbe.stopped,
  }));
  const start = async () => {
    if (publicPlay) await qa.startGame();
    else await qa.openGame();
  };
  const openHole = async id => {
    await press(map.locator(`[data-map-cell="${id}"]`));
    await press(map.locator('[data-map-drill]'));
    await drill.waitFor();
  };
  const mapFromLake = async () => {
    await tray.locator('[data-open-map]:enabled').waitFor();
    await press(tray.locator('[data-open-map]'));
    await map.waitFor();
  };
  const nextDay = async () => {
    await endMapDay(map, press);
    await packDayGear(page, press);
    await press(page.locator('[data-recap-next]'));
    await map.waitFor();
  };
  const takeShot = async name => {
    if (!evidence) return;
    await page.evaluate(async () => {
      await document.fonts.ready;
      const art = document.querySelector('.ice-travel-drill .drill-stage');
      if (!art) return;
      const url = art.style.getPropertyValue('--auger-sheet').match(/"([^"]+)"/)?.[1];
      if (url) { const sprite = new Image(); sprite.src = url; await sprite.decode(); }
    });
    await page.screenshot({ path: `${evidence}/${name}.png` });
  };
  async function pressDown() {
    const { x, y, width, height } = await turn.boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
  }
  const lift = (type = 'touchEnd') => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
  async function layoutFits() {
    await page.evaluate(() => document.fonts.ready);
    const layout = await drill.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const contains = item => {
        const box = item.getBoundingClientRect();
        return box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom;
      };
      return { scrolls: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
        controlsVisible: [...el.querySelectorAll('button, .drill-gauges')].every(contains),
        actions: el.querySelectorAll('button').length,
        aligned: Math.abs(el.querySelector('.drill-actions').getBoundingClientRect().width -
          el.querySelector('.drill-gauges').getBoundingClientRect().width) < 2 };
    });
    assert.deepEqual(layout, { scrolls: false, controlsVisible: true, actions: 2, aligned: true });
  }
  async function manual(auger, depth, shot, reduced = false) {
    const start = await page.evaluate(() => performance.now());
    for (const [i, pass] of drillPasses(auger, depth).entries()) {
      for (let beat = 0; beat < pass.taps; beat++) {
        if (reduced && i === 0 && beat === 0) {
          await turn.evaluate(el => el.click());
          assert.equal(await stage.evaluate(el => el.style.getPropertyValue('--chip-flight')), '0');
          await page.clock.runFor(65);
          continue;
        }
        await pressDown();
        assert.equal(await stage.getAttribute('data-pressed'), 'true');
        assert.equal(await stage.getAttribute('data-cut'), 'tap');
        assert.ok(Number(await stage.locator('.drill-contact').evaluate(el => getComputedStyle(el).opacity)) > 0);
        await page.clock.runFor(45);
        await lift();
        assert.equal(await stage.evaluate(el => el.style.getPropertyValue('--chip-flight')), '0');
        await page.clock.runFor(65);
        // Inline drills paint chips on the canvas. The standalone dialog's
        // CSS particles must stay hidden.
        assert.equal(await burst.locator('i').first().isVisible(), false);
        const paint = await page.evaluate(() => window.drillPaint);
        assert.ok(paint.bit.endsWith('/' + auger.id + '.webp'));
        assert.equal(paint.chips > 0, !reduced);
        if (!reduced) {
          const progress = Number(await stage.evaluate(el => el.style.getPropertyValue('--chip-flight')));
          assert.ok(progress > 0 && progress < 1, 'each accepted tap launches a fresh finite burst');
        }
      }
      assert.match(await help.textContent(), /Lean in/);
      if (i === 0 && auger.id === 'hand-auger') {
        const before = await audioCounts();
        await pressDown();
        await page.clock.runFor(90);
        await lift();
        const after = await audioCounts();
        assert.equal(after.started.length, before.started.length + 1, 'a pressure attempt starts one sound');
        assert.ok(after.stopped > before.stopped, 'releasing early stops the pressure sound');
        assert.match(await help.textContent(), /Lean in/);
      }
      await pressDown();
      await page.clock.runFor(Math.round(pass.holdMs / 2));
      assert.ok(Number(await pressure.getAttribute('value')) > 35);
      assert.ok(Number(await stage.evaluate(el => el.style.getPropertyValue('--drill-pressure'))) > .35);
      if (shot && i === 1) await takeShot(shot);
      await page.clock.runFor(Math.ceil(pass.holdMs / 2) + 24);
      await lift();
      assert.notEqual(await stage.evaluate(el => el.style.getPropertyValue('--chip-flight')), '0', 'finishing a hold does not launch a clearing burst');
    }
    await drill.getByText('Breakthrough', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await stage.getAttribute('data-cut'), 'manual');
    assert.equal(await water.evaluate(el => getComputedStyle(el).opacity), '1');
    assert.equal(await splash.locator('i').first().isVisible(), false);
    await page.clock.runFor(230);
    assert.equal(await page.evaluate(() => window.drillPaint.chips > 0), !reduced);
    assert.equal(await drill.isVisible(), true, 'the result stays visible beyond the old 220 ms handoff');
    if (shot) {
      await takeShot(`${shot.replace(/-hold$/, '')}-breakthrough`);
    }
    await page.clock.runFor(220);
    await drill.waitFor({ state: 'hidden' });
    assert.ok(await page.evaluate(start => performance.now() - start < 10000, start));
    await tray.locator('[data-exit]:enabled').waitFor();
  }

  const [hand, cordless, brushless] = augers;
  // An existing save funds a shop visit. All purchases, drills and days use visible controls.
  const { profile: funded } = await profileCommand(page, { type: 'award', key: 'earned:0', outcome: 'landed', catch: { points: 200 } });
  await profileCommand(page, { type: 'buy', id: 'starter-license', revision: funded.revision });
  await start();
  await press(picker.getByRole('button', { name: 'Campaign', exact: true }));
  await openHole('A3');
  await layoutFits();
  assert.match(await stage.getAttribute('style'), /hand-auger\.webp/);
  assert.match(await help.textContent(), /0 of 5 taps/);
  await takeShot('hand-portrait-ready');
  await page.locator('body').evaluate(el => el.setAttribute('data-reduced', ''));
  assert.equal(await stage.locator('.drill-auger').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  await page.locator('body').evaluate(el => el.removeAttribute('data-reduced'));
  await page.waitForFunction(() => window.drillAudioProbe.context?.state === 'running', undefined, { polling: 25 });
  const beforeCancel = await audioCounts();
  await pressDown();
  await page.clock.runFor(100);
  await lift('touchCancel');
  assert.match(await help.textContent(), /0 of 5 taps/);
  assert.equal(await pressure.getAttribute('value'), '0');
  assert.equal(await stage.evaluate(el => el.style.getPropertyValue('--chip-fade')), '0');
  assert.equal((await audioCounts()).started.length, beforeCancel.started.length);
  await manual(hand, 15, 'hand-portrait-hold');
  const audible = await audioCounts();
  assert.equal(audible.started.filter(seconds => seconds === .33).length, 1, 'one splash sound at manual breakthrough');
  assert.equal((await profileCommand(page)).drilledHoles, 1);
  await mapFromLake();
  await press(map.locator('[data-map-cell="A3"]'));
  await press(map.locator('[data-map-drill]'));
  await drill.waitFor({ state: 'hidden' });
  assert.equal((await profileCommand(page)).drilledHoles, 1);
  await mapFromLake();
  await press(map.locator('[data-map-start]'), 'Enter');
  await press(map.locator('[data-return-fishing]'), 'Enter');
  await press(tray.locator('[data-exit]'));
  const pause = page.locator('.fishing-pause');
  await press(pause.locator('[data-action="shop"]'));
  const shop = page.getByRole('dialog', { name: 'Tackle shop' });
  await shop.locator('[data-shop-grid]').waitFor();
  for (const auger of [cordless, brushless]) {
    const item = await qa.selectTackle(auger.id);
    assert.match(await item.locator('.fishing-item-hero > img.tackle-art').getAttribute('src'), new RegExp(auger.id));
    await press(item.getByRole('button', { name: `Buy ${auger.name}`, exact: true }));
    await press(item.getByRole('button', { name: `Equip ${auger.name}`, exact: true }));
    await item.getByText('Equipped for your next hole', { exact: true }).waitFor();
  }
  await closeDialog(shop, shop.locator('[data-shop-back]'));
  await press(pause.locator('[data-action="settings"]'));
  const settings = page.locator('.fishing-settings');
  const sound = settings.locator('[data-settings-sound]');
  await press(sound);
  assert.equal(await sound.isChecked(), false);
  await closeDialog(settings, settings.locator('[data-settings-close]'));
  const beforeMutedDrills = await audioCounts();
  await closeDialog(pause, pause.locator('[data-action="resume"]'));
  await mapFromLake();
  await page.setViewportSize({ width: 568, height: 320 });
  await openHole('E4');
  await layoutFits();
  assert.match(await stage.getAttribute('style'), /brushless-auger\.webp/);
  assert.match(await help.textContent(), /0 of 2 taps/);
  await takeShot('brushless-landscape-ready');
  await manual(brushless, 10, 'brushless-landscape-hold');
  assert.equal((await profileCommand(page)).drilledHoles, 2);
  await mapFromLake();
  await nextDay();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHole('E4');
  assert.equal(await stage.locator('.drill-auger').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  await manual(brushless, 10, undefined, true);
  assert.equal((await audioCounts()).started.length, beforeMutedDrills.started.length, 'Game sound off silences drills');
  let saved = await profileCommand(page);
  assert.equal(saved.drilledHoles, 3);
  assert.equal(saved.day.allowance, 2, 'milestones keep an in-progress day stable');
  await mapFromLake();
  await nextDay();
  assert.match(await map.locator('[data-map-allowance]').textContent(), /3 of 3/);
  await openHole('A3');
  await pressDown();
  const assistStart = await page.evaluate(() => performance.now());
  await page.clock.runFor(9100);
  await lift();
  assert.equal(await stage.getAttribute('data-cut'), 'assisted');
  assert.equal(await water.evaluate(el => getComputedStyle(el).opacity), '1');
  assert.equal(await splash.locator('i').first().isVisible(), false);
  await page.clock.runFor(260);
  assert.ok(await page.evaluate(start => performance.now() - start < 10000, assistStart));
  await tray.locator('[data-exit]:enabled').waitFor();
  saved = await profileCommand(page);
  assert.equal(saved.drilledHoles, 3, 'assisted completion opens a hole without a practice credit');
  assert.deepEqual(saved.day.opened, ['A3']);

  // Two tabs finishing the same spot share a single hole and practice receipt.
  const { occupied, available } = await page.evaluate(async day => {
    const { campaignDayAnglers } = await import('./game/profile.mjs');
    const { default: lakeMap } = await import('./game/lake-map-data.mjs');
    const occupied = campaignDayAnglers(day).map(angler => angler.cellId);
    return { occupied, available: lakeMap.cells.find(cell =>
      !day.opened.includes(cell.id) && !occupied.includes(cell.id))?.id };
  }, saved.day);
  if (occupied.length) {
    const rejected = await profileCommand(page, { type: 'open-hole', cellId: occupied[0], dayId: saved.day.id, drilled: true });
    assert.equal(rejected.status, 'guest-occupied');
    assert.deepEqual(await profileCommand(page), saved, 'occupied hole grants no credit or receipt');
  }
  assert.ok(available, 'a valid unopened unoccupied spot is available');
  console.log(`Two-tab fixture: occupied=${occupied.join(',') || 'none'}; selected=${available}`);
  const other = await page.context().newPage();
  await other.goto(page.url(), { waitUntil: 'domcontentloaded' });
  const claim = { type: 'open-hole', cellId: available, dayId: saved.day.id, drilled: true };
  const results = await Promise.all([profileCommand(other, claim), profileCommand(page, claim)]);
  assert.deepEqual(results.map(result => result.status).sort(), ['hole-current', 'hole-opened']);
  assert.equal((await profileCommand(page)).drilledHoles, 4);
  const afterClaim = await profileCommand(page);
  assert.equal(afterClaim.day.manualDrills, (saved.day.manualDrills ?? 0) + 1);
  assert.deepEqual(afterClaim.day.opened, [...saved.day.opened, available]);
  await other.close();

  await page.reload({ waitUntil: 'load' });
  if (publicPlay) await page.waitForURL(/play=1/);
  await start();
  await press(picker.getByRole('button', { name: 'Angler Skills', exact: true }));
  await page.locator('[data-drilling-skill]').getByText('4 holes fully drilled').waitFor();
  saved = await profileCommand(page);
  assert.equal(saved.equipped.auger, brushless.id);
  assert.deepEqual(qa.errors, []);
  await page.close();
});
console.log('PASS: touch strokes and real holds, cancellation, portrait and landscape, shop upgrades, equipped art, revisit, daily practice, timing assistance, muted/reduced feedback and reload.');
