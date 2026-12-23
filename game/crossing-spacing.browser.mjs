import assert from 'node:assert/strict';
import { practicePage, withBrowser } from './browser-qa.mjs';

// Compare opaque pixels of the real sprite frames in their rendered positions.
// Transparent margins, the skyline, and cast shadows do not count as collisions.
await withBrowser(async browser => {
  const { page } = await practicePage(browser);
  try {
    const failures = await page.evaluate(async () => {
      const { loadCrossingArt, paintIceTravel } = await import('./game/ice-travel-art.mjs');
      const { createTravelState } = await import('./game/ice-travel-engine.mjs');
      const { routeFor, travelVehicles } = await import('./game/ice-travel-catalog.mjs');
      const canvas = document.body.appendChild(document.createElement('canvas'));
      canvas.style.cssText = 'position:fixed;inset:0;max-width:none;max-height:none';
      const ctx = canvas.getContext('2d');
      const layer = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const guest = layer(), player = layer();
      const failures = [];
      const draw = ctx.drawImage.bind(ctx);
      const views = [[390, 844], [508, 556], [568, 320], [1280, 720]];
      for (const { id } of travelVehicles) {
        const route = routeFor({ x: 90, y: 230, id: 'A3' }, id);
        const art = loadCrossingArt(route, id);
        const visitors = [art.shelters.tent, ...art.visitors.rival, ...art.visitors.headset, art.hole];
        const travelers = id === 'walk' ? [...art.walk, art.cycle, art.sled] : Object.values(art.rides);
        await Promise.all([...visitors, ...travelers].map(image => image.decode()));
        ctx.drawImage = (image, ...args) => {
          const target = visitors.includes(image) ? guest : travelers.includes(image) ? player : null;
          if (target && ctx.globalAlpha > .15) {
            const matrix = ctx.getTransform();
            target.setTransform(new DOMMatrix().scale(.5).multiply(matrix));
            target.drawImage(image, ...args);
          }
          draw(image, ...args);
        };
        if (id === 'walk') {
          // Isolate a still pose against plain ice. Nothing should trail away
          // from its boots when the ramp passes below the camera.
          canvas.style.width = '390px';
          canvas.style.height = '844px';
          const state = createTravelState({ durationMs: 20000, distance: 50, modeId: id });
          state.objects = [];
          state.paused = true;
          const floor = elapsed => {
            state.elapsed = elapsed;
            paintIceTravel(ctx, canvas, { walk: art.walk }, state, id, route, false);
            return ctx.getImageData(0, 686, 390, 158).data;
          };
          const start = floor(400), later = floor(1000);
          if (start.some((value, i) => value !== later[i])) failures.push('orphan ramp shadow');
          // The idle angler is centered at x 208. With the sun to the right,
          // the projected head must darken the ice below and to the left.
          const red = (x, y) => later[((y - 686) * 390 + x) * 4];
          if (red(194, 737) >= red(265, 737) - 10) failures.push('missing cast shadow');
        }
        for (const [w, h] of views) {
          canvas.style.width = w + 'px';
          canvas.style.height = h + 'px';
          for (const layer of [guest, player]) {
            layer.canvas.width = w / 2;
            layer.canvas.height = h / 2;
          }
          for (const lane of [0, 2]) {
            const at = lane === 0 ? .27 : .56;
            for (const [ahead, heading] of [[0, 0], [1, lane - 1], [-1, 1 - lane], [3, 0], [6, 0], [-2, lane - 1]]) {
              const state = createTravelState({ durationMs: 20000, distance: 50, modeId: id,
                cellId: 'A3', randomVisitor: () => heading ? 1 : 0 });
              Object.assign(state, { elapsed: (at - ahead / 50) * 20000, visualLane: lane,
                lane, visualHeading: heading, paused: ahead === 0 });
              for (const layer of [guest, player]) {
                layer.resetTransform();
                layer.clearRect(0, 0, w, h);
              }
              paintIceTravel(ctx, canvas, art, state, id, route, ahead === 3);
              const pixels = layer => layer.getImageData(0, 0, w / 2, h / 2).data;
              const a = pixels(guest), b = pixels(player);
              let overlap = 0, visible = 0;
              for (let i = 3; i < a.length; i += 4) {
                if (a[i] > 128) { visible++; if (b[i] > 128) overlap++; }
              }
              if (overlap || (!ahead && visible < 80)) {
                failures.push({ id, w, lane, ahead, overlap, visible });
              }
            }
          }
        }
      }
      return failures;
    });
    assert.deepEqual(failures, []);
    console.log('PASS: 6 travel modes, 4 viewports, both visitors, 6 approach poses and ground shadows');
  } finally {
    await page.close();
  }
});
