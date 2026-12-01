import assert from 'node:assert/strict';
import { join } from 'node:path';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  const { page, tray, button, enter, press, closeDialog, tick, errors } =
    await practicePage(browser, { mobile: true, viewport: { width: 320, height: 568 } });

  const review = button('Review sounds');
  const soundLesson = page.getByRole('dialog', { name: 'Learn the fishing sounds' });
  try {
    await enter('Tutorial with Bryan');
    for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
      const portrait = viewport.width < viewport.height;
      await page.setViewportSize(viewport);
      await tick(300);
      await page.evaluate(() => document.fonts.ready);
      const heading = tray.locator('.fishing-utilities');
      const commands = await heading.getByRole('button').evaluateAll(buttons => buttons.map(control => {
        const { left, right, top, bottom, width, height } = control.getBoundingClientRect();
        const label = control.lastChild;
        const range = document.createRange();
        range.selectNodeContents(label);
        const text = range.getBoundingClientRect();
        return {
          name: control.textContent.trim(), left, right, top, bottom, width, height,
          labelFits: text.left >= left && text.right <= right,
          onTop: control.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)),
        };
      }));
      assert.deepEqual(commands.map(control => control.name), ['Menu', 'Skip tutorial', 'Review sounds']);
      for (const [index, control] of commands.entries()) {
        assert.ok(control.left >= 4 && control.right <= viewport.width - 4 && control.top >= 4 &&
          control.bottom <= viewport.height - 4 && control.width >= 44 && control.height >= 44 &&
          control.labelFits && control.onTop, JSON.stringify(control));
        if (index) assert.ok(commands[index - 1].right < control.left, 'the visible buttons share the row in keyboard order');
      }
      assert.ok((await tray.boundingBox()).y >= viewport.height * .48, 'the tray leaves open water above it');
      await review.focus();
      await page.keyboard.press('Shift+Tab');
      assert.equal(await button('Skip tutorial').evaluate(el => document.activeElement === el), true);
      await page.keyboard.press('Tab');
      assert.equal(await review.evaluate(el => el.matches(':focus-visible')), true);
      if (process.env.FISHING_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.FISHING_EVIDENCE_DIR, `tutorial-commands-${viewport.width}.png`) });
      }
      if (portrait) await press(review);
      else await page.keyboard.press('Enter');
      await soundLesson.waitFor();
      await closeDialog(soundLesson, soundLesson.getByRole('button', { name: 'Back to fishing' }));
      assert.equal(await review.evaluate(el => document.activeElement === el), true, 'closing the lesson returns focus');
    }
    await press(button('Skip tutorial'));
    await page.getByRole('dialog', { name: 'Campaign · Mille Lacs' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
console.log('PASS: Tutorial commands stay readable and operable at 320 × 568 and 568 × 320');
