import { travelDistance, travelProgress } from './ice-travel-engine.mjs?v=travel-turns';

const halfStride = 1.45;
const atlas = { width: 224, height: 448, columns: 4 };
const nearContact = 400;
const contactStep = 4;

export function walkPose(distance) {
  const step = Math.floor(distance / halfStride);
  const phase = (distance - step * halfStride) / halfStride;
  const pose = Math.min(7, Math.floor(phase * 8));
  return {
    index: step % 2 * 8 + pose,
    contactY: nearContact + contactStep * pose,
    plantAhead: halfStride * (.5 - phase),
  };
}

const drawable = image => image?.complete && image.naturalWidth;

function projectGround(w, h, viewDistance, spriteScale) {
  const horizon = h * .47;
  const feet = h * .83;
  const span = feet - horizon;
  const slope = Math.min(span / viewDistance, spriteScale * 32 / halfStride);
  return (ahead, lane = 1) => {
    const u = Math.min(1, ahead / viewDistance);
    // Ease into the foreground so the ground at boot level uses the sprite's stance length.
    const intoScene = u >= 0 ? (slope * viewDistance * u + (span - slope * viewDistance) * u ** 2) : slope * ahead * (1 - u);
    const depth = 1 - u;
    const laneSpread = Math.min(w * .28, 225);
    return { x: w / 2 + (lane - 1) * laneSpread * (.16 + depth * .84), y: feet - intoScene, depth };
  };
}

let snowMarks;
function groundMarks() {
  snowMarks ??= ['#f8fcff', '#657e94'].map(color => {
    const image = document.createElement('canvas');
    image.width = 80;
    image.height = 80;
    const ctx = image.getContext('2d');
    const softEdge = ctx.createRadialGradient(40, 40, 0, 40, 40, 39);
    softEdge.addColorStop(0, color);
    softEdge.addColorStop(.45, color + 'bc');
    softEdge.addColorStop(1, color + '00');
    ctx.fillStyle = softEdge;
    ctx.fillRect(0, 0, 80, 80);
    return image;
  });
  return snowMarks;
}

function paintGround(ctx, project, distance, viewDistance, w, h) {
  const marks = groundMarks();
  const spacing = 1.1;
  const first = Math.floor((distance - viewDistance) / spacing);
  const last = Math.ceil((distance + viewDistance) / spacing);
  for (let row = last; row >= first; row--) {
    const ahead = row * spacing - distance;
    if (ahead > viewDistance) continue;
    for (let slot = -3; slot <= 3; slot++) {
      const drift = Math.sin(row * 91.39 + slot * 17.67);
      if (Math.abs(drift) < .16) continue;
      const { x, y, depth } = project(ahead + drift * .39, 1 + slot * .65 + drift * .30);
      if (y > h + 22 || depth <= 0) continue;
      const width = (8 + Math.min(w, h) * .062) * depth * (.25 + Math.abs(drift));
      const height = Math.max(.8, depth * (2.7 + Math.abs(drift) * 3.5));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(drift * .10 + slot * .013);
      ctx.globalAlpha = Math.min(.62, depth * .53);
      ctx.drawImage(marks[drift > 0 ? 0 : 1], -width / 2, -height / 2, width, height);
      ctx.restore();
    }
  }
}

function paintThinIce(ctx, x, y, size, depth, broken) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size * 1.10, size * .42);
  ctx.globalAlpha = broken ? .94 : .14 + depth ** .86 * .48;
  const pale = ctx.createRadialGradient(0, 0, .1, 0, 0, 1.55);
  pale.addColorStop(0, broken ? '#092b42' : '#f4fcff');
  pale.addColorStop(.73, broken ? '#24576d' : '#e7f6fd');
  pale.addColorStop(1, broken ? '#cce6ee' : '#c7e4ef');
  ctx.fillStyle = pale;
  ctx.beginPath();
  ctx.moveTo(-1.63, .03);
  ctx.bezierCurveTo(-1.67, -.38, -1.11, -.72, -.58, -.78);
  ctx.bezierCurveTo(-.32, -.88, -.18, -.61, .12, -.74);
  ctx.bezierCurveTo(.55, -.99, .85, -.68, 1.22, -.48);
  ctx.bezierCurveTo(1.62, -.26, 1.75, .22, 1.45, .42);
  ctx.bezierCurveTo(1.12, .65, .55, .92, .13, .77);
  ctx.bezierCurveTo(-.27, .68, -.63, .51, -.94, .53);
  ctx.bezierCurveTo(-1.31, .54, -1.57, .26, -1.63, .03);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = broken ? '#d2edf3' : '#53798d';
  ctx.lineWidth = broken ? .052 : .027 + .020 * depth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.43, .22);
  ctx.lineTo(-.58, .19);
  ctx.lineTo(-.16, -.23);
  ctx.lineTo(.08, -.14);
  ctx.lineTo(.32, -.37);
  ctx.lineTo(.96, -.55);
  ctx.moveTo(-.58, .19);
  ctx.lineTo(-.18, .41);
  ctx.lineTo(.20, .36);
  ctx.lineTo(.55, .70);
  ctx.moveTo(-.99, .23);
  ctx.lineTo(-1.16, -.05);
  ctx.lineTo(-1.24, -.33);
  ctx.moveTo(-.16, -.23);
  ctx.lineTo(-.37, -.51);
  ctx.lineTo(-.76, -.66);
  ctx.moveTo(.08, -.14);
  ctx.lineTo(.49, .11);
  ctx.lineTo(1.37, .16);
  ctx.moveTo(1.03, .13);
  ctx.lineTo(1.18, -.08);
  ctx.lineTo(1.24, -.30);
  ctx.stroke();
  ctx.restore();
}

function paintRider(ctx, rider, cycle, modeId, state, reduced, project, w, h, spriteScale, sizeAtContact) {
  const fall = state.recovery;
  const recoveryPhase = fall ? .29 + fall.pulls / 6 * .71 : 0;
  const climbing = recoveryPhase > .68;
  const lane = climbing ? fall.safeLane : fall?.lane ?? state.visualLane;
  const atFeet = project(0, lane);
  if (!fall && Math.abs(state.lane - state.visualLane) > .035) {
    const target = project(0, state.lane);
    ctx.strokeStyle = '#fae1a3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(target.x, target.y, Math.min(w, h) * .033, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (fall && (!climbing || reduced)) {
    const broken = project(0, fall.lane);
    paintThinIce(ctx, broken.x, broken.y, sizeAtContact, 1, true);
  }

  ctx.save();
  let drop = 0;
  if (fall && !reduced) {
    drop = Math.min(1, recoveryPhase / .29, (1 - recoveryPhase) / .32) * Math.min(h * .15, spriteScale * 220);
    ctx.beginPath();
    ctx.rect(0, 0, w, atFeet.y + (climbing ? 5 : 2));
    ctx.clip();
  }
  const turn = fall || reduced ? 0 : state.visualTurn;
  const lean = modeId === 'walk' ? .12 : .055;
  const yaw = modeId === 'walk' ? .09 : .16;
  function faceTurn(anchor) {
    ctx.translate(anchor.x, anchor.y + drop);
    if (!turn) return;
    ctx.rotate(turn * lean);
    // A small shear and foreshortening suggest yaw on the existing rear view.
    // Draw around the ground contact so the boots or tracks stay planted.
    ctx.transform(Math.cos(turn * .36), 0, -turn * yaw, 1, 0, 0);
  }
  if (modeId === 'walk' && !reduced && drawable(cycle)) {
    const pose = walkPose(travelDistance(state));
    const anchor = project(pose.plantAhead, lane);
    faceTurn(anchor);
    ctx.drawImage(cycle, pose.index % atlas.columns * atlas.width, Math.floor(pose.index / atlas.columns) * atlas.height,
      atlas.width, atlas.height, -atlas.width * spriteScale / 2,
      -pose.contactY * spriteScale, atlas.width * spriteScale, atlas.height * spriteScale);
  } else if (drawable(rider)) {
    const scale = Math.min(w * .36 / rider.naturalWidth, h * .28 / rider.naturalHeight, w * .46 / rider.naturalHeight);
    const rw = rider.naturalWidth * scale;
    const rh = rider.naturalHeight * scale;
    faceTurn(atFeet);
    ctx.drawImage(rider, -rw / 2, -rh, rw, rh);
  }
  ctx.restore();
}

export function paintIceTravel(ctx, canvas, { background, rider, cycle, props }, state, modeId, route, reduced) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#9eb2c0';
  ctx.fillRect(0, 0, w, h);
  if (drawable(background)) {
    const iceLine = h * .49;
    const shoreScale = Math.max(w / background.naturalWidth, h * .94 / background.naturalHeight);
    const shoreWidth = background.naturalWidth * shoreScale;
    const shoreHeight = background.naturalHeight * shoreScale;
    const focal = route.backdrop?.includes('shore-west') ? .25 : route.backdrop?.includes('shore-east') ? .68 : .5;
    const shoreX = Math.max(w - shoreWidth, Math.min(0, w / 2 - shoreWidth * (focal + (route.viewOffset || 0) * .04)));
    ctx.drawImage(background, shoreX, h * .47 - shoreHeight * .5, shoreWidth, shoreHeight);
    const ice = ctx.createLinearGradient(0, iceLine - 30, 0, h);
    ice.addColorStop(0, '#9eb2c000');
    ice.addColorStop(.38, '#9eb2c0d8');
    ice.addColorStop(.54, '#9aafbd');
    ice.addColorStop(1, '#7f98a8');
    ctx.fillStyle = ice;
    ctx.fillRect(0, iceLine - 30, w, h - iceLine + 30);
  }

  const progress = travelProgress(state);
  const distance = travelDistance(state);
  // Four seconds of ground at the established cruise speed.
  const viewDistance = Math.max(1, 4000 / state.durationMs * state.distance);
  const spriteScale = Math.min(h * .27, w * .43, 190) / atlas.height;
  const project = projectGround(w, h, viewDistance, spriteScale);
  if (!reduced) paintGround(ctx, project, distance, viewDistance, w, h);

  if (progress < .05) {
    ctx.fillStyle = `rgba(75,86,91,${.23 * (1 - progress / .05)})`;
    ctx.beginPath();
    ctx.moveTo(w * .15, h);
    ctx.lineTo(w * .4, h * .72);
    ctx.lineTo(w * .6, h * .72);
    ctx.lineTo(w * .85, h);
    ctx.closePath();
    ctx.fill();
  }
  const flag = project(viewDistance * .93);
  ctx.fillStyle = '#e7842e';
  ctx.fillRect(flag.x, flag.y - 25, 3, 25);
  ctx.beginPath();
  ctx.moveTo(flag.x + 3, flag.y - 25);
  ctx.lineTo(flag.x + 20, flag.y - 19);
  ctx.lineTo(flag.x + 3, flag.y - 13);
  ctx.fill();

  const drawProp = (image, x, y, width, height) => {
    if (drawable(image)) ctx.drawImage(image, x - width / 2, y - height, width, height);
  };
  const drawGrounded = (image, x, y, height, anchor = .5) => {
    if (!drawable(image)) return;
    const width = height * image.naturalWidth / image.naturalHeight;
    ctx.drawImage(image, x - width * anchor, y - height, width, height);
  };
  const sizeAtContact = 7 + Math.min(w, h) * .065;
  // Draw distant objects first so a close patch sits in front of the shore props.
  for (let i = state.objects.length - 1; i >= 0; i--) {
    const object = state.objects[i];
    if (object.resolved) continue;
    const ahead = (object.at - progress) * state.distance;
    if (ahead < 0 || ahead > viewDistance) continue;
    const { x, y, depth } = project(ahead, object.lane);
    if (object.kind === 'thin-ice') {
      paintThinIce(ctx, x, y, sizeAtContact * (.40 + depth * .58), depth, false);
      continue;
    }
    // The far haze keeps objects from popping in at the edge of the visible ice.
    ctx.globalAlpha = Math.min(1, depth * 7);
    const size = 7 + depth * (sizeAtContact - 7);
    if (object.kind === 'coin') drawProp(props.coin, x, y, size * 1.3, size * 1.3);
    else if (object.kind === 'hole') {
      drawGrounded(props.angler, x, y, size * 1.6, .43);
    } else {
      drawGrounded(props.tent, x, y, size * 2.45);
      drawGrounded(props.angler, x + size * 1.8, y, size * 1.6, .43);
    }
    ctx.globalAlpha = 1;
  }
  paintRider(ctx, rider, cycle, modeId, state, reduced, project, w, h, spriteScale, sizeAtContact);
}
