import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { screenshotsFor } from './changelog.mjs';
const entries = JSON.parse(await readFile(new URL('./changelog.json', import.meta.url)));
test('recent builds supply distinct described screenshots; older entries stay compatible', () => {
  for (const build of [entries[0].build, 'v106', 'v105', 'v104', 'v103', 'v102', 'v101', 'v99', 'v95', 'v78', 'v66', 'v53']) {
    const pictures = screenshotsFor(entries.find(e => e.build === build));
    assert.ok(pictures.length >= 2, build);
    assert.equal(new Set(pictures.map(p => p.file)).size, pictures.length);
    for (const picture of pictures) assert.ok(picture.alt.length > 12 && picture.caption.length > 2);
  }
  const old = entries.find(e => e.build === 'v7');
  assert.deepEqual(screenshotsFor(old), [{ file: 'v7.webp', alt: old.alt, caption: '' }]);
});
