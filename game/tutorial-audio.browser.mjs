import assert from 'node:assert/strict';
import { withBrowser } from './browser-qa.mjs';

const base = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
const url = new URL(base);
url.searchParams.set('audio-preview', '1');
const matches = { tight: /tight/i, lift: /at the hole/i, catch: /landed a yellow perch/i };

async function exercise(browser, { mobile = false, silent = false } = {}) {
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1200, height: 760 },
    hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce' });
  console.log('Checking', silent ? 'unavailable audio' : mobile ? 'mobile touch' : 'desktop keyboard');
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://counts.fwbp.net/**', route => route.fulfill({ json: { anglers: 0, hotdog: 0 } }));
  await page.addInitScript(silent => {
    if (silent) {
      window.AudioContext = undefined;
      window.webkitAudioContext = undefined;
    }
    window.audioEvidence = { pulses: [], loops: 0, stopped: 0 };
    const proto = AudioBufferSourceNode.prototype;
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    window.setAudioPageHidden = value => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const start = proto.start;
    const stop = proto.stop;
    proto.start = function (...args) {
      if (this.loop) window.audioEvidence.loops++;
      else window.audioEvidence.pulses.push(Math.round(this.buffer.duration * 1000));
      return start.apply(this, args);
    };
    proto.stop = function (...args) {
      if (this.loop) window.audioEvidence.stopped++;
      return stop.apply(this, args);
    };
  }, silent);
  await page.goto(url.href);
  const activate = async locator => mobile ? locator.tap() : locator.press('Enter');
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const status = page.locator('.fishing-status');
  const action = page.locator('.fishing-action');
  const evidence = () => page.evaluate(() => window.audioEvidence);
  await activate(button('Go ice fishing with Bryan', page.getByRole('navigation', { name: 'Main', exact: true })));
  await button('Start Game').waitFor({ timeout: 25000 });
  await activate(button('Start Game'));
  await activate(page.locator('[data-open-tutorial]'));
  assert.match(await page.locator('#practice-description').textContent(), /Practice catches add to My Lake, but earn no coins or Campaign progress/i);
  await activate(button('Learn the sounds'));
  const lesson = page.getByRole('dialog', { name: 'Learn the fishing sounds' });
  await lesson.waitFor();
  assert.match(await lesson.locator('.fishing-audio-content > p').first().textContent(), /line tension.*untimed.*timed/is);
  assert.deepEqual(await evidence(), { pulses: [], loops: 0, stopped: 0 });
  await activate(button('Two clicks. Set the hook', lesson));
  if (silent) await lesson.getByText(/Sound is unavailable/).waitFor();
  else await page.waitForFunction(() => window.audioEvidence.pulses.includes(210));
  await lesson.getByLabel('Lake ambience').selectOption('quiet');
  await activate(button('Start untimed practice'));
  await action.filter({ hasText: /^Jig$/ }).waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.fishing-action'));
  if (!silent) await page.waitForFunction(() => window.audioEvidence.loops === 1);
  await activate(action);
  await status.getByText('Set the hook now.').waitFor();
  await activate(action);
  await status.getByText(matches.tight).waitFor();
  await activate(button('Line status'));
  await page.getByRole('status').getByText('Line tight. Loosen.', { exact: true }).last().waitFor();
  if (!silent) {
    await activate(button('Menu'));
    await page.waitForFunction(() => window.audioEvidence.stopped === 1);
    await activate(button('Resume fishing'));
    await page.waitForFunction(() => window.audioEvidence.loops === 2);
    await page.evaluate(() => window.setAudioPageHidden(true));
    await page.waitForFunction(() => window.audioEvidence.stopped === 2);
    await page.evaluate(() => { window.setAudioPageHidden(false); window.setAudioPageHidden(false); });
    await page.waitForFunction(() => window.audioEvidence.loops === 3);
  }
  async function land() {
    for (let i = 0; i < 55 && !(await status.textContent()).match(matches.catch); i++) {
      const current = await status.textContent();
      await activate(current.match(matches.tight) ? button('Loosen') : action);
      await page.waitForTimeout(275);
    }
    assert.match(await status.textContent(), matches.catch);
  }
  await land();
  await page.waitForFunction(() => document.activeElement?.matches('.fishing-status'));
  if (!silent) assert((await evidence()).pulses.includes(650), 'landing splash played');
  await activate(button('Try timed catch'));
  await action.filter({ hasText: /^Jig$/ }).waitFor();
  await activate(action);
  await status.getByText('Set the hook now.').waitFor();
  await action.filter({ hasText: /^Try again$/ }).waitFor({ timeout: 9000 });
  assert.match(await status.textContent(), /Missed the hook/);
  await activate(button('Review sounds'));
  await lesson.waitFor();
  if (!silent) {
    await lesson.getByLabel('Game sound').uncheck();
    const beforeMute = await evidence();
    await activate(button('Two clicks. Set the hook', lesson));
    await lesson.getByText('Game sound is off.').waitFor();
    assert.deepEqual(await evidence(), beforeMute);
  }
  if (process.env.FISHING_AUDIO_SHOT && mobile) {
    const footer = await button('Back to fishing').boundingBox();
    assert(footer.y + footer.height <= 844);
    await page.screenshot({ path: process.env.FISHING_AUDIO_SHOT });
  }
  if (!mobile && !silent) {
    await lesson.getByLabel('Game sound').check();
    await activate(button('Back to fishing'));
    await activate(button('Try again'));
    await status.getByText('Set the hook now.').waitFor();
    await activate(action);
    await status.getByText(matches.tight).waitFor();
    await land();
    await activate(button('Start Campaign'));
    await page.getByRole('dialog', { name: 'Campaign · Mille Lacs' }).waitFor();
  }
  if (silent) {
    await activate(button('Return to untimed practice'));
    await action.filter({ hasText: /^Jig$/ }).waitFor();
    await page.waitForFunction(() => document.activeElement?.matches('.fishing-action'));
    assert.equal(await status.getAttribute('aria-live'), 'polite');
  }
  assert.deepEqual(errors, []);
  await page.close();
}

if (process.env.FISHING_WEBKIT) {
  const { webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await webkit.launch();
  try { await exercise(browser, { mobile: true }); } finally { await browser.close(); }
} else await withBrowser(async browser => {
  await exercise(browser);
  await exercise(browser, { mobile: true });
  await exercise(browser, { silent: true });
});
console.log('PASS: keyboard and touch cue practice, pause, landing, timed miss, review, and audio unavailable');
