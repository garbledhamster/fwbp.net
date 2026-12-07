import { travelDistance, travelProgress } from './ice-travel-engine.mjs?v=mille-lacs';

const views = ['straight', 'left', 'right'];
const spriteRoot = '../assets/fishing/travel/';
const rideNames = { 'snow-tractor': 'tractor' };
const wheelHubs = {
  car: { straight: [[110, 208], [290, 208]], left: [[43, 169], [148, 187]], right: [[245, 187], [353, 168]] },
  truck: { straight: [[110, 209], [280, 209]], left: [[43, 171], [143, 188]], right: [[245, 188], [357, 170]] },
};
const equipmentContacts = {
  snowdog: { straight: [[275, 140], [190, 231]], left: [[77, 152], [265, 231]], right: [[323, 152], [135, 231]] },
  snowmobile: { straight: [[200, 228], [110, 193], [290, 193]], left: [[235, 226], [90, 194]], right: [[160, 226], [310, 194]] },
  car: { straight: [[110, 228], [290, 228]], left: [[43, 200], [148, 229], [325, 222]], right: [[61, 222], [237, 229], [353, 200]] },
  truck: { straight: [[110, 228], [280, 228]], left: [[43, 201], [143, 230], [315, 222]], right: [[61, 222], [237, 230], [357, 201]] },
  'snow-tractor': { straight: [[120, 230], [280, 230]], left: [[150, 230], [310, 220]], right: [[100, 220], [250, 230]] },
};

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const drawable = image => image?.complete && image.naturalWidth;
const modulo = (value, size) => (value % size + size) % size;

export function walkPose(distance) {
  const halfStride = 1.45;
  const step = Math.floor(distance / halfStride);
  const phase = (distance - step * halfStride) / halfStride;
  const pose = Math.min(7, Math.floor(phase * 8));
  return { index: step % 2 * 8 + pose, contactY: 400 + 4 * pose, plantAhead: halfStride * (.5 - phase) };
}

function image(path) {
  const source = new Image();
  source.src = new URL(path, import.meta.url).href;
  return source;
}

export function loadCrossingArt(route, modeId) {
  const load = name => image(`${spriteRoot}crossing/${name}.webp`);
  const art = {
    panorama: image(route.panorama),
    background: image(route.backdrop),
    ice: load('lake-ice'),
    thin: load('thin-ice'),
    broken: load('broken-ice'),
    flag: load('flag'),
    hole: load('rival-hole'),
    marnie: [0, 1, 2, 3].map(index => load(`marnie-${index}`)),
    rival: [0, 1, 2, 3].map(index => load(`rival-${index}`)),
    walk: ['idle', 'lift-right', 'passing', 'lift-left', 'left', 'right'].map(name => load(`walk-${name}`)),
    drill: load('action-drill'),
    recover: load('action-recover'),
    rider: image(`${spriteRoot}${modeId}.webp`),
    shelters: { tent: image(`${spriteRoot}tent.webp`), 'ice-castle': image(`${spriteRoot}ice-castle.webp`) },
    augers: new Map(),
  };
  if (modeId === 'walk') {
    art.cycle = image(`${spriteRoot}walk-cycle.webp`);
  } else {
    const name = rideNames[modeId] ?? modeId;
    art.rides = Object.fromEntries(views.map(view => [view, load(`ride-${name}-${view}`)]));
    art.drive = Object.fromEntries(views.map(view => [view, wheelHubs[name]
      ? (view === 'straight' ? [] : [1, 2].map(index => load(`wheel-${name}-${view}-${index}`)))
      : load(`track-${name}-${view}`)]));
  }
  return art;
}

function groundProjection(w, h, distance, lane, drillFocus) {
  const horizon = h * .36;
  const feet = h * (drillFocus ? (w < h ? .57 : h < 460 ? .77 : .66) : .80);
  const nearWidth = Math.min(w * (w < h ? .205 : .245), h * .46);
  const focal = 8;
  const span = (feet - horizon) * focal;
  const center = lane * .23;
  return {
    horizon,
    widthAt: y => nearWidth * (y - horizon) / (feet - horizon),
    rowDepth: y => focal / Math.max(.1, y - horizon) * (feet - horizon) - focal,
    point: (at, across) => {
      const ahead = at - distance;
      const viewAhead = Math.max(-focal * .75, ahead);
      const depth = focal / (focal + viewAhead);
      return {
        x: w / 2 + (across - 1 - center) * nearWidth * depth,
        y: horizon + span / (focal + viewAhead),
        depth,
      };
    },
  };
}

function paintLake(ctx, art, route, project, w, h, distance, lane, reduced) {
  const { horizon } = project;
  ctx.fillStyle = '#93afc2';
  ctx.fillRect(0, 0, w, h);
  const sky = drawable(art.panorama) ? art.panorama : art.background;
  if (drawable(sky)) {
    const height = horizon + 16;
    const width = Math.max(w * 1.20, sky.naturalWidth * height / sky.naturalHeight);
    const focal = clamp((route.focal ?? .5) + (reduced ? 0 : lane * .035), .08, .92);
    const x = lerp(0, w - width, focal);
    ctx.drawImage(sky, x, 0, width, height);
  }

  const frost = ctx.createLinearGradient(0, horizon, 0, h);
  frost.addColorStop(0, '#a1b9cb00');
  frost.addColorStop(.09, '#a1b9cb');
  frost.addColorStop(.24, '#91acc1');
  frost.addColorStop(.68, '#9bb2c9');
  frost.addColorStop(1, '#c3ced8');
  ctx.fillStyle = frost;
  ctx.fillRect(0, Math.floor(horizon), w, h - horizon + 1);
  if (!drawable(art.ice)) return;

  const tile = art.ice;
  // Sample bands of one world-space ice texture. Mirrored repeats share their edges.
  ctx.save();
  for (let y = Math.ceil(horizon + h * .041); y < h; y += 3) {
    const ahead = project.rowDepth(y);
    const next = project.rowDepth(y + 3);
    const worldRow = (distance + ahead) * 18;
    const wrapped = modulo(worldRow, tile.naturalHeight * 2);
    const sy = Math.min(tile.naturalHeight - 1, wrapped > tile.naturalHeight ? tile.naturalHeight * 2 - wrapped : wrapped);
    const sw = tile.naturalWidth;
    const sh = Math.min(tile.naturalHeight - sy, Math.max(1, (ahead - next) * 18));
    const width = Math.max(w * .18, project.widthAt(y) * 6.8);
    const shift = w * .5 - width * .5 - lane * .23 * project.widthAt(y);
    ctx.globalAlpha = clamp((y - horizon - h * .04) / (h * .27), 0, reduced ? .54 : .80);
    const repeat = Math.ceil(w / width) + 1;
    for (let i = -repeat; i <= repeat; i++) {
      const left = shift + width * i;
      if (left + width < 0 || left > w) continue;
      ctx.save();
      if (Math.abs(i) % 2) {
        ctx.translate(left * 2 + width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(tile, 0, sy, sw, sh, left, y, width + 1, 3.25);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawSprite(ctx, sprite, point, height, anchorX = .5, anchorY = 1) {
  if (!drawable(sprite)) return;
  const width = height * sprite.naturalWidth / sprite.naturalHeight;
  ctx.drawImage(sprite, point.x - width * anchorX, point.y - height * anchorY, width, height);
}

function contactShadow(ctx, point, width, height) {
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, '#243b58a0');
  shade.addColorStop(.68, '#30496672');
  shade.addColorStop(1, '#334b6c00');
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(width, height);
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function paintMarks(ctx, state, project, h, w, size) {
  const walking = state.modeId === 'walk';
  const tracked = ['snowdog', 'snowmobile', 'snow-tractor'].includes(state.modeId);
  const previous = new Map();
  for (const mark of state.marks) {
    const sides = walking ? [mark.side] : ['snowdog', 'snowmobile'].includes(state.modeId) ? [0] : [-1, 1];
    const separation = walking ? .13 : state.modeId === 'snow-tractor' ? .45 : .38;
    for (const side of sides) {
      const position = project.point(mark.distance, mark.lane + side * separation);
      if (position.y > h + 13 || position.x < -12 || position.x > w + 12) { previous.delete(side); continue; }
      const scale = size * clamp(position.depth, .4, 2.6);
      if (!walking) {
        const last = previous.get(side);
        if (last && last.y > position.y) {
          ctx.strokeStyle = '#4b617a7a';
          ctx.lineWidth = scale * (side === 0 ? .105 : tracked ? .078 : .041);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(last.x, last.y);
          ctx.lineTo(position.x, position.y);
          ctx.stroke();
        }
        previous.set(side, position);
      }
      ctx.save();
      ctx.translate(position.x, position.y);
      ctx.rotate(mark.turn * .44 + side * .09);
      if (walking) {
        const pad = scale * .045;
        ctx.fillStyle = '#4c627a98';
        ctx.beginPath();
        ctx.roundRect(-pad * .5, -pad * .8, pad, pad, pad * .28);
        ctx.roundRect(-pad * .37, pad * .28, pad * .74, pad * .58, pad * .24);
        ctx.fill();
        ctx.fillStyle = '#e0eaf087';
        ctx.fillRect(-pad * .4, -pad * .32, pad * .80, Math.max(1, pad * .13));
      } else {
        const width = scale * (side === 0 ? .16 : tracked ? .095 : .055);
        ctx.strokeStyle = '#e3edf19c';
        ctx.lineWidth = Math.max(1, scale * .006);
        ctx.beginPath();
        ctx.moveTo(-width / 2, -scale * .012);
        ctx.lineTo(0, scale * .013);
        ctx.lineTo(width / 2, -scale * .012);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function paintIceOpening(ctx, sprite, point, size, hazard = false) {
  ctx.save();
  ctx.translate(point.x, point.y);
  const width = size * (hazard ? .9 : .55);
  const height = size * (hazard ? .30 : .15);
  if (drawable(sprite)) {
    ctx.drawImage(sprite, -width * .5, -height * .58, width, height);
  } else {
    ctx.fillStyle = '#123746';
    ctx.strokeStyle = '#e9f3f6';
    ctx.lineWidth = Math.max(1.5, size * .048);
    ctx.beginPath();
    ctx.ellipse(0, 0, width * .40, height * .35, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
}

function paintLandmarks(ctx, art, state, project, route, distance, size, reduced) {
  const progress = travelProgress(state);
  const renderTime = reduced ? 0 : state.sceneTime ?? state.elapsed;
  for (const object of [...state.objects].reverse()) {
    const position = object.at * state.distance;
    const ahead = position - distance;
    if (ahead < -1.1 || ahead > 32) continue;
    const anchor = project.point(position, object.lane);
    const propSize = size * anchor.depth;
    if (object.kind === 'thin-ice') {
      if (!state.recovery && !object.resolved) paintIceOpening(ctx, art.thin, anchor, propSize * 1.35, true);
      continue;
    }
    if (object.kind === 'camp') {
      const stage = clamp(state.tentStage ?? 0, 0, 3);
      const standing = stage === 0 && !reduced && Math.floor(renderTime / 850) % 4 === 2;
      const pose = art.marnie[standing ? 1 : stage];
      contactShadow(ctx, anchor, propSize * .6, propSize * .14);
      drawSprite(ctx, pose, anchor, propSize * (ctx.canvas.clientWidth < ctx.canvas.clientHeight ? .92 : 1.13));
    } else if (object.kind === 'hole') {
      const poseIndex = [0, 0, 1, 2, 3, 0][Math.floor(renderTime / 340) % 6];
      const holeAnchor = project.point(position + .35, object.lane - .63);
      paintIceOpening(ctx, art.hole, holeAnchor, propSize * .66);
      contactShadow(ctx, anchor, propSize * .35, propSize * .11);
      drawSprite(ctx, art.rival[poseIndex], anchor, propSize * .91, .62);
      ctx.strokeStyle = '#e9f2f3bd';
      ctx.lineWidth = Math.max(.75, propSize * .011);
      ctx.beginPath();
      ctx.moveTo(anchor.x - .41 * propSize, anchor.y - [0.58, .68, .76, .60][poseIndex] * propSize);
      ctx.quadraticCurveTo(holeAnchor.x + .10 * propSize, holeAnchor.y - .14 * propSize, holeAnchor.x, holeAnchor.y);
      ctx.stroke();
    }
  }
  const target = project.point(state.distance, 1);
  if (state.pitchedShelter) {
    const camp = project.point(state.distance + 2.6, -.15);
    contactShadow(ctx, camp, size * .60, size * .11);
    drawSprite(ctx, art.shelters[state.pitchedShelter], camp, size * 1.04);
  }
  const markerSize = Math.min(size * .82, Math.max(size * .16, size * target.depth));
  if (state.drill?.depth >= 98 || state.holeOpen) paintIceOpening(ctx, art.hole, target, markerSize * .82);
  if (!state.drill && drawable(art.flag)) drawSprite(ctx, art.flag, target, markerSize, .43);
  if (state.drill) paintDrill(ctx, art, target, size, state.drill, reduced);
  if (!state.arrived && progress < .03 && !reduced) {
    const anchor = project.point(0, 1);
    contactShadow(ctx, anchor, size * .36, size * .11);
  }
  if (globalThis.iceCrossingDiagnostics?.overlay.anchors) {
    paintAnchor(ctx, target, 'destination', '#f7ca62');
    for (const object of state.objects) {
      const anchor = project.point(object.at * state.distance, object.lane);
      if (anchor.depth < 3) paintAnchor(ctx, anchor, object.kind, '#f7ca62');
    }
  }
}

function paintAnchor(ctx, point, label, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(point.x - 7, point.y);
  ctx.lineTo(point.x + 7, point.y);
  ctx.moveTo(point.x, point.y - 7);
  ctx.lineTo(point.x, point.y + 7);
  ctx.stroke();
  ctx.font = 'bold 11px system-ui';
  ctx.fillText(label, point.x + 9, point.y - 4);
  ctx.restore();
}

function paintDrill(ctx, art, target, size, drill, reduced) {
  const manual = drill.auger ?? 'hand-auger';
  if (!art.augers.has(manual)) art.augers.set(manual, image(`../assets/fishing/augers/${manual}.webp`));
  const auger = art.augers.get(manual);
  if (!drawable(auger)) {
    drawSprite(ctx, art.drill, target, size * 1.14, .70);
    return;
  }
  const hand = { x: target.x - size * .29, y: target.y + size * .035 };
  drawSprite(ctx, art.walk[0], hand, size * 1.14, .5, .97);
  const phase = reduced ? 0 : drill.animationFrame || 0;
  const frameWidth = auger.naturalWidth / 4;
  const sink = .0017 * size * (drill.depth || 0);
  const height = size * .87;
  const width = height * frameWidth / auger.naturalHeight;
  ctx.save();
  ctx.beginPath();
  ctx.rect(target.x - width, target.y - height, width * 2, height + 4);
  ctx.clip();
  ctx.drawImage(auger, (phase % 4) * frameWidth, 0, frameWidth, auger.naturalHeight,
    target.x - width * .5, target.y - height + sink, width, height);
  ctx.restore();
  if (drill.pressed && !reduced) {
    ctx.fillStyle = '#e8f6ffd5';
    for (let i = 0; i < 7; i++) {
      const motion = (phase % 4) / 4 + .2;
      ctx.fillRect(target.x + Math.sin(i * 3.7) * size * .19 * motion,
        target.y - (i % 3 + 1) * size * .05 * motion, 2 + i % 2, 2);
    }
  }
}

function paintRollingTread(ctx, x, y, width, height, offset) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, width * .54, height * .51, 0, 0, Math.PI * 2);
  ctx.clip();
  for (let row = -1; row < height / 5; row++) {
    const line = y - height / 2 + row * 5 + offset;
    ctx.strokeStyle = row % 2 ? '#d1c7bc99' : '#26313bb8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - width / 2, line - 1);
    ctx.lineTo(x, line + 1);
    ctx.lineTo(x + width / 2, line - 1);
    ctx.stroke();
  }
  ctx.restore();
}

let beltCanvas;
function paintBelt(ctx, mask, distance, view, modeId) {
  if (!drawable(mask)) return;
  beltCanvas ??= document.createElement('canvas');
  const width = 400;
  const height = 250;
  if (beltCanvas.width !== width) beltCanvas.width = width;
  if (beltCanvas.height !== height) beltCanvas.height = height;
  const belt = beltCanvas.getContext('2d');
  belt.clearRect(0, 0, width, height);
  // Painted lugs run through the actual belt silhouette on the reviewed matching pose.
  const spacing = modeId === 'snow-tractor' ? 9 : 7;
  const slope = view === 'left' ? .21 : view === 'right' ? -.21 : 0;
  const phase = modulo(distance * (modeId === 'snowdog' ? 20 : 24), spacing);
  for (let row = 39; row < height + 50; row += spacing) {
    const y = row + phase;
    belt.strokeStyle = '#cbd8deba';
    belt.lineWidth = 2.4;
    belt.beginPath();
    belt.moveTo(0, y - 200 * slope);
    belt.lineTo(width, y + 200 * slope);
    belt.stroke();
    belt.strokeStyle = '#14202a95';
    belt.lineWidth = 1.3;
    belt.beginPath();
    belt.moveTo(0, y - 200 * slope - 2.4);
    belt.lineTo(width, y + 200 * slope - 2.4);
    belt.stroke();
  }
  belt.globalCompositeOperation = 'destination-in';
  belt.drawImage(mask, 0, 0);
  belt.globalCompositeOperation = 'source-over';
  ctx.drawImage(beltCanvas, 0, 0);
}

function paintWheels(ctx, wheels, modeId, view, distance) {
  const angle = distance * (modeId === 'truck' ? 2.45 : 3.5) * (view === 'right' ? 1 : -1);
  const hubs = wheelHubs[modeId][view];
  hubs.forEach(([x, y], i) => {
    const patch = wheels[i];
    if (!drawable(patch)) {
      paintRollingTread(ctx, x, y, modeId === 'truck' ? 30 : 26, 36, modulo(distance * 24, 5));
      return;
    }
    const rx = patch.naturalWidth * .42;
    const ry = patch.naturalHeight * .44;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(angle);
    ctx.drawImage(patch, -1.14, -1.14, 2.28, 2.28);
    ctx.restore();
  });
}

function paintRide(ctx, art, anchor, size, state, modeId, reduced) {
  const distance = travelDistance(state);
  const turn = reduced ? 0 : state.visualHeading;
  const settle = reduced || state.arrived ? 0 : Math.sin(distance * (modeId === 'truck' ? 4.3 : 6.1)) * size * .005;
  const side = turn < 0 ? 'left' : 'right';
  const view = Math.abs(turn) >= .36 && drawable(art.rides[side]) ? side : 'straight';
  const scale = size * (modeId === 'snow-tractor' || modeId === 'truck' ? .88 : .80) / 137;
  const bank = turn * (modeId === 'snowmobile' ? .084 : .040);
  contactShadow(ctx, anchor, size * .71, size * .113);
  for (const [rawX, rawY] of equipmentContacts[modeId][view]) {
    const x = (rawX - 200) * scale;
    const y = (rawY - 235) * scale;
    contactShadow(ctx, { x: anchor.x + x * Math.cos(bank) - y * Math.sin(bank), y: anchor.y + y * Math.cos(bank) + x * Math.sin(bank) + size * .025 },
      size * .22, size * .052);
  }
  ctx.save();
  ctx.translate(anchor.x, anchor.y + settle);
  ctx.rotate(bank);
  ctx.scale(scale, scale);
  ctx.translate(-200, -235);
  ctx.drawImage(art.rides[view], 0, 0);
  if (!reduced) {
    if (wheelHubs[modeId]) paintWheels(ctx, art.drive[view], modeId, view, distance);
    else paintBelt(ctx, art.drive[view], distance, view, modeId);
  }
  ctx.restore();
}

function paintWalker(ctx, art, state, project, distance, size, reduced) {
  if (state.drill) return;
  const recovery = state.recovery;
  const lane = recovery?.lane ?? state.visualLane;
  const anchor = project.point(distance, lane);
  if (recovery) {
    paintIceOpening(ctx, art.broken, anchor, size * 1.4, true);
    const lift = (recovery.pulls / 6) * size * .38;
    ctx.save();
    ctx.beginPath();
    ctx.rect(anchor.x - size, anchor.y - size * 1.7, size * 2, size * 1.73);
    ctx.clip();
    drawSprite(ctx, art.recover, { x: anchor.x, y: anchor.y + size * .67 - lift }, size * 1.20, .48, .97);
    ctx.restore();
    return;
  }
  if (state.arrived || state.paused || state.encounter || reduced) {
    contactShadow(ctx, anchor, size * .29, size * .085);
    drawSprite(ctx, drawable(art.walk[0]) ? art.walk[0] : art.rider, anchor, size, .5, .94);
    return;
  }
  const turn = state.visualHeading;
  if (Math.abs(turn) > .39 && drawable(art.walk[turn < 0 ? 4 : 5])) {
    contactShadow(ctx, anchor, size * .29, size * .085);
    drawSprite(ctx, art.walk[turn < 0 ? 4 : 5], anchor, size, .5, .94);
  } else if (drawable(art.cycle)) {
    const pose = walkPose(distance);
    const scale = size / 448;
    const planted = project.point(distance + pose.plantAhead, lane);
    contactShadow(ctx, planted, size * .26, size * .085);
    ctx.drawImage(art.cycle, pose.index % 4 * 224, Math.floor(pose.index / 4) * 448, 224, 448,
      planted.x - 112 * scale, planted.y - pose.contactY * scale, 224 * scale, size);
  } else {
    contactShadow(ctx, anchor, size * .29, size * .085);
    const frame = [1, 2, 3, 2][Math.floor(distance / .45) % 4];
    drawSprite(ctx, drawable(art.walk[frame]) ? art.walk[frame] : art.rider, anchor, size, .5, .94);
  }
}

export function paintIceTravel(ctx, canvas, art, state, modeId, route, reduced) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const distance = travelDistance(state);
  const lane = state.visualLane - 1;
  const size = Math.min(h * .31, w * .51, 235);
  const project = groundProjection(w, h, distance, lane, Boolean(state.drill));
  paintLake(ctx, art, route, project, w, h, distance, lane, reduced);
  paintMarks(ctx, state, project, h, w, size);
  paintLandmarks(ctx, art, state, project, route, distance, size, reduced);
  const contact = project.point(distance, state.visualLane);
  if (!state.drill) {
    if (modeId === 'walk' || state.arrived) paintWalker(ctx, art, state, project, distance, size, reduced);
    else if (art.rides && drawable(art.rides.straight)) paintRide(ctx, art, contact, size, state, modeId, reduced);
    else drawSprite(ctx, art.rider, contact, size);
  }
  const diagnostics = globalThis.iceCrossingDiagnostics?.overlay;
  if (diagnostics?.contacts) paintAnchor(ctx, contact, 'ground contact', '#95f6d0');
  if (diagnostics?.events) {
    const status = state.drill ? `drill: ${state.drill.phase}` : state.recovery ? 'recovery'
      : state.encounter?.kind ?? (state.arrived ? 'arrival' : 'travel');
    paintAnchor(ctx, { x: 18, y: h * .39 }, status, '#fff7bf');
  }
}
