import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (path, encoding) => readFile(new URL(path, import.meta.url), encoding);
const entries = JSON.parse(await read('./changelog.json', 'utf8'));
const folder = '../assets/fishing/changelog/';

test('builds descend from the latest changes to the first game', async () => {
  let previous = Infinity;
  let date = '9999-12-31';
  for (const entry of entries) {
    if (entry.build === 'preview') assert.equal(entry, entries[0]);
    else {
      assert.match(entry.build, /^v[1-9]\d*$/);
      const number = Number(entry.build.slice(1));
      assert.ok(number < previous, entry.build);
      previous = number;
    }
    assert.match(entry.commit, /^[a-f0-9]{7,40}$/);
    assert.equal(new Date(entry.date).toISOString().slice(0, 10), entry.date);
    assert.ok(entry.date <= date, entry.build);
    date = entry.date;
    assert.ok(entry.title && entry.notes.length && entry.notes.every(note => note.trim()));
    assert.ok(entry.alt.length > 12, entry.build);
  }
  assert.equal(entries.at(-1).build, 'v7');
});

test('each build has its own local WebP and no orphan art', async () => {
  const names = [...new Set(entries.flatMap(entry => [
    ...(entry.comparisons?.flatMap(pair => [pair.before.file, pair.after.file]) ?? []),
    ...(entry.screenshots?.map(picture => picture.file) ?? (entry.comparisons?.length ? [] : [entry.build + '.webp']))
  ]))];
  assert.deepEqual((await readdir(new URL(folder, import.meta.url))).sort(), names.sort());
  for (const name of names) {
    const bytes = await read(folder + name);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', name);
  }
});

test('the numbered archive includes the reader and its data', async () => {
  const script = await read('../gitpush', 'utf8');
  const files = script.split('\n').filter(line => line.startsWith('site_files')).join(' ');
  for (const path of ['assets', 'game/changelog.mjs', 'game/changelog.json', 'game/changelog.css']) {
    assert.ok(files.split(/[\s()]/).includes(path), path);
  }
});

test('latest cache chain reaches the current runtime and changelog', async () => {
  const version = entries[0].build;
  assert.notEqual(version, 'preview');
  for (const [path, resource] of [['../index.html', 'fishing.mjs'], ['./fishing.mjs', 'changelog.mjs'], ['./changelog.mjs', 'changelog.json']]) {
    assert.ok((await read(path, 'utf8')).includes(resource + '?v=' + version), path);
  }
});
