import { routeFor, vehicleById } from './ice-travel-catalog.mjs';
import { createTravelState, steerTravel, advanceTravel } from './ice-travel-engine.mjs';

const stylesheet = new URL('./ice-travel.css', import.meta.url).href;
function ensureStyles() {
  if (!document.querySelector('link[data-ice-travel-style]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = stylesheet; link.dataset.iceTravelStyle = '';
    document.head.append(link);
  }
}

/** Show the crossing. The caller owns the destination and the durable arrival transaction. */
export function runIceTravel({ cell, modeId, applyArrival }) {
  const route = routeFor(cell, modeId);
  const vehicle = vehicleById(modeId);
  if (!route || !vehicle || !Number.isFinite(route.durationMs) || route.durationMs <= 0) {
    return Promise.resolve({ result: 'rejected', message: 'This trip is unavailable.' });
  }
  ensureStyles();
  const state = createTravelState({ ...route, cellId: cell.id });
  const dialog = document.createElement('dialog');
  dialog.className = 'ice-travel';
  dialog.setAttribute('aria-label', 'Crossing the ice');
  dialog.innerHTML = `<div class="ice-travel-scene">
    <canvas aria-hidden="true"></canvas>
    <div class="ice-travel-top"><span class="ice-travel-counter" aria-live="polite"><span class="ice-travel-coin" aria-hidden="true">●</span> <strong data-count>0</strong> / ${route.maxCoins}</span><span class="ice-travel-destination"></span><button type="button" data-pause>Pause</button></div>
    <div class="ice-travel-cue" data-cue>Steer left or right to avoid camps and holes</div>
    <div class="ice-travel-feedback" data-feedback role="status" aria-live="polite"></div>
    <div class="ice-travel-steering"><button type="button" data-left aria-label="Steer left">❮</button><button type="button" data-right aria-label="Steer right">❯</button></div>
    <div class="ice-travel-overlay" data-overlay hidden><div class="ice-travel-card"><h2 data-title></h2><p data-message role="status" aria-live="polite"></p><div><button type="button" data-resume>Resume</button><button type="button" data-retry hidden>Retry arrival</button><button type="button" data-continue hidden>Continue</button><button type="button" data-back>Back to map</button></div></div></div>
  </div>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const canvas = $('canvas'); const ctx = canvas.getContext('2d');
  const background = new Image(); background.src = new URL(route.backdrop || '../assets/fishing/outings/mille-lacs-horizon.webp', import.meta.url).href;
  const rider = new Image(); rider.src = new URL(`../assets/fishing/travel/${modeId}.webp`, import.meta.url).href;
  const props = Object.fromEntries(['tent', 'hole', 'angler', 'coin'].map(name => { const image = new Image(); image.src = new URL(`../assets/fishing/travel/${name}.webp`, import.meta.url).href; return [name, image]; }));
  $('.ice-travel-destination').textContent = `To ${cell.id}`;
  $('.ice-travel-counter').setAttribute('aria-label', `Coins collected, 0 of ${route.maxCoins}`);
  const overlay = $('[data-overlay]'), title = $('[data-title]'), message = $('[data-message]');
  const resume = $('[data-resume]'), retry = $('[data-retry]'), back = $('[data-back]'), onward = $('[data-continue]');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let last = 0, frame = 0, settled = false, pending = false, shownCue = true, closeTimer = 0;
  let lastCoins = 0, lastBump = 0, feedbackUntil = 0;
  const previousFocus = document.activeElement;
  return new Promise(resolve => {
    function finish(result, text) {
      if (settled) return; settled = true;
      cancelAnimationFrame(frame); clearTimeout(closeTimer); document.removeEventListener('keydown', keys);
      if (dialog.open) dialog.close(); dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(text ? { result, message: text } : { result });
    }
    function pause() {
      if (pending || state.arrived) return;
      state.paused = true; overlay.hidden = false;
      title.textContent = 'Paused'; message.textContent = 'Your trip is paused.';
      resume.hidden = false; retry.hidden = true; back.hidden = false; onward.hidden = true; resume.focus();
    }
    function unpause() {
      state.paused = false; overlay.hidden = true; last = 0; $('[data-pause]').focus();
    }
    function keys(event) {
      if (event.key === 'Escape') { event.preventDefault(); if (!state.paused) pause(); else if (!state.arrived) unpause(); return; }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault(); if (!state.paused && !state.arrived) move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    function move(dir) {
      steerTravel(state, dir); if (shownCue) { $('[data-cue]').hidden = true; shownCue = false; }
    }
    async function arrive() {
      if (pending || settled) return;
      pending = true; overlay.hidden = false; title.textContent = 'Arriving';
      message.textContent = 'Checking your fishing spot…'; resume.hidden = true; retry.hidden = true; back.hidden = true; onward.hidden = true;
      try {
        const result = await applyArrival({ coins: state.coins });
        if (settled) return;
        if (result?.status === 'arrived') {
          const amount = Number.isFinite(result.creditedCoins) ? result.creditedCoins : state.coins;
          const wallet = Number.isFinite(result.balance) ? ` · ${result.balance} coins in wallet` : '';
          title.textContent = 'Arrived';
          message.textContent = `${amount} ${amount === 1 ? 'coin' : 'coins'} banked${wallet}`;
          onward.hidden = false; onward.focus(); closeTimer = setTimeout(() => finish('arrived'), 2000);
          return;
        }
        if (result?.status === 'rejected') return finish('rejected', result.message || 'This fishing spot is no longer available.');
        title.textContent = 'Could not finish the trip';
        message.textContent = `${result?.message || 'The arrival could not be confirmed.'} Try again to check the same trip, or reload to return to your saved Campaign.`;
      } catch {
        if (settled) return;
        title.textContent = 'Could not finish the trip'; message.textContent = 'The arrival could not be confirmed. Try again to check the same trip, or reload to return to your saved Campaign.';
      } finally { pending = false; }
      retry.hidden = false; retry.focus();
    }
    $('[data-left]').addEventListener('click', () => move(-1));
    $('[data-right]').addEventListener('click', () => move(1));
    $('[data-pause]').addEventListener('click', pause);
    resume.addEventListener('click', unpause);
    retry.addEventListener('click', arrive);
    back.addEventListener('click', () => { if (!pending) finish('back'); });
    onward.addEventListener('click', () => finish('arrived'));
    dialog.addEventListener('cancel', event => { event.preventDefault(); pause(); });
    document.addEventListener('keydown', keys);
    dialog.showModal(); $('[data-left]').focus();
    function draw(now) {
      if (settled) return;
      const dt = last ? Math.min(100, now - last) : 0; last = now;
      advanceTravel(state, dt);
      if (state.coins !== lastCoins) { lastCoins = state.coins; $('[data-count]').textContent = state.coins; $('.ice-travel-counter').setAttribute('aria-label', `Coins collected, ${state.coins} of ${route.maxCoins}`); $('[data-feedback]').textContent = 'Coin collected'; feedbackUntil = now + 1200; }
      if (state.bumpMs > lastBump) { $('[data-feedback]').textContent = 'Bump! Keep going'; feedbackUntil = now + 1200; }
      lastBump = state.bumpMs;
      if (now > feedbackUntil) $('[data-feedback]').textContent = '';
      state.visualLane = reduced ? state.lane : state.visualLane + (state.lane - state.visualLane) * Math.min(1, dt / (vehicle.turnMs || 275));
      paint(ctx, canvas, background, rider, props, state, modeId, route);
      if (state.arrived && !pending && overlay.hidden) arrive();
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  });
}

// Silhouettes are deliberately isolated here for replacement with approved driver art.
function paint(ctx, canvas, background, rider, props, state, modeId, route) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#a9b6c2'; ctx.fillRect(0, 0, w, h);
  if (background.complete && background.naturalWidth) {
    const scale = Math.max(w / background.naturalWidth, h / background.naturalHeight);
    const bw = background.naturalWidth * scale, bh = background.naturalHeight * scale;
    ctx.drawImage(background, (w - bw) * (0.5 + 0.45 * Math.max(-1, Math.min(1, route.viewOffset || 0))), (h - bh) / 2, bw, bh);
  }
  const horizon = h * .53, bottom = h * .87, center = w / 2;
  // Tapered, uneven snow ruts converge toward the chosen spot.
  for (const side of [-1, 1]) {
    const point = (t, edge) => {
      const spread = (w * .003 + t * w * .009) * edge;
      const rough = Math.sin(t * 73 + side * 4) * t * w * .002;
      return [center + side * (w * .025 + t * w * .295) + spread + rough, horizon + t * (h - horizon)];
    };
    for (const [factor, color] of [[1.7, 'rgba(89,105,126,.24)'], [1, 'rgba(241,245,249,.46)']]) {
      ctx.fillStyle = color; ctx.beginPath();
      for (let n = 0; n <= 20; n++) { const [x,y] = point(n/20, -factor); if (!n) ctx.moveTo(x,y); else ctx.lineTo(x,y); }
      for (let n = 20; n >= 0; n--) { const [x,y] = point(n/20, factor); ctx.lineTo(x,y); }
      ctx.closePath(); ctx.fill();
    }
    for (let n = 2; n < 18; n++) {
      const t = n / 20, [x,y] = point(t, 0);
      ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(x - 1 - t * 2, y, 2 + t * 4, 1 + t * 3);
    }
  }
  ctx.fillStyle = '#e7842e'; ctx.fillRect(center, horizon - 30, 3, 32); ctx.beginPath(); ctx.moveTo(center + 3, horizon - 30); ctx.lineTo(center + 22, horizon - 23); ctx.lineTo(center + 3, horizon - 17); ctx.fill();
  const progress = state.elapsed / state.durationMs;
  if (progress < .05) {
    ctx.fillStyle = `rgba(75,86,91,${.23 * (1 - progress / .05)})`;
    ctx.beginPath(); ctx.moveTo(w * .15, h); ctx.lineTo(w * .4, h * .72); ctx.lineTo(w * .6, h * .72); ctx.lineTo(w * .85, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.fillText('OFFLOADING RAMP', 16, h * .68);
  }
  for (const object of state.objects) {
    if (object.resolved) continue;
    const distance = object.at - progress;
    if (distance < 0 || distance > .21) continue;
    const depth = 1 - distance / .21, x = center + (object.lane - 1) * w * (.04 + depth * .27), y = horizon + depth * (bottom - horizon);
    const size = 7 + depth * Math.min(w, h) * .065;
    const drawProp = (image, px, py, width, height) => {
      if (image.complete && image.naturalWidth) ctx.drawImage(image, px - width / 2, py - height, width, height);
    };
    if (object.kind === 'coin') drawProp(props.coin, x, y, size * 1.3, size * 1.3);
    else if (object.kind === 'hole') {
      drawProp(props.hole, x, y, size * 2.8, size * .95);
      drawProp(props.angler, x + size * 1.45, y - size * .06, size * 1.2, size * 1.1);
    } else {
      drawProp(props.tent, x, y, size * 2.8, size * 2.45);
      drawProp(props.angler, x + size * 1.8, y, size * 1.1, size);
    }
  }
  const px = center + (state.visualLane - 1) * w * .27, py = h * .84;
  if (rider.complete && rider.naturalWidth) {
    const maxWidth = Math.min(w * .36, h * .31);
    const maxHeight = Math.min(h * .28, w * .46);
    const scale = Math.min(maxWidth / rider.naturalWidth, maxHeight / rider.naturalHeight);
    const rw = rider.naturalWidth * scale, rh = rider.naturalHeight * scale;
    ctx.drawImage(rider, px - rw / 2, py - rh, rw, rh);
  }
}
