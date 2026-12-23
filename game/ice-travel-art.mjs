import { travelDistance, travelProgress } from './ice-travel-engine.mjs?v=visiting-cast';
import { visitingAngler, visitingAnglers } from './ice-travel-anglers.mjs?v=visiting-cast';
import { paintIceSurface } from './ice-surface.mjs?v=continuous-crossing';
import { paintRecovery } from './ice-recovery-art.mjs?v=v102';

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
const driveAnchors = {
  snowdog: { straight: [275, 140], left: [77, 152], right: [323, 152] },
  snowmobile: { straight: [200, 228], left: [235, 226], right: [160, 226] },
  car: { straight: [200, 228], left: [236, 226], right: [149, 226] },
  truck: { straight: [195, 228], left: [229, 226], right: [149, 226] },
  'snow-tractor': { straight: [200, 230], left: [230, 225], right: [175, 225] },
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
  // Keep the body anchored to the camera. The atlas already animates the
  // legs within each cell; moving the entire sprite with the planted foot
  // causes it to jump whenever the next foot takes over.
  return { index: step % 2 * 8 + pose, contactY: 400, plantAhead: 0 };
}

function image(path) {
  const source = new Image();
  source.src = new URL(path, import.meta.url).href;
  return source;
}

export function loadCrossingArt(route, modeId, auger = 'hand-auger', visitorId) {
  const load = name => image(`${spriteRoot}crossing/${name}.webp`);
  const visitorIds = visitorId ? [visitingAngler(visitorId).id] : visitingAnglers;
  const art = {
    panorama: image(route.panorama),
    portrait: image(route.portrait),
    background: image(route.backdrop),
    ice: load('lake-ice'),
    thin: load('thin-ice'),
    broken: load('broken-ice'),
    flag: load('flag'),
    hole: load('rival-hole'),
    marnie: load('marnie-0'),
    visitors: Object.fromEntries(visitorIds.map(id => [id, [0, 1, 2, 3].map(index => load(`${id}-${index}`))])),
    walk: ['idle', 'lift-right', 'passing', 'lift-left', 'left', 'right'].map(name => load(`walk-${name}`)),
    drill: load(`drill-${auger}`),
    bit: image(`../assets/fishing/augers/${auger}.webp`),
    recover: load('action-recover'),
    climb: image(`${spriteRoot}crossing/action-climb-rim.png`),
    rider: image(`${spriteRoot}${modeId}.webp`),
    shelters: { tent: image(`${spriteRoot}tent.webp`), 'ice-castle': image(`${spriteRoot}ice-castle.webp`) },
    interiors: { tent: image('../assets/fishing/camp/tent-interior.webp'), 'ice-castle': image('../assets/fishing/camp/ice-castle-interior.webp') },
  };
  if (modeId === 'walk') {
    art.sled = image(spriteRoot + 'loaded-sled.webp');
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

// The trip must not advance while its player and terrain are still invisible.
// A failed or stalled image releases the gate so the player can still travel.
export async function waitCrossingArt(art, modeId, portrait, timeoutMs = 5000, hasCamp = false) {
  const required = [portrait ? art.portrait : art.panorama, art.ice,
    modeId === 'walk' ? art.walk[0] : art.rides.straight];
  if (modeId === 'walk') required.push(art.sled);
  if (hasCamp) required.push(art.shelters.tent);
  const settled = Promise.all(required.map(image => {
    if (image.complete) return Promise.resolve(Boolean(image.naturalWidth));
    return new Promise(resolve => {
      image.addEventListener('load', () => resolve(true), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
    });
  }));
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
  const results = await Promise.race([settled, timeout]);
  clearTimeout(timer);
  return Boolean(results?.every(Boolean));
}

function groundProjection(w, h, distance, lane, drillFocus, drilling, stopLimit = h) {
  const horizon = h * .36;
  const stopY = Math.min(stopLimit, h * (w < h ? .57 : h < 460 ? .77 : .66));
  const feet = drilling ? h * .85 : lerp(h * .80, Math.max(horizon + 1, stopY), drillFocus);
  const nearWidth = Math.min(w * .162, h * .46);
  const focal = 8;
  const span = (feet - horizon) * focal;
  const center = lane * .23;
  return {
    horizon, feet, spread: nearWidth, width: w,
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
  const { horizon, feet, spread } = project;
  const lake = ctx.createLinearGradient(0, 0, 0, h);
  lake.addColorStop(0, '#9bb5cc');
  lake.addColorStop(.36, '#9ab1c6');
  lake.addColorStop(1, '#c1c8cf');
  ctx.fillStyle = lake;
  ctx.fillRect(0, 0, w, h);

  project.sunX = w * .8;
  const isPortrait = w / h < .92 && drawable(art.portrait);
  const photo = isPortrait ? art.portrait : drawable(art.panorama) ? art.panorama : art.background;
  if (drawable(photo)) {
    const focal = clamp((route.focal ?? .5) + (reduced ? 0 : lane * .045), .08, .92);
    const sourceRatio = photo.naturalWidth / photo.naturalHeight;
    const width = isPortrait ? Math.max(w * 1.035, h * 1.035 * sourceRatio) : Math.max(w * 1.22, h * 1.60);
    const plateHeight = isPortrait ? width / sourceRatio : h * 1.32;
    const top = horizon - plateHeight * (isPortrait ? .36 : route.shoreLine ?? .75);
    const x = lerp(0, w - width, focal);
    // Location of the low sun in the cropped lake paintings.
    const sourceSun = isPortrait ? (route.portrait?.includes('shore') ? .84 : .75)
      : ({ headland: .91, open: .82, bay: .86, reeds: .64 }[route.panorama?.split('shore-').pop().split('.')[0]] ?? .82);
    project.sunX = x + width * sourceSun;
    // Move the complete shore painting as a unit behind the ice plane.
    ctx.drawImage(photo, x, top, width, plateHeight);
  }

  if (!drawable(art.ice)) return;
  if (paintIceSurface(ctx, art.ice, { w, h, horizon, feet, spread, distance, lane, reduced })) return;

  // Without WebGL, project horizontal slices of the same texture from the
  // horizon. The distance clock and perspective match the props above it.
  ctx.save();
  const stripHeight = Math.max(2, h / 180);
  const textureWidth = art.ice.naturalWidth;
  const textureHeight = art.ice.naturalHeight;
  for (let y = horizon; y < h; y += stripHeight) {
    const perspective = Math.max(.01, (y - horizon) / (feet - horizon));
    const ahead = 8 / perspective - 8;
    const sourceY = modulo(((reduced ? 0 : distance) + ahead) / 20, 1) * textureHeight;
    const tileWidth = Math.max(24, spread * perspective * 4.2);
    const offset = modulo(w / 2 - lane * .23 * spread * perspective, tileWidth);
    for (let x = offset - tileWidth; x < w; x += tileWidth) {
      ctx.drawImage(art.ice, 0, sourceY, textureWidth, 1, x, y, tileWidth + 1, stripHeight + 1);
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
  shade.addColorStop(0, '#192c45a3');
  shade.addColorStop(.58, '#243d5c50');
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
  for (const mark of state.marks) {
    const sides = walking ? [mark.side] : ['snowdog', 'snowmobile'].includes(state.modeId) ? [0] : [-1, 1];
    const rearWidth = { car: 175, truck: 184, 'snow-tractor': 158 }[state.modeId] ?? 0;
    const vehicleScale = rideScale(size, project.spread, state.modeId);
    const separation = walking ? size * .103 / project.spread : rearWidth * vehicleScale / (2 * project.spread);
    for (const side of sides) {
      const position = project.point(mark.distance, mark.lane + side * separation);
      if (position.y > h + 13 || position.x < -12 || position.x > w + 12) continue;
      const scale = size * clamp(position.depth, .4, 1.6);
      ctx.save();
      ctx.translate(position.x, position.y);
      ctx.rotate(-mark.turn * .64 + side * .06);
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
        const width = scale * (side === 0 ? .19 : tracked ? .086 : .061);
        const length = scale * (tracked ? .091 : .077);
        ctx.fillStyle = '#53698421';
        ctx.beginPath();
        ctx.ellipse(0, 0, width * .55, length * .55, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let lug = -2; lug <= 2; lug++) {
          const y = lug * length * .19;
          ctx.strokeStyle = lug % 2 ? '#eef2ee59' : '#475f7a60';
          ctx.lineWidth = Math.max(.8, scale * (tracked ? .007 : .004));
          ctx.beginPath();
          ctx.moveTo(-width * .42, y - length * .034);
          ctx.lineTo(-width * .06, y + length * .015);
          ctx.moveTo(width * .015, y + length * .010);
          ctx.lineTo(width * .43, y - length * .024);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
}

function paintIceOpening(ctx, sprite, point, size, hazard = false, maxWidth = Infinity) {
  ctx.save();
  ctx.translate(point.x, point.y);
  const width = Math.min(maxWidth, size * (hazard ? .9 : .55));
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

// Visitors are off the track. Stop short of their footprint and leave a
// shoulder outside the closest steering lane, including room for tow lines.
function visitorPosition(project, object, distance, ahead, size, walking) {
  const camp = object.kind === 'camp';
  const side = camp ? -1 : 1;
  const edge = project.point(distance, 1 + side);
  const gap = walking ? (camp ? .41 : .34) : (camp ? 1.06 : 1.15);
  // Size against the outermost lane, not the live steering position. A
  // turn should pan the scene without making the tent grow or shrink.
  const bias = walking ? .21 : 0;
  const shoulderWidth = (project.width / 2 - project.spread * (.5 + side * bias)) / size;
  const space = (shoulderWidth - gap - .05) / (camp ? 1.10 : .88);
  const depth = clamp(Math.min(space, 1 - size * (walking ? .53 : .66) / (project.feet - project.horizon)), .36, .74);
  const setback = 8 * (1 / depth - 1);
  const anchor = project.point(distance + ahead + setback, object.lane);
  const half = (camp ? .54 : .60) * anchor.depth;
  // Keep the full visitor visible through contact. Let it leave the
  // frame only once the traveler has passed its interaction point.
  const inset = size * ((camp ? .55 : .28) * depth + .035) * clamp(1 + ahead / 3.5);
  const passing = Math.max(0, -ahead) * .12;
  const shoulder = clamp(edge.x + side * size * (gap + half + passing), inset, project.width - inset);
  const perspective = 1 / (1 + Math.max(0, ahead - 6) / 20);
  anchor.x = lerp(project.width / 2, shoulder, perspective);
  return anchor;
}

function paintLandmarks(ctx, art, state, project, route, distance, size, reduced) {
  const renderTime = reduced ? 0 : state.sceneTime ?? state.elapsed;
  for (const object of [...state.objects].reverse()) {
    const position = object.at * state.distance;
    const ahead = position - distance;
    const visitor = object.kind === 'camp' || object.kind === 'hole';
    if (ahead < (visitor ? -3.5 : -1.1) || ahead > 32) continue;
    // Fade as the camera approaches and passes the scenery; projection
    // already carries it outward. Keep recovery clear. Opacity follows
    // travel distance in both motion modes, without adding movement.
    if (visitor && ahead < 0 && state.recovery) continue;
    const anchor = visitor ? visitorPosition(project, object, distance, ahead, size, state.modeId === 'walk')
      : project.point(position, object.lane);
    const exit = visitor ? clamp((1 - ahead) / 4.5) : 0;
    const easedExit = exit * exit * (3 - 2 * exit);
    const propSize = size * anchor.depth;
    if (object.kind === 'thin-ice') {
      // A crack warns about one lane. Keep its tips out of adjacent lanes
      // even when the phone camera is close to the walker.
      if (!state.recovery && !object.resolved) {
        // A single branching fissure runs ahead from the contact point on the
        // same ice plane, remaining visible when the walker covers the near edge.
        ctx.save();
        const edges = [
          project.point(position - .35, object.lane - .36),
          project.point(position + 2.0, object.lane - .45),
          project.point(position + 4.5, object.lane - .23),
          project.point(position + 4.7, object.lane + .20),
          project.point(position + 2.5, object.lane + .42),
          project.point(position - .35, object.lane + .34),
        ];
        ctx.beginPath();
        ctx.moveTo(edges[0].x, edges[0].y);
        for (const edge of edges.slice(1)) ctx.lineTo(edge.x, edge.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(224, 240, 244, .15)';
        ctx.fill();
        const fracture = [[4.5, -.18], [4.15, -.14], [3.9, -.05], [3.65, -.10],
          [3.4, -.16], [3.1, -.03], [2.9, .04], [2.6, -.01], [2.2, -.07],
          [1.85, .03], [1.5, .09], [1.15, .02], [.8, -.06], [.4, -.03], [0, 0]];
        const trace = points => {
          ctx.beginPath();
          points.forEach(([ahead, across], index) => {
            const point = project.point(position + ahead, object.lane + across);
            if (index) ctx.lineTo(point.x, point.y); else ctx.moveTo(point.x, point.y);
          });
        };
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        trace(fracture);
        ctx.strokeStyle = 'rgba(229, 243, 246, .40)';
        ctx.lineWidth = Math.max(1.2, size * .014);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(40, 78, 93, .65)';
        ctx.lineWidth = Math.max(.7, size * .007);
        ctx.stroke();
        trace([[3.4, -.16], [3.15, -.30], [2.8, -.33]]);
        ctx.stroke();
        trace([[1.5, .09], [1.8, .24], [2.05, .30]]);
        ctx.stroke();
        ctx.restore();
        paintIceOpening(ctx, art.thin, anchor, propSize * 1.35, true, .9 * project.spread * anchor.depth);
        // Bridge the transparent edge of the texture to the vector fissure.
        const join = project.point(position + .4, object.lane - .03);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(join.x, join.y);
        ctx.lineTo(anchor.x, anchor.y + propSize * .035);
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(.7, size * .007);
        ctx.strokeStyle = 'rgba(40, 78, 93, .65)';
        ctx.stroke();
        ctx.restore();
      }
      continue;
    }
    ctx.save();
    ctx.globalAlpha *= 1 - easedExit;
    if (object.kind === 'camp') {
      const stage = clamp(state.tentStage ?? 0, 0, 3);
      // The crossing shares the player's insulated pop-up shelter. Keep
      // Marnie in front, fastening the skirt at the edge of the ice.
      const tentSize = propSize * 1.10;
      castShadow(ctx, art.shelters.tent, anchor, project, tentSize, .49, .87);
      contactShadow(ctx, { x: anchor.x, y: anchor.y - tentSize * .035 }, tentSize * .51, tentSize * .105);
      contactShadow(ctx, { x: anchor.x - tentSize * .38, y: anchor.y + tentSize * .038 }, tentSize * .15, tentSize * .038);
      drawSprite(ctx, art.shelters.tent, anchor, tentSize, .49, .89);
      if (drawable(art.marnie)) {
        ctx.save();
        ctx.translate(anchor.x - tentSize * .50, anchor.y + tentSize * .05);
        const scale = tentSize / 316;
        ctx.scale(scale, scale);
        // Crop the assembly frame from the 295 x 292 kneeling pose.
        ctx.translate(0, -292);
        ctx.beginPath();
        const outline = [[0,194],[24,175],[53,149],[78,150],[82,126],[100,116],
          [126,142],[119,171],[109,182],[132,191],[132,214],[92,212],
          [127,272],[107,276],[86,244],[73,250],[80,284],[0,292]];
        for (const [x, y] of outline) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(art.marnie, 0, 0, 295, 292);
        ctx.restore();
      }
      if (stage === 3) drawSprite(ctx, art.flag, { x: anchor.x + tentSize * .39, y: anchor.y }, tentSize * .54);
    } else if (object.kind === 'hole') {
      const poseIndex = [0, 0, 1, 2, 3, 0][Math.floor(renderTime / 340) % 6];
      // Each visitor fishes the same opening with a line tied to its current pose.
      const holeAnchor = { x: anchor.x - propSize * .40, y: anchor.y + propSize * .015 };
      paintIceOpening(ctx, art.hole, holeAnchor, propSize * .66);
      const visitor = visitingAngler(object.angler);
      const guest = art.visitors?.[visitor.id]?.[poseIndex];
      castShadow(ctx, guest, anchor, project, propSize * .91, .62);
      contactShadow(ctx, { x: anchor.x - propSize * .018, y: anchor.y - propSize * .015 }, propSize * .33, propSize * .054);
      drawSprite(ctx, guest, anchor, propSize * .91, .62);
      if (drawable(guest)) {
        ctx.strokeStyle = '#e9f2f3bd';
        ctx.lineWidth = Math.max(.75, propSize * .011);
        ctx.beginPath();
        if (visitor.rodTips) {
          const [tipX, tipY] = visitor.rodTips[poseIndex];
          const scale = propSize * .91 / guest.naturalHeight;
          ctx.moveTo(anchor.x + scale * (tipX - guest.naturalWidth * .62),
            anchor.y + scale * (tipY - guest.naturalHeight));
        } else {
          ctx.moveTo(holeAnchor.x, anchor.y - [0.55, .68, .76, .60][poseIndex] * propSize);
        }
        ctx.quadraticCurveTo(holeAnchor.x + .025 * propSize, holeAnchor.y - .14 * propSize, holeAnchor.x, holeAnchor.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const target = project.point(state.distance, 1);
  if (state.pitchedShelter) {
    // The exterior covers the spot until we go inside to drill.
    const shelterBase = { x: target.x, y: target.y + size * .17 };
    const shelterHeight = size * 1.04;
    const base = { x: shelterBase.x, y: shelterBase.y - shelterHeight * (state.pitchedShelter === 'tent' ? .12 : .04) };
    castShadow(ctx, art.shelters[state.pitchedShelter], base, project, shelterHeight, .5, .88);
    contactShadow(ctx, base, size * .54, size * .08);
    drawSprite(ctx, art.shelters[state.pitchedShelter], shelterBase, shelterHeight);
  }
  const markerSize = state.drill ? Math.min(size * .41, project.width * .29) : Math.min(size * .82, Math.max(size * .16, size * target.depth));
  // The drilling scene paints its own opening. Never draw a second marker.
  if ((state.arrived || state.holeOpen) && !state.pitchedShelter && !state.drill) {
    if (state.holeOpen) paintIceOpening(ctx, art.hole, target, size * .34);
    else {
      ctx.fillStyle = '#f2f9ff';
      ctx.strokeStyle = '#63798d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(target.x, target.y, size * .095, size * .033, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
    }
  }
  if (drawable(art.flag)) {
    const flagBase = { x: target.x - (state.drill ? Math.min(size * .56, project.width * .39) : markerSize * .31), y: target.y + markerSize * .014 };
    castShadow(ctx, art.flag, flagBase, project, markerSize, .43);
    drawSprite(ctx, art.flag, flagBase, markerSize, .43);
  }
  if (state.drill) paintDrill(ctx, art, target, size, state.drill, reduced, project, state.sceneTime);
  if (globalThis.iceCrossingDiagnostics?.overlay.anchors) {
    paintAnchor(ctx, target, 'destination', '#f7ca62');
    for (const object of state.objects) {
      const at = object.at * state.distance;
      const anchor = object.kind === 'camp' || object.kind === 'hole'
        ? visitorPosition(project, object, distance, at - distance, size, state.modeId === 'walk')
        : project.point(at, object.lane);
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

// Each 384 × 640 pose has a shared shaft center (192), sole line
// (620) and its own painted coupling. Only the bit travels below the ice.
const coupling = { 'hand-auger': 368, 'cordless-auger': 363, 'brushless-auger': 370 };

function paintDrill(ctx, art, target, size, drill, reduced, project, now) {
  const cut = clamp(drill.depth / 100);
  const open = drill.phase === 'complete';
  const moving = !reduced && drill.pressed;
  const frame = reduced ? 0 : drill.animationFrame % 4;
  const sink = 70 * cut;
  const scale = size / 640;
  const floor = 654;
  const neck = coupling[drill.auger] ?? coupling['hand-auger'];
  const pose = art.drill;
  if (project) {
    castShadow(ctx, pose, { x: target.x, y: target.y - (floor - 620) * scale }, project, size, .5, 620 / 640);
  }
  ctx.save();
  ctx.translate(target.x, target.y - floor * scale);
  ctx.scale(scale, scale);
  contactShadow(ctx, { x: 0, y: 605 }, 240, 63);
  for (const x of [-120, 120]) contactShadow(ctx, { x, y: 614 }, 65, 22);

  // A shallow scuff grows into a bank of shavings. Keep the water covered
  // until breakthrough. The same painted rim is used at the fishing stop.
  contactShadow(ctx, { x: 0, y: floor + 4 }, 65 + 73 * cut, 15 + 29 * cut);
  const width = 132 + Math.sqrt(cut) * 104;
  const height = width * .37;
  if (drawable(art.hole)) {
    ctx.save();
    if (!open) {
      ctx.beginPath();
      ctx.rect(-width / 2, floor - height / 2, width, height);
      ctx.ellipse(0, floor, width * .265, height * .27, 0, 0, Math.PI * 2);
      ctx.clip('evenodd');
      ctx.globalAlpha = .56 + .44 * Math.sqrt(cut);
    }
    ctx.drawImage(art.hole, -width / 2, floor - height / 2, width, height);
    ctx.restore();
  }
  if (!open) {
    contactShadow(ctx, { x: 0, y: floor }, 12 + 52 * Math.sqrt(cut), 6 + 18 * cut);
  }

  // Keep the bit behind the near edge of the opening. The tackle sheets
  // contain four rotations in 240 × 350 cells, with the crank above y=150.
  if (drawable(art.bit)) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-80, 0);
    ctx.lineTo(80, 0);
    ctx.lineTo(80, floor - 5);
    ctx.quadraticCurveTo(0, floor + 30, -80, floor - 5);
    ctx.clip();
    ctx.drawImage(art.bit, frame * 240 + 66, 150, 108, 200,
      -62, neck - 6 + sink, 124, floor - neck + 17);
    ctx.restore();
  }
  if (drawable(pose)) {
    // The grip and jacket pivot about the metal coupling. As the angler
    // squats, project each thigh and shin between hip, knee and boot cuff.
    const rock = moving ? Math.sin(now / 78) * (drill.auger === 'hand-auger' ? .04 : .009) : 0;
    ctx.save();
    ctx.translate(0, neck + sink);
    ctx.rotate(rock);
    ctx.drawImage(pose, 0, 0, 384, neck + 4, -192, -neck, 384, neck + 4);
    ctx.restore();
    const knee = 441 + sink * .48;
    const cuff = 505;
    for (const side of [-1, 1]) {
      const sx = side < 0 ? 0 : 192;
      const dx = sx - 192;
      const hip = neck + sink + side * 100 * Math.sin(rock);
      const flex = side * cut * 8;
      ctx.save();
      ctx.translate(0, hip);
      ctx.transform(1, 0, flex / (knee - hip), 1, 0, 0);
      ctx.drawImage(pose, sx, neck, 192, 442 - neck, dx, 0, 192, knee - hip + 1);
      ctx.restore();
      ctx.save();
      ctx.translate(flex, knee);
      ctx.transform(1, 0, -flex / (cuff - knee), 1, 0, 0);
      ctx.drawImage(pose, sx, 441, 192, cuff - 440, dx, 0, 192, cuff - knee + 1);
      ctx.restore();
    }
    ctx.drawImage(pose, 0, cuff, 384, 640 - cuff, -192, cuff, 384, 640 - cuff);
  }

  // Cast chips outward from the cutting edge, then let them settle.
  if (!reduced && (moving || open || drill.chipFlight < 1)) {
    const burst = open ? clamp((now - drill.at) / 380) : drill.chipFlight;
    for (let i = 0; i < 22; i++) {
      const t = moving ? (now / 355 + i * .27) % 1 : burst;
      const x = (i % 2 ? -1 : 1) * (32 + t * (38 + i * 5));
      const y = floor + Math.sin(i * 19) * 20 - 4 * t * (1 - t) * (16 + i % 6 * (open ? 18 : 10));
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = open && i % 3 ? '#96d4ea' : '#f6fbff';
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + i % 5, 2 + i % 2, i + t * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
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

// Tint and soften once per source. Project each silhouette away from the
// painted sun, with its ground contact fixed in place. The stride atlas uses
// the same source rectangle as the corresponding live frame.
const castMasks = new WeakMap();
function castShadow(ctx, body, foot, project, height, pivotX = .5, pivotY = 1, frame) {
  if (!drawable(body) || typeof document === 'undefined') return;
  let mask = castMasks.get(body);
  if (!mask) {
    mask = document.createElement('canvas');
    mask.width = body.naturalWidth;
    mask.height = body.naturalHeight;
    const shade = mask.getContext('2d');
    shade.filter = `blur(${Math.max(1, (frame == null ? mask.height : 448) * .009)}px)`;
    shade.drawImage(body, 0, 0);
    shade.filter = 'none';
    shade.globalCompositeOperation = 'source-in';
    shade.fillStyle = '#162e50';
    shade.fillRect(0, 0, mask.width, mask.height);
    castMasks.set(body, mask);
  }
  const w = frame == null ? mask.width : 224;
  const h = frame == null ? mask.height : 448;
  const scale = height / h;
  const slope = clamp((project.sunX - foot.x) / (foot.y - project.horizon), -1.35, 1.35);
  ctx.save();
  ctx.globalAlpha *= .27;
  ctx.translate(foot.x, foot.y);
  ctx.transform(scale, 0, scale * .36 * slope, -scale * .36, 0, 0);
  const index = frame ?? 0;
  ctx.drawImage(mask, (index % 4) * w, Math.floor(index / 4) * h, w, h, -pivotX * w, -pivotY * h, w, h);
  ctx.restore();
}

function rideScale(size, spread, modeId) {
  const multiplier = modeId === 'snow-tractor' || modeId === 'truck' ? .73 : .67;
  return Math.min(size * multiplier, spread * 1.75) / 137;
}

function paintRide(ctx, art, anchor, size, project, state, modeId, reduced) {
  const { spread } = project;
  const distance = state.pathLength;
  const turn = reduced ? 0 : state.visualHeading;
  const settle = reduced || state.arrived ? 0 : Math.sin(distance * (modeId === 'truck' ? 4.3 : 6.1)) * size * .005;
  const side = turn < 0 ? 'left' : 'right';
  const view = Math.abs(turn) >= .36 && drawable(art.rides[side]) ? side : 'straight';
  const scale = rideScale(size, spread, modeId);
  const bank = turn * (modeId === 'snowmobile' ? .084 : .040);
  const [driveX, driveY] = driveAnchors[modeId][view];
  const contactPatches = equipmentContacts[modeId][view].map(([rawX, rawY]) => {
    const x = (rawX - driveX) * scale;
    const y = (rawY - driveY) * scale;
    return { x: anchor.x + x * Math.cos(bank) - y * Math.sin(bank),
      y: anchor.y + y * Math.cos(bank) + x * Math.sin(bank) + size * .006 };
  });
  const body = art.rides[view];
  const rearY = Math.max(...contactPatches.map(patch => patch.y));
  castShadow(ctx, body, { x: anchor.x, y: rearY }, project, body.naturalHeight * scale,
    driveX / body.naturalWidth, (driveY + (rearY - anchor.y) / scale) / body.naturalHeight);
  // Occlusion underneath the chassis spans the actual contact patches.
  const left = Math.min(...contactPatches.map(patch => patch.x));
  const right = Math.max(...contactPatches.map(patch => patch.x));
  contactShadow(ctx, { x: (left + right) / 2, y: rearY - size * .04 },
    (right - left) * .56 + size * .08, size * .11);
  for (const patch of contactPatches) {
    contactShadow(ctx, patch, size * .17, size * .033);
    contactShadow(ctx, patch, size * .098, size * .017);
    ctx.fillStyle = '#2d455faa';
    ctx.beginPath();
    ctx.ellipse(patch.x, patch.y, size * .092, size * .012, bank * .5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(anchor.x, anchor.y + settle);
  ctx.rotate(bank);
  ctx.scale(scale, scale);
  ctx.translate(-driveX, -driveY);
  ctx.drawImage(art.rides[view], 0, 0);
  if (!reduced) {
    if (wheelHubs[modeId]) paintWheels(ctx, art.drive[view], modeId, view, distance);
    else paintBelt(ctx, art.drive[view], distance, view, modeId);
  }
  ctx.restore();

  // The front lip of displaced snow meets the runner at the actual contact.
  for (const [index, patch] of contactPatches.entries()) {
    const width = size * (index === 0 && ['snowmobile', 'snowdog'].includes(modeId) ? .105 : .071);
    const rim = size * .010;
    ctx.fillStyle = '#5f768c95';
    ctx.beginPath();
    ctx.ellipse(patch.x, patch.y + rim * .45, width, rim * 1.15, bank * .5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dbe7ebac';
    ctx.lineWidth = Math.max(.8, rim * .42);
    ctx.beginPath();
    ctx.moveTo(patch.x - width * .93, patch.y + rim * .65);
    ctx.quadraticCurveTo(patch.x, patch.y + rim * 1.45, patch.x + width, patch.y + rim * .46);
    ctx.stroke();
  }
}

// Left mitten centers in the source art. The atlas cells are 224 × 448,
// while the idle, turn and alternate gait sprites are 320 × 320.
const mitten = [[102, 174], [103, 172], [101, 174], [99, 153], [105, 172], [101, 173]];
// Bottom opaque pixel of the left and right boots in each 224 × 448 cell.
const poseSoles = [[318,318], [318,317], [306,319], [319,318], [316,319], [318,315]];
const strideSoles = [
  [427,429], [409,415], [406,402], [410,392], [414,390], [418,394], [422,398], [426,402],
  [430,406], [416,401], [403,405], [407,409], [411,413], [415,417], [419,421], [423,425],
];
const strideGrip = [
  [30, 245], [31, 244], [32, 243], [33, 242], [34, 241], [33, 242], [32, 243], [31, 244],
  [30, 245], [29, 246], [28, 247], [27, 248], [26, 249], [27, 248], [28, 247], [29, 246],
];

export function sledRig(anchor, size, heading, approach, frame, index = 0) {
  const atlas = frame === 'cycle';
  const [handX, handY] = atlas ? strideGrip[index] : mitten[frame];
  const grip = {
    x: anchor.x + size * (atlas ? (handX - 112) / 448 : (handX - 160) / 320),
    y: anchor.y + size * (atlas ? (handY - 400) / 448 : handY / 320 - (frame ? .94 : 400 / 448)),
  };
  // Let the tub trail the turn and settle in front of the flag at the stop.
  const width = size * .54;
  const height = width * 320 / 384;
  const x = anchor.x - size * (.82 + heading * .055 * (1 - approach));
  const y = anchor.y + size * (.29 + approach * .27) - height;
  return { grip, x, y, width, height };
}

function towSled(ctx, art, anchor, size, heading, approach, frame, index, project) {
  const rig = sledRig(anchor, size, heading, approach, frame, index);
  const { grip, y, width, height } = rig;
  const x = Math.max(5, rig.x);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stroke = (weight, color) => {
    ctx.lineWidth = Math.max(.7, size * weight);
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  const rope = (start, end) => {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo((start.x + end.x) / 2, (start.y + end.y) / 2 + size * (.014 + approach * .035), end.x, end.y);
    stroke(.017, '#211914');
    stroke(.007, '#a07143');
  };
  const left = { x: grip.x - size * .058, y: grip.y - size * .013 };
  const right = { x: grip.x + size * .051, y: grip.y + size * .012 };
  castShadow(ctx, art.sled, { x: x + width * .5, y: y + height * .91 }, project, height, .5, .91);
  // The runners angle back from the bow to the broad rear lip.
  ctx.save();
  ctx.translate(x + width * .48, y + height * .76);
  ctx.rotate(-.52);
  contactShadow(ctx, { x: 0, y: 0 }, width * .64, height * .23);
  ctx.restore();
  contactShadow(ctx, { x: x + width * .28, y: y + height * .98 }, width * .31, height * .067);
  // The far line passes behind the load. The near line threads through
  // the visible bow eye. The glove is painted last, over the handle.
  rope(left, { x: x + width * .60, y: y + height * .17 });
  ctx.drawImage(art.sled, x, y, width, height);
  rope(right, { x: x + width * .95, y: y + height * .19 });
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  stroke(.033, '#271a12');
  stroke(.019, '#da913c');
  if (frame === 5 && drawable(art.walk[4])) {
    // Carry the left-turn sleeve behind the pack on the right turn so the
    // same hand stays on the grip even where the source pose hides that arm.
    const scale = size / 320;
    ctx.drawImage(art.walk[4], 88, 94, 55, 94,
      grip.x - 17 * scale, grip.y - 78 * scale, 55 * scale, 94 * scale);
  }
  ctx.restore();
}

function paintWalker(ctx, art, state, project, distance, size, reduced, approach) {
  if (state.drill) return;
  const recovery = state.recovery;
  const lane = recovery?.lane ?? state.visualLane;
  const position = project.point(distance, lane);
  const target = project.point(distance, 1);
  // Finish on the right of the marker, leaving room for both tow lines.
  const margin = art.rides ? .33 : .67;
  const anchor = { x: lerp(position.x, target.x + size * margin, approach), y: position.y };
  if (recovery) {
    const exitAnchor = project.point(distance, recovery.safeLane);
    paintRecovery(ctx, art, anchor, exitAnchor, size, recovery, reduced, walkPose(distance));
    return;
  }
  const still = state.arrived || state.paused || state.encounter || reduced;
  const turn = still ? 0 : state.visualHeading;
  const side = turn < 0 ? 4 : 5;
  const pose = walkPose(distance);
  const frame = still ? 0
    : Math.abs(turn) > .39 && drawable(art.walk[side]) ? side
    : drawable(art.cycle) ? 'cycle' : [1, 2, 3, 2][Math.floor(distance / .45) % 4];
  const sprite = frame === 'cycle' ? art.cycle : drawable(art.walk[frame]) ? art.walk[frame] : art.rider;
  if (!drawable(sprite)) return;
  // The atlas is anchored at the ankle. Ground the shadows at the moving
  // soles instead of sliding the entire body to follow the stride.
  const sole = frame === 'cycle' ? strideSoles[pose.index] : poseSoles[frame];
  const feet = sole.map((bottom, i) => ({
    x: anchor.x + size * (i ? .102 : -.102),
    y: anchor.y + size * (frame === 'cycle' ? (bottom - pose.contactY) / 448
      : bottom / 320 - (frame ? .94 : 400 / 448)),
  }));
  const ground = { x: anchor.x, y: Math.max(feet[0].y, feet[1].y) };
  castShadow(ctx, sprite, ground, project, size, .5, frame === 'cycle' ? Math.max(...sole) / 448 : .994,
    frame === 'cycle' ? pose.index : undefined);
  for (const foot of feet) contactShadow(ctx, foot, size * .099, size * .024);
  if (!art.rides && drawable(art.sled)) {
    towSled(ctx, art, anchor, size, turn, approach, frame, pose.index, project);
  }
  if (frame === 'cycle') {
    const scale = size / 448;
    ctx.drawImage(art.cycle, pose.index % 4 * 224, Math.floor(pose.index / 4) * 448, 224, 448,
      anchor.x - 112 * scale, anchor.y - pose.contactY * scale, 224 * scale, size);
  } else {
    drawSprite(ctx, sprite, anchor, size, .5, frame ? .94 : 400 / 448);
  }
}

export function paintIceTravel(ctx, canvas, art, state, modeId, route, reduced, sceneHeight = canvas.clientHeight) {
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
  const size = state.drill ? Math.min(sceneHeight * .76, w * .96, 510) : Math.min(h * .30, w * (modeId === 'walk' ? .37 : .25), 218);
  // Ease the framing into the drill view over the final part of the route,
  // using distance, not the arrival event, as the transition's clock.
  const t = clamp((travelProgress(state) - .80) / .20);
  const approach = t * t * (3 - 2 * t);
  // Bias the walking camera for the load on the player's left.
  const cameraLane = lerp((lane * .50 - (modeId === 'walk' ? .21 : 0)) / .23, 0, approach);
  // Leave space for the arrival controls in short landscape views.
  const stopLimit = modeId === 'walk' ? h - 116 - size * .56 : h;
  const project = groundProjection(w, sceneHeight, distance, cameraLane, approach, Boolean(state.drill), stopLimit);
  const interior = state.drill && state.pitchedShelter && art.interiors?.[state.pitchedShelter];
  if (interior) {
    // Both interiors meet the floor 75% down the artwork. Keep that seam
    // behind the boots even when a landscape viewport crops the ceiling.
    ctx.fillStyle = '#293d4b';
    ctx.fillRect(0, 0, w, h);
    if (drawable(interior)) {
      const iw = interior.naturalWidth, ih = interior.naturalHeight;
      const seam = sceneHeight * .61;
      const wallHeight = Math.max(seam, w * ih * .75 / iw);
      const width = wallHeight * iw / (ih * .75);
      const x = (w - width) / 2;
      ctx.drawImage(interior, 0, 0, iw, ih * .75, x, seam - wallHeight, width, wallHeight);
      ctx.drawImage(interior, 0, ih * .75, iw, ih * .25, x, seam - .5, width, h - seam + .5);
    }
    paintDrill(ctx, art, project.point(state.distance, 1), size, state.drill, reduced, null, state.sceneTime);
    return;
  }
  paintLake(ctx, art, route, project, w, h, distance, cameraLane, reduced);
  paintMarks(ctx, state, project, h, w, size);
  paintLandmarks(ctx, art, state, project, route, distance, size, reduced);
  const contact = project.point(distance, state.visualLane);
  if (!state.drill) {
    if (modeId === 'walk' || state.arrived) paintWalker(ctx, art, state, project, distance, size, reduced, approach);
    else if (art.rides && drawable(art.rides.straight)) paintRide(ctx, art, contact, size, project, state, modeId, reduced);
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
