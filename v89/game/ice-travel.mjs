import { routeFor, vehicleById } from './ice-travel-catalog.mjs?v=hole-travel';
import { createTravelState, steerTravel, advanceTravel, travelProgress } from './ice-travel-engine.mjs';
import { paintIceTravel } from './ice-travel-art.mjs?v=travel-perspective';

const stylesheet = new URL('./ice-travel.css', import.meta.url).href;
function ensureStyles() {
  if (document.querySelector('link[data-ice-travel-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = stylesheet;
  link.dataset.iceTravelStyle = '';
  document.head.append(link);
}

function loadTravelArt(route, modeId) {
  const load = path => {
    const image = new Image();
    image.src = new URL(path, import.meta.url).href;
    return image;
  };
  return {
    background: load(route.backdrop),
    rider: load(`../assets/fishing/travel/${modeId}.webp`),
    cycle: modeId === 'walk' ? load('../assets/fishing/travel/walk-cycle.webp') : null,
    props: Object.fromEntries(['tent', 'angler', 'coin'].map(name =>
      [name, load(`../assets/fishing/travel/${name}.webp`)])),
  };
}

/** Show the crossing. The caller owns the destination and the durable arrival transaction. */
export function runIceTravel({ cell, from, modeId, arrivalCoins, applyArrival }) {
  const route = routeFor(cell, modeId, from);
  const vehicle = vehicleById(modeId);
  if (!route || !vehicle || !Number.isFinite(route.durationMs) || route.durationMs <= 0) {
    return Promise.resolve({ result: 'rejected', message: 'This trip is unavailable.' });
  }
  ensureStyles();
  const state = createTravelState({ ...route, distance: route.courseDistance, cellId: cell.id, modeId });
  const dialog = document.createElement('dialog');
  dialog.className = 'ice-travel';
  dialog.setAttribute('aria-label', 'Crossing the ice');
  dialog.innerHTML = `<div class="ice-travel-scene">
    <canvas aria-hidden="true"></canvas>
    <div class="ice-travel-controls" data-controls>
      <div class="ice-travel-top">
        <div class="ice-travel-ticket">
          <strong class="ice-travel-destination" data-destination></strong>
          <span data-context></span>
          <div class="ice-travel-progress"><progress aria-label="Trip progress" max="100" value="0"></progress><span data-percent>0%</span></div>
          <span class="ice-travel-counter" data-counter ${route.maxCoins ? '' : 'hidden'}> <span class="ice-travel-coin" aria-hidden="true">●</span> <strong data-count>0</strong> / ${route.maxCoins} coins</span>
        </div>
        <button type="button" data-pause>Pause</button>
      </div>
      <p class="ice-travel-cue" data-cue></p>
      <p class="ice-travel-feedback" data-feedback role="status"></p>
      <div class="ice-travel-steering">
        <button type="button" data-left aria-label="Steer left" aria-keyshortcuts="ArrowLeft"><span aria-hidden="true">❮</span>Left</button>
        <button type="button" data-right aria-label="Steer right" aria-keyshortcuts="ArrowRight"><span aria-hidden="true">❯</span>Right</button>
      </div>
    </div>
    <div class="ice-travel-overlay" data-overlay hidden>
      <section class="ice-travel-card" aria-labelledby="ice-travel-title">
        <h2 id="ice-travel-title" data-title tabindex="-1"></h2>
        <p data-message role="status"></p>
        <div class="ice-travel-card-actions">
          <button type="button" data-resume>Resume</button>
          <button type="button" data-retry hidden>Retry arrival</button>
          <button type="button" data-continue hidden>Continue</button>
          <button type="button" data-back>Back to map</button>
        </div>
      </section>
    </div>
  </div>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const art = loadTravelArt(route, modeId);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const elements = Object.fromEntries(
    ['controls', 'overlay', 'title', 'message', 'resume', 'retry', 'back', 'continue', 'left', 'right',
      'pause', 'cue', 'feedback', 'counter', 'count', 'percent'].map(name => [name, $(`[data-${name}]`)]));
  const { controls, overlay, title, message, resume, retry, back, continue: onward,
    left, right, pause: pauseButton, cue, feedback, counter, count, percent } = elements;
  const progressBar = $('progress');
  $('[data-destination]').textContent = `To ${cell.id}`;
  $('[data-context]').textContent = [cell.depthFt ? `${cell.depthFt} ft` : '', cell.habitat, vehicle.label].filter(Boolean).join(' · ');
  cue.textContent = modeId === 'walk' ? 'Steer around anglers, camps and pale cracks.' : 'Steer around camps and anglers. Pick up coins on the way.';
  let phase = 'travel';
  let last = null, frame = 0, closeTimer = 0;
  let lastPercent = 0, lastCoins = 0, lastBump = 0, lastRecovery = null;
  let feedbackUntil = 0;
  let warnedPatch = null;
  let pausedFocus;
  let blockedMessage;
  const previousFocus = document.activeElement;

  return new Promise(resolve => {
    function finish(result, text) {
      if (phase === 'settled') return;
      phase = 'settled';
      cancelAnimationFrame(frame);
      clearTimeout(closeTimer);
      document.removeEventListener('visibilitychange', visibility);
      if (dialog.open) dialog.close();
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(text ? { result, message: text } : { result });
    }

    function showOverlay(next, heading, body, buttons) {
      phase = next;
      controls.inert = true;
      overlay.hidden = false;
      title.textContent = heading;
      message.textContent = body;
      for (const button of [resume, retry, onward, back]) button.hidden = !buttons.includes(button);
      (buttons[0] ?? title).focus();
    }

    function pause(hidden = false) {
      if (phase !== 'travel') return;
      pausedFocus = controls.contains(document.activeElement) ? document.activeElement : pauseButton;
      state.paused = true;
      showOverlay('paused', 'Paused', hidden ? 'You left the crossing. Resume when you’re ready.' : 'Your trip is paused.', [resume, back]);
    }

    function unpause() {
      if (phase !== 'paused' || document.hidden) return;
      phase = 'travel';
      state.paused = false;
      last = null;
      overlay.hidden = true;
      controls.inert = false;
      (pausedFocus ?? pauseButton).focus();
    }

    function armSuccess() {
      clearTimeout(closeTimer);
      if (!document.hidden) closeTimer = setTimeout(() => finish('arrived'), 2000);
    }

    function visibility() {
      if (document.hidden) pause(true);
      if (phase === 'success') armSuccess();
    }

    function keys(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (phase === 'travel') pause();
        else if (phase === 'paused') unpause();
        return;
      }
      if (phase !== 'travel') {
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const available = [resume, retry, onward, back].filter(button => !button.hidden);
        event.preventDefault();
        const index = available.indexOf(document.activeElement);
        const next = index < 0 ? (event.shiftKey ? available.at(-1) : available[0])
          : available[(index + (event.shiftKey ? -1 : 1) + available.length) % available.length];
        (next ?? title).focus();
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }

    function move(direction) {
      if (phase !== 'travel' || state.recovery || state.arrived) return;
      steerTravel(state, direction);
      cue.hidden = true;
    }

    async function arrive() {
      if (!state.arrived || !['travel', 'retry'].includes(phase)) return;
      showOverlay('pending', `Arriving at ${cell.id}`, 'Checking your fishing spot…', []);
      let result;
      try { result = await applyArrival({ coins: state.coins }); }
      catch { result = { status: 'retry' }; }
      if (phase !== 'pending') return;
      if (result?.status === 'arrived') {
        const amount = Number.isFinite(result.creditedCoins) ? result.creditedCoins : state.coins;
        const wallet = Number.isFinite(result.balance) ? ` · ${result.balance} coins in wallet` : '';
        const receipt = route.maxCoins ? `${amount} ${amount === 1 ? 'coin' : 'coins'} banked${wallet}` : 'Your fishing spot is ready.';
        showOverlay('success', `Arrived at ${cell.id}`, receipt, [onward]);
        armSuccess();
      } else if (result?.status === 'rejected') {
        blockedMessage = result.message || 'This fishing spot is no longer available.';
        const heading = result.reason === 'stale-day' ? 'Fishing day changed'
          : result.reason === 'stale-save' ? 'Fishing save changed' : `${cell.id} is unavailable`;
        showOverlay('blocked', heading, blockedMessage, [back]);
      } else {
        showOverlay('retry', `Couldn’t reach ${cell.id}`, `${result?.message || 'The arrival could not be confirmed.'} Retry this arrival or go back to the map.`, [retry, back]);
      }
    }

    left.addEventListener('click', () => move(-1));
    right.addEventListener('click', () => move(1));
    pauseButton.addEventListener('click', () => pause());
    resume.addEventListener('click', unpause);
    retry.addEventListener('click', arrive);
    back.addEventListener('click', () => {
      if (phase === 'paused' || phase === 'retry') finish('back');
      if (phase === 'blocked') finish('rejected', blockedMessage);
    });
    onward.addEventListener('click', () => { if (phase === 'success') finish('arrived'); });
    dialog.addEventListener('cancel', event => { event.preventDefault(); pause(); });
    dialog.addEventListener('keydown', keys);
    document.addEventListener('visibilitychange', visibility);
    dialog.showModal();
    if (arrivalCoins !== undefined) {
      state.elapsed = route.durationMs;
      state.coins = arrivalCoins;
      state.arrived = true;
      updateDisplay(performance.now());
      void arrive();
    } else {
      left.focus();
      if (document.hidden) pause(true);
    }

    function showFeedback(text, now, recover = false) {
      cue.hidden = true;
      feedback.textContent = text;
      feedback.dataset.recovery = String(recover);
      feedbackUntil = now + 1500;
    }

    function updateDisplay(now) {
      const progress = travelProgress(state);
      const percentage = Math.min(100, Math.floor(progress * 100 + 1e-8));
      if (state.elapsed >= 6000) cue.hidden = true;
      if (percentage !== lastPercent) {
        lastPercent = percentage;
        progressBar.value = percentage;
        percent.textContent = percentage + '%';
      }
      if (state.coins !== lastCoins) {
        lastCoins = state.coins;
        count.textContent = state.coins;
        counter.setAttribute('aria-label', `Coins collected, ${state.coins} of ${route.maxCoins}`);
        showFeedback('Coin collected', now);
      }
      if (state.bumpMs > lastBump) showFeedback('Bump! Keep going', now);
      lastBump = state.bumpMs;

      if (state.recovery !== lastRecovery) {
        if (state.recovery) {
          cue.hidden = true;
          showFeedback('The ice broke. Climbing back onto solid ice…', now, true);
        } else {
          showFeedback('Back on solid ice. Keep going.', now);
        }
        const disabled = String(Boolean(state.recovery));
        left.setAttribute('aria-disabled', disabled);
        right.setAttribute('aria-disabled', disabled);
        lastRecovery = state.recovery;
      }

      if (!state.recovery && motion.matches) {
        const patch = state.objects.find(object => object.kind === 'thin-ice' && !object.resolved &&
          (object.at - progress) * route.durationMs <= 2100);
        if (patch && patch !== warnedPatch) {
          warnedPatch = patch;
          cue.hidden = true;
          showFeedback(`Thin ice ahead · ${['left', 'middle', 'right'][patch.lane]} lane`, now);
          feedbackUntil = now + 2100;
        }
      }
      if (!state.recovery && now > feedbackUntil && feedback.textContent) feedback.textContent = '';
    }

    function draw(now) {
      if (phase === 'settled') return;
      const dt = last === null ? 0 : Math.max(0, Math.min(100, now - last));
      last = now;
      if (phase === 'travel' && !document.hidden) {
        advanceTravel(state, dt);
        updateDisplay(now);
        const nearContact = state.objects.some(object => !object.resolved &&
          (object.at - travelProgress(state)) * route.durationMs < 180);
        state.visualLane = motion.matches || nearContact || state.recovery
          ? state.lane
          : state.visualLane + (state.lane - state.visualLane) * Math.min(1, dt / vehicle.turnMs);
      }
      if (ctx) paintIceTravel(ctx, canvas, art, state, modeId, route, motion.matches);
      if (state.arrived && phase === 'travel') void arrive();
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  });
}
