import test from 'node:test';
import assert from 'node:assert/strict';
import { waitCrossingArt } from './ice-travel-art.mjs';

const ready = () => ({ complete: true, naturalWidth: 100 });
const pending = () => {
  const image = new EventTarget();
  image.complete = false;
  image.naturalWidth = 0;
  return image;
};
const art = player => ({ panorama: ready(), portrait: ready(), ice: ready(), walk: [player], sled: ready(), shelters: { tent: ready() } });

test('crossing waits for the player image, and releases on load', async () => {
  const image = pending();
  let settled = false;
  const gate = waitCrossingArt(art(image), 'walk', false, 200).then(value => { settled = true; return value; });
  await Promise.resolve();
  assert.equal(settled, false);
  image.dispatchEvent(new Event('load'));
  assert.equal(await gate, true);
});

test('crossing releases on missing or stalled art', async () => {
  const image = pending();
  const failed = waitCrossingArt(art(image), 'walk', false, 200);
  image.dispatchEvent(new Event('error'));
  assert.equal(await failed, false);
  assert.equal(await waitCrossingArt(art(pending()), 'walk', false, 5), false);
});

test('walk waits for sled and a present camp tent', async () => {
  const sled = pending(), tent = pending();
  const assets = { ...art(ready()), sled, shelters: { tent } };
  let done = false;
  const gate = waitCrossingArt(assets, 'walk', false, 200, true).then(value => { done = true; return value; });
  sled.dispatchEvent(new Event('load'));
  await Promise.resolve();
  assert.equal(done, false);
  tent.dispatchEvent(new Event('load'));
  assert.equal(await gate, true);
});
