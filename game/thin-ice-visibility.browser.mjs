import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

await withBrowser(async browser => {
  for (const [spot, viewport, reduced] of [
    ['A3', { width: 390, height: 844 }, false],
    ['A3', { width: 390, height: 844 }, true],
    ['E4', { width: 390, height: 844 }, false],
    ['E4', { width: 1366, height: 768 }, true],
  ]) {
    const { page } = await practicePage(browser, { viewport, mobile: viewport.width < 800 });
    const changed = await page.evaluate(async ({ spot, viewport, reduced }) => {
      const { loadCrossingArt, paintIceTravel } = await import('./game/ice-travel-art.mjs');
      const { createTravelState } = await import('./game/ice-travel-engine.mjs');
      const { routeFor } = await import('./game/ice-travel-catalog.mjs');
      const { default: lake } = await import('./game/lake-map-data.mjs');
      const route = routeFor(lake.cells.find(cell => cell.id === spot), 'walk');
      const art = loadCrossingArt(route, 'walk');
      await Promise.all([art.thin, art.ice, art.portrait, art.panorama, art.cycle, ...art.walk].map(image => image.decode()));
      const canvas = document.createElement('canvas');
      canvas.style.cssText = `position:fixed;width:${viewport.width}px;height:${viewport.height}px;left:0;top:0`;
      document.body.append(canvas);
      const context = canvas.getContext('2d');
      const drawImage = context.drawImage.bind(context);
      let crackSprites = 0;
      context.drawImage = (image, ...args) => {
        if (image === art.thin) crackSprites++;
        return drawImage(image, ...args);
      };
      const state = createTravelState({ ...route, distance: route.courseDistance, cellId: spot, modeId: 'walk', random: () => .5, randomVisitor: () => 0 });
      state.elapsed = route.durationMs * .25;
      state.pathLength = route.courseDistance * .25;
      const draw = () => { paintIceTravel(context, canvas, art, state, 'walk', route, reduced); return context.getImageData(0, 0, canvas.width, canvas.height).data; };
      const withPatch = draw();
      state.objects = state.objects.filter(object => object.kind !== 'thin-ice');
      const withoutPatch = draw();
      let count = 0;
      for (let i = 0; i < withPatch.length; i += 4) {
        if (withoutPatch[i] + withoutPatch[i+1] + withoutPatch[i+2] - withPatch[i] - withPatch[i+1] - withPatch[i+2] >= 30) count++;
      }
      const spritesInFirstDraw = crackSprites;
      state.objects = createTravelState({ ...route, distance: route.courseDistance, cellId: spot, modeId: 'walk', random: () => .5, randomVisitor: () => 0 }).objects;
      draw();
      return { count, crackSprites: spritesInFirstDraw };
    }, { spot, viewport, reduced });
    assert.equal(changed.crackSprites, 1, 'one weak spot uses one original fissure sprite');
    assert.ok(changed.count >= 60, `${spot} ${viewport.width} ${reduced ? 'reduced' : 'normal'}: only ${changed.count} visible crack pixels at 25%`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/thin-${spot}-${viewport.width}-${reduced ? 'reduced' : 'motion'}.png` });
    console.log('PASS weak ice pixels', spot, viewport.width, reduced, changed.count);
    await page.close();
  }
});
