import assert from 'node:assert/strict';
import { withBrowser } from './game/browser-qa.mjs';

await withBrowser(async browser => {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({ viewport: mobile ? {width: 320, height: 720} : {width: 1440, height: 900}, hasTouch: mobile, isMobile: mobile });
    page.setDefaultTimeout(5000);
    const url = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:18831/';
    const origin = new URL(url).origin;
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      return u.origin === origin && route.request().method() === 'GET' && !/counter|analytics|^\/(api|functions)\//i.test(u.pathname) ? route.continue() : route.abort();
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const guide = page.getByRole('button', { name: 'Fishing with Bryan Your Lake', exact: true });
    await guide.waitFor();
    assert.equal(await guide.getAttribute('aria-pressed'), 'false');
    if (mobile) await guide.tap(); else { await guide.focus(); await page.keyboard.press('Enter'); }
    const exit = page.getByRole('button', { name: 'Fishing with Bryan Exit Your Lake', exact: true });
    await exit.waitFor();
    assert.equal(await exit.getAttribute('aria-pressed'), 'true');
    if (mobile) await exit.tap(); else await page.keyboard.press('Enter');
    await guide.waitFor();
    assert.equal(await guide.getAttribute('aria-pressed'), 'false');
    if (!mobile) assert.equal(await guide.evaluate(el => el === document.activeElement), true);

    async function checkCards(selector) {
      const cards = page.locator(selector + ' .episode-trigger');
      assert.ok(await cards.count() > 0);
      for (const link of await cards.all()) {
        const caption = (await link.locator('.episode-meta').textContent()).trim();
        const title = (await link.locator('.episode-name').textContent()).trim();
        const name = `Watch ${caption} ${title}`;
        assert.equal(await link.getAttribute('aria-label'), name);
        assert.match(await link.getAttribute('href'), /^https:\/\/www\.youtube\.com\/(watch\?v=|shorts\/)/);
        assert.ok(await page.getByRole('link', { name, exact: true }).count() >= 1);
      }
    }
    await checkCards('#featured-grid');
    await checkCards('#video-grid');
    async function openAndReturn(selector) {
      const link = page.locator(selector + ' .episode-trigger').first();
      const id = await link.getAttribute('data-watch');
      if (mobile) await link.tap(); else { await link.focus(); await page.keyboard.press('Enter'); }
      const player = page.locator('#player[open]');
      await player.waitFor();
      assert.equal(new URL(await player.locator('iframe').getAttribute('src')).pathname, '/embed/' + id);
      const close = player.getByRole('button', { name: 'Close video' });
      if (mobile) await close.tap(); else await page.keyboard.press('Escape');
      await player.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.querySelector('#player iframe'));
      assert.equal(await link.evaluate(el => el === document.activeElement), true);
    }
    await openAndReturn('#featured-grid');
    const filter = page.getByRole('button', { name: 'Hot dog', exact: true });
    if (mobile) await filter.tap(); else { await filter.focus(); await page.keyboard.press('Enter'); }
    await checkCards('#video-grid');
    await openAndReturn('#video-grid');
    const all = page.getByRole('button', { name: 'All', exact: true });
    if (mobile) await all.tap(); else { await all.focus(); await page.keyboard.press('Enter'); }
    const more = page.getByRole('button', { name: 'Show more videos', exact: true });
    const before = await page.locator('#video-grid .episode-trigger').count();
    if (mobile) await more.tap(); else { await more.focus(); await page.keyboard.press('Enter'); }
    assert.ok(await page.locator('#video-grid .episode-trigger').count() > before);
    await checkCards('#video-grid');
    await page.evaluate(async () => {
      const { createVideoCard } = await import('./game/species-video.mjs');
      const card = createVideoCard({ id: 'example', title: 'Example fish', caption: 'Fishing', url: 'https://www.youtube.com/watch?v=example', artwork: 'ice', external: true });
      document.body.append(card);
    });
    const external = page.getByRole('link', { name: 'Fishing Example fish Watch now on YouTube (opens in a new tab)', exact: true });
    assert.equal(await external.getAttribute('href'), 'https://www.youtube.com/watch?v=example');
    assert.equal(await external.getAttribute('target'), '_blank');
    assert.equal(await external.getAttribute('rel'), 'noopener');
    console.log('PASS initialized site labels and destinations', mobile ? 'touch 320' : 'keyboard 1440');
    await page.close();
  }
});
