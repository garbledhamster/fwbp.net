import assert from 'node:assert/strict';
import { practicePage } from './browser-qa.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.FISHING_QA_URL ?? 'http://127.0.0.1:9867/';
const nativeMenuAllowed = target => target.evaluate(element =>
  element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })));
const textSelection = target => target.evaluate(element => getComputedStyle(element).userSelect);

for (const [name, engine, mobile] of [['Chromium', chromium, false], ['WebKit', webkit, true]]) {
  const browser = await engine.launch(mobile ? {} : { executablePath: process.env.CHROME_PATH });
  try {
    const loaderPage = await browser.newPage({ hasTouch: mobile, isMobile: mobile });
    await loaderPage.route('**/game/fishing.mjs*', route => route.abort());
    await loaderPage.goto(new URL('?play=1', base).href, { waitUntil: 'domcontentloaded' });
    const loader = loaderPage.locator('.fishing-loader[open] [data-load-back]');
    assert.equal(await nativeMenuAllowed(loader), false, `${name}: suppress the browser menu on the loader before the runtime starts`);
    await loaderPage.close();

    const { page, press, openGame, enter, launch } = await practicePage(browser, { mobile });
    const brand = page.locator('.brand').first();
    assert.equal(await nativeMenuAllowed(brand), true, `${name}: website uses normal context menus`);
    assert.notEqual(await textSelection(brand), 'none', `${name}: website text stays selectable`);

    await press(launch, 'Enter');
    const start = page.getByRole('button', { name: 'Start Game' });
    const progress = page.getByText('Getting ready to fish…', { exact: true });
    await progress.or(start).waitFor({ timeout: 15000 });
    await page.clock.fastForward(10000);
    await start.waitFor();

    assert.equal(await textSelection(start), 'none', `${name}: the title button label must not highlight`);
    assert.equal(await nativeMenuAllowed(start), false, `${name}: no browser menu on the title button`);
    if (await start.evaluate(() => CSS.supports('-webkit-touch-callout', 'none'))) {
      assert.equal(await start.evaluate(element => getComputedStyle(element).getPropertyValue('-webkit-touch-callout')),
        'none', `${name}: suppress the long-press callout where the browser supports it`);
    }
    if (!mobile) {
      await start.evaluate(element => element.addEventListener('contextmenu', event => {
        element.dataset.nativeRightClick = String(event.isTrusted && event.defaultPrevented);
      }, { once: true }));
      await start.click({ button: 'right' });
      assert.equal(await start.getAttribute('data-native-right-click'), 'true', 'Chromium: trusted right-click is cancelled');
    }

    await openGame();
    const campaign = page.getByRole('button', { name: 'Campaign', exact: true });
    assert.equal(await textSelection(campaign), 'none', `${name}: outing button label must not highlight`);
    assert.equal(await nativeMenuAllowed(campaign), false, `${name}: no browser menu on the outing picker`);
    await enter('Practice');
    const tray = page.getByRole('region', { name: 'Fishing controls' });
    assert.equal(await nativeMenuAllowed(tray), false, `${name}: no browser menu on the full controls tray`);
    const field = tray.locator('input[name="nickname"]');
    await field.evaluate(input => { input.form.hidden = false; });
    await field.fill('Bryan');
    await field.selectText();
    assert.deepEqual(await field.evaluate(input => [input.selectionStart, input.selectionEnd]), [0, 5]);
    await field.evaluate(input => { input.form.hidden = true; });
    await press(tray.getByRole('button', { name: 'Menu', exact: true }), 'Enter');
    const endGame = page.locator('.fishing-pause[open] [data-action="end-game"]');
    assert.equal(await nativeMenuAllowed(endGame), false, `${name}: no browser menu on the Pause dialog`);
    await press(endGame, 'Enter');
    await page.locator('body:not([data-game-session])').waitFor();
    assert.equal(await nativeMenuAllowed(brand), true, `${name}: restore the website context menu after exiting`);
    await page.close();
    console.log(`PASS: ${name} game menus, button selection, editable input, and returning to website`);
  } finally {
    await browser.close();
  }
}
