import { routeFor, vehicleById } from './ice-travel-catalog.mjs?v=mille-lacs';
import { createTravelState, steerTravel, advanceTravel, advanceTravelVisual, pullUpTravel, travelProgress, nearbyEncounter, openTravelEncounter, recordTravelMarks } from './ice-travel-engine.mjs?v=visiting-cast';
import { visitingAngler } from './ice-travel-anglers.mjs?v=visiting-cast';
import { createDrillingDialog } from './drilling-dialog.mjs?v=v102';
import { paintIceTravel, loadCrossingArt, waitCrossingArt } from './ice-travel-art.mjs?v=v105';

const stylesheet = new URL('./ice-travel.css?v=v107', import.meta.url).href;
function ensureStyles() {
  if (document.querySelector('link[data-ice-travel-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = stylesheet;
  link.dataset.iceTravelStyle = '';
  document.head.append(link);
}

/** Show the crossing. The caller owns the destination and the durable arrival transaction. */
export function runIceTravel({ cell, from, modeId, arrivalCoins, applyArrival, getQuestLead, getRareLead, openTentPuzzle, getTentStage, getStopAction, openHole, openPersonalShelter, drillOptions = {}, atSpot = false }) {
  const route = routeFor(cell, modeId, from);
  const vehicle = vehicleById(modeId);
  if (!route || !vehicle || !Number.isFinite(route.durationMs) || route.durationMs <= 0) {
    return Promise.resolve({ result: 'rejected', message: 'This trip is unavailable.' });
  }
  ensureStyles();
  const state = createTravelState({ ...route, distance: route.courseDistance, cellId: cell.id, modeId });
  const dialog = document.createElement('dialog');
  dialog.className = 'ice-travel';
  dialog.dataset.mode = modeId;
  dialog.setAttribute('aria-label', 'Crossing the ice');
  dialog.innerHTML = `<div class="ice-travel-scene">
    <canvas aria-hidden="true"></canvas>
    <div class="ice-travel-controls" data-controls>
      <div class="ice-travel-top">
        <div class="ice-travel-ticket">
          <strong class="ice-travel-destination" data-destination></strong>
          <span data-context></span>
          <div class="ice-travel-progress"><progress aria-label="Trip progress" max="100" value="0"></progress><span data-percent>0%</span></div>

        </div>
        <button type="button" data-pause>Pause</button>
      </div>
      <p class="ice-travel-cue" data-cue></p>
      <p class="ice-travel-feedback" data-feedback role="status"></p>
      <div class="ice-travel-recovery" data-recovery hidden>
        <p id="ice-travel-recovery-help">The ice broke. Pull yourself up.</p>
        <p role="status" aria-live="polite" data-recovery-count>0 / 6</p>
        <button type="button" data-recovery-pull aria-describedby="ice-travel-recovery-help">Pull up</button>
      </div>
      <button type="button" class="ice-travel-interact" data-interact hidden></button>
      <div class="ice-travel-steering">
        <button type="button" data-left aria-label="Steer left" aria-keyshortcuts="ArrowLeft"><span aria-hidden="true">❮</span>Left</button>
        <button type="button" data-right aria-label="Steer right" aria-keyshortcuts="ArrowRight"><span aria-hidden="true">❯</span>Right</button>
      </div>
    </div>
    <section class="ice-travel-stop" data-stop hidden aria-label="Fishing spot">
      <p data-stop-message role="status"></p>
      <div class="ice-travel-card-actions">
        <button type="button" data-stop-action></button>
        <button type="button" data-shelter hidden>Pitch shelter</button>
        <button type="button" data-stop-back>Back to map</button>
      </div>
    </section>
    <div class="ice-travel-drill" data-drill hidden></div>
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
        <div data-preview-settings hidden></div>
      </section>
    </div>
    <div class="ice-travel-overlay" data-encounter hidden>
      <section class="ice-travel-card ice-travel-encounter" aria-labelledby="ice-encounter-title">
        <img data-encounter-portrait data-loading alt="" />
        <h2 id="ice-encounter-title" data-encounter-title></h2>
        <p id="ice-encounter-message" data-encounter-message role="status"></p>
        <div class="ice-travel-card-actions">
          <button type="button" data-encounter-talk>Ask about rare fish</button>
          <button type="button" data-encounter-help>Help set up tent</button>
          <button type="button" data-encounter-continue aria-describedby="ice-encounter-message"></button>
        </div>
      </section>
    </div>
  </div>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const art = loadCrossingArt(route, modeId, drillOptions.auger?.id, state.objects.find(item => item.kind === 'hole')?.angler);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const elements = Object.fromEntries(
    ['controls', 'overlay', 'title', 'message', 'resume', 'retry', 'back', 'continue', 'left', 'right',
      'pause', 'cue', 'feedback', 'percent'].map(name => [name, $(`[data-${name}]`)]));
  const { controls, overlay, title, message, resume, retry, back, continue: onward,
    left, right, pause: pauseButton, cue, feedback, percent } = elements;
  const progressBar = $('progress');
  const encounterPanel = $('[data-encounter]');
  const encounterTitle = $('[data-encounter-title]');
  const encounterMessage = $('[data-encounter-message]');
  const encounterPortrait = $('[data-encounter-portrait]');
  let portraitRequest = 0;
  const talk = $('[data-encounter-talk]');
  const help = $('[data-encounter-help]');
  const interact = $('[data-interact]');
  // Resize only when the HUD wraps or text settings change, never per frame.
  const hud = $('.ice-travel-top');
  const hudSize = modeId === 'walk' ? null : new ResizeObserver(() => {
    dialog.style.setProperty('--travel-hud-height', `${hud.getBoundingClientRect().height}px`);
  });
  hudSize?.observe(hud);
  const stopPanel = $('[data-stop]');
  const stopMessage = $('[data-stop-message]');
  const stopAction = $('[data-stop-action]');
  const shelter = $('[data-shelter]');
  const stopBack = $('[data-stop-back]');
  const drillMount = $('[data-drill]');
  const previewSettings = $('[data-preview-settings]');
  const recoveryPanel = $('[data-recovery]');
  const recoveryCount = $('[data-recovery-count]');
  const recoveryPull = $('[data-recovery-pull]');
  const continueLabel = modeId === 'walk' ? 'Continue walk' : 'Continue ride';
  const encounterContinue = $('[data-encounter-continue]');
  let encounterBusy = false;
  $('[data-destination]').textContent = `To ${cell.id}`;
  $('[data-context]').textContent = [cell.depthFt ? `${cell.depthFt} ft` : '', cell.habitat, vehicle.label].filter(Boolean).join(' · ');
  cue.textContent = modeId === 'walk' ? 'Use Left and Right to steer around pale cracks. Steer toward a visitor to stop.' : 'Use Left and Right to steer around pale cracks on your way to the spot.';
  let phase = 'travel';
  let last = null, frame = 0, closeTimer = 0;
  let lastPercent = 0, lastBump = 0, lastRecovery = null;
  let feedbackUntil = 0;
  let warnedPatch = null;
  let pausedFocus;
  let blockedMessage;
  let drillController = null, stopBusy = false, stopResult = null;
  const trace = (event, details = {}) => globalThis.iceCrossingDiagnostics?.record?.(event, details);
  state.sceneTime = 0;
  trace('context', { origin: from?.id ?? 'ramp', destination: cell.id, mode: modeId, phase });
  dialog.addEventListener('pointerdown', event => trace('input', { input: event.pointerType || 'mouse' }));
  dialog.addEventListener('keydown', () => trace('input', { input: 'keyboard' }));
  const previousFocus = document.activeElement;

  return new Promise(resolve => {
    function finish(result, text) {
      if (phase === 'settled') return;
      phase = 'settled';
      trace('phase', { phase });
      cancelAnimationFrame(frame);
      clearTimeout(closeTimer);
      document.removeEventListener('visibilitychange', visibility);
      drillController?.dispose();
      hudSize?.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(text ? { result, message: text } : { result });
    }

    function showOverlay(next, heading, body, buttons) {
      phase = next;
      trace('phase', { phase });
      controls.inert = true;
      overlay.hidden = false;
      title.textContent = heading;
      message.textContent = body;
      for (const button of [resume, retry, onward, back]) button.hidden = !buttons.includes(button);
      const mount = globalThis.iceCrossingDiagnostics?.mount;
      previewSettings.hidden = phase !== 'paused' || typeof mount !== 'function';
      if (!previewSettings.hidden && !previewSettings.children.length) mount(previewSettings);
      (buttons[0] ?? title).focus();
    }

    function pause(hidden = false) {
      if (phase !== 'travel') return;
      pausedFocus = controls.contains(document.activeElement) ? document.activeElement : state.recovery ? recoveryPull : pauseButton;
      state.paused = true;
      showOverlay('paused', 'Paused', hidden ? 'You left the crossing. Resume when you’re ready.' : 'Your trip is paused.', [resume, back]);
    }

    function unpause() {
      if (phase !== 'paused' || document.hidden) return;
      phase = 'travel';
      trace('phase', { phase });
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
      if (event.repeat && document.activeElement === recoveryPull && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); return; }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (phase === 'travel') pause();
        else if (phase === 'paused') unpause();
        else if (phase === 'encounter' && !encounterBusy) leaveEncounter();
        else if (phase === 'drill' && !stopBusy) leaveDrill();
        else if (phase === 'stop' && !stopBusy) finish('back');
        return;
      }
      if (phase === 'stop' || phase === 'drill') { event.stopPropagation(); return; }
      if (phase !== 'travel') {
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        if (phase === 'paused' && !previewSettings.hidden) return;
        const available = (phase === 'encounter' ? [talk, help, encounterContinue]
          : [resume, retry, onward, back]).filter(button => !button.hidden && !button.disabled);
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
      if (!artReady || phase !== 'travel' || state.recovery || state.arrived) return;
      steerTravel(state, direction);
      cue.hidden = true;
    }

    interact.addEventListener('click', () => {
      if (phase !== 'travel') return;
      openTravelEncounter(state);
      if (state.encounter) showEncounter();
    });

    function showEncounter() {
      const visitor = state.encounter;
      if (!visitor || phase !== 'travel') return;
      trace('encounter', { status: visitor.kind === 'camp' ? 'camp' : 'rival' });
      phase = 'encounter';
      controls.inert = true;
      encounterPanel.hidden = false;
      const tent = visitor.kind === 'camp';
      const angler = visitingAngler(visitor.angler);
      encounterTitle.textContent = tent ? 'Tackle shop tent' : angler.name ?? 'An angler on the ice';
      encounterMessage.textContent = tent
        ? 'Marnie is setting up her tent. Want to help or ask about a rare fish?'
        : 'Checking today’s quest…';
      const portraitUrl = new URL(`../assets/fishing/${tent ? 'marnie' : angler.portrait}.webp`, import.meta.url).href;
      // Keep the previous visitor hidden while this portrait loads, without
      // collapsing its space or allowing an older request to win the race.
      const request = ++portraitRequest;
      encounterPortrait.setAttribute('data-loading', '');
      encounterPortrait.removeAttribute('src');
      const portrait = new Image();
      portrait.onload = () => {
        if (request !== portraitRequest) return;
        encounterPortrait.src = portraitUrl;
        encounterPortrait.removeAttribute('data-loading');
      };
      portrait.src = portraitUrl;
      talk.hidden = !tent || typeof getRareLead !== 'function';
      help.hidden = !tent || typeof openTentPuzzle !== 'function';
      encounterContinue.textContent = continueLabel;
      (talk.hidden ? (help.hidden ? encounterContinue : help) : talk).focus();
      if (!tent) void showQuest(visitor);
    }

    async function showQuest(visitor) {
      // A slow save read must never block travel or update a later encounter.
      let lead;
      try { lead = await getQuestLead?.(); }
      catch { /* The player can still resume the crossing. */ }
      if (state.encounter === visitor) {
        encounterMessage.textContent = lead?.message || 'I couldn’t check today’s quest.';
      }
    }

    function leaveEncounter() {
      if (phase !== 'encounter' || encounterBusy) return;
      portraitRequest++;
      state.encounter = null;
      trace('encounter', { status: 'closed' });
      phase = 'travel';
      last = null;
      encounterPanel.hidden = true;
      controls.inert = false;
      left.focus();
    }

    talk.addEventListener('click', async () => {
      if (phase !== 'encounter' || encounterBusy) return;
      if (state.encounter.kind !== 'camp' || typeof getRareLead !== 'function') return;
      encounterBusy = true;
      talk.disabled = help.disabled = encounterContinue.disabled = true;
      encounterMessage.textContent = 'Checking the lake…';
      try {
        const lead = await getRareLead();
        encounterMessage.textContent = lead?.message || 'There is no lead available right now.';
        if (lead?.cellId) talk.hidden = help.hidden = true;
      } catch {
        encounterMessage.textContent = 'Couldn’t check the lake right now. Try again.';
      } finally {
        encounterBusy = false;
        talk.disabled = help.disabled = encounterContinue.disabled = false;
        encounterContinue.focus();
      }
    });
    help.addEventListener('click', async () => {
      if (phase !== 'encounter' || encounterBusy || typeof openTentPuzzle !== 'function') return;
      encounterBusy = true;
      talk.disabled = help.disabled = encounterContinue.disabled = true;
      try { await openTentPuzzle(); }
      catch { encounterMessage.textContent = 'Couldn’t open the tent setup. Try again.'; }
      encounterBusy = false;
      talk.disabled = help.disabled = encounterContinue.disabled = false;
      if (typeof getTentStage === 'function') state.tentStage = Math.max(0, Math.min(3, Number(getTentStage()) || 0));
      help.focus();
    });
    encounterContinue.addEventListener('click', leaveEncounter);

    function leaveDrill() {
      if (stopBusy) return;
      drillController?.dispose();
      drillController = null;
      state.drill = null;
      drillMount.hidden = true;
      stopPanel.hidden = false;
      phase = 'stop';
      stopAction.focus();
    }

    async function completeHole(drilled) {
      if (stopBusy || phase !== 'drill') return;
      stopBusy = true;
      drillController.dialog.setAttribute('aria-busy', 'true');
      const message = drillController.dialog.querySelector('[data-map-message]');
      message.textContent = 'Opening your hole…';
      let result;
      try { result = await openHole(drilled); }
      catch { result = { status: 'retry' }; }
      stopBusy = false;
      drillController.dialog.removeAttribute('aria-busy');
      trace('drill', { status: result?.status });
      if (result?.status === 'opened') return finish('fish');
      message.textContent = result?.message || (result?.status === 'blocked'
        ? 'This spot is no longer available. Return to the map.'
        : 'Could not open the hole. Select Enter hole to retry or return to the map.');
      if (result?.status === 'blocked') {
        drillController.dialog.querySelector('[data-drill-turn]').disabled = true;
      }
      drillController.dialog.querySelector(result?.status === 'blocked' ? '[data-drill-back]' : '[data-drill-turn]').focus();
    }

    async function refreshStop() {
      phase = 'stop-loading';
      stopPanel.hidden = false;
      stopMessage.textContent = 'Checking your fishing spot…';
      stopAction.hidden = true;
      shelter.hidden = true;
      let result;
      try { result = await getStopAction(); }
      catch { result = { status: 'retry', message: 'Could not check this spot. Try again.' }; }
      if (phase !== 'stop-loading') return;
      stopResult = result ?? { status: 'retry' };
      phase = 'stop';
      state.holeOpen = ['fish', 'scout'].includes(stopResult.status);
      state.pitchedShelter = stopResult.pitchedShelter;
      trace('phase', { phase: 'arrived', status: stopResult.status });
      const labels = { drill: 'Drill', fish: 'Fish', scout: 'Scout', retry: 'Retry' };
      stopAction.hidden = !labels[stopResult.status];
      stopAction.textContent = labels[stopResult.status] || '';
      stopMessage.textContent = stopResult.message || ({ drill: 'Ready to drill your hole.', fish: 'Your hole is ready.', scout: 'This spot is ready to scout.', retry: 'Could not check this spot. Try again.', blocked: 'This spot is no longer available.' }[stopResult.status] ?? 'This spot is unavailable.');
      shelter.hidden = !stopResult.canPitch || typeof openPersonalShelter !== 'function';
      (stopAction.hidden ? stopBack : stopAction).focus();
    }

    stopAction.addEventListener('click', () => {
      if (phase !== 'stop' || stopBusy) return;
      const status = stopResult?.status;
      if (status === 'retry') return void refreshStop();
      if (status === 'fish' || status === 'scout') return finish(status);
      if (status !== 'drill' || typeof openHole !== 'function' || !drillOptions.auger) {
        stopMessage.textContent = 'Drilling is unavailable. Return to the map.';
        return;
      }
      phase = 'drill';
      stopPanel.hidden = true;
      drillMount.hidden = false;
      drillController = createDrillingDialog({ inline: true, onFinish: completeHole, onBack: leaveDrill,
        onVisual: visual => { state.drill = { ...visual, at: state.sceneTime }; } });
      drillMount.append(drillController.dialog);
      drillController.open(cell, drillOptions.auger, drillOptions.audio, { oneHold: drillOptions.oneHold });
      // Swap the arrival scene and the console together, before the next paint.
      paintScene();
      trace('phase', { phase: 'drill' });
    });
    shelter.addEventListener('click', async () => {
      if (phase !== 'stop' || stopBusy || typeof openPersonalShelter !== 'function') return;
      stopBusy = true;
      shelter.disabled = stopAction.disabled = stopBack.disabled = true;
      try {
        await openPersonalShelter();
        void refreshStop();
      }
      catch { stopMessage.textContent = 'Could not open shelter setup. Try again.'; }
      stopBusy = false;
      shelter.disabled = stopAction.disabled = stopBack.disabled = false;
      shelter.focus();
    });
    stopBack.addEventListener('click', () => { if (!stopBusy) finish('back', stopResult?.message); });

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
        const receipt = amount ? `${amount} ${amount === 1 ? 'coin' : 'coins'} banked${wallet}` : 'Your fishing spot is ready.';
        if (typeof getStopAction === 'function') {
          overlay.hidden = true;
          controls.hidden = true;
          void refreshStop();
        } else {
          showOverlay('success', `Arrived at ${cell.id}`, receipt, [onward]);
          armSuccess();
        }
      } else if (result?.status === 'rejected') {
        blockedMessage = result.message || 'This fishing spot is no longer available.';
        const heading = result.reason === 'stale-day' ? 'Fishing day changed'
          : result.reason === 'stale-save' ? 'Fishing save changed' : `${cell.id} is unavailable`;
        showOverlay('blocked', heading, blockedMessage, [back]);
      } else {
        showOverlay('retry', `Couldn’t reach ${cell.id}`, `${result?.message || 'The arrival could not be confirmed.'} Retry this arrival or go back to the map.`, [retry, back]);
      }
    }

    recoveryPull.addEventListener('click', () => {
      if (phase !== 'travel' || !state.recovery) return;
      pullUpTravel(state, motion.matches);
      recoveryCount.textContent = `${state.recovery?.pulls ?? 6} / 6`;
    });
    left.addEventListener('click', () => move(-1));
    right.addEventListener('click', () => move(1));
    pauseButton.addEventListener('click', () => pause());
    resume.addEventListener('click', unpause);
    retry.addEventListener('click', arrive);
    back.addEventListener('click', () => {
      if (phase === 'paused' || phase === 'retry') finish('back', phase === 'retry' ? message.textContent : undefined);
      if (phase === 'blocked') finish('rejected', blockedMessage);
    });
    onward.addEventListener('click', () => { if (phase === 'success') finish('arrived'); });
    dialog.addEventListener('cancel', event => { event.preventDefault(); pause(); });
    dialog.addEventListener('keydown', keys);
    document.addEventListener('visibilitychange', visibility);
    dialog.showModal();
    let artReady = atSpot || arrivalCoins !== undefined;
    if (!artReady) {
      left.disabled = right.disabled = true;
      cue.textContent = 'Preparing the ice crossing…';
      void waitCrossingArt(art, modeId, canvas.clientWidth / canvas.clientHeight < .92, 5000,
        state.objects.some(object => object.kind === 'camp')).then(loaded => {
        if (phase === 'settled') return;
        artReady = true;
        last = null;
        left.disabled = right.disabled = false;
        cue.textContent = loaded
          ? 'Use Left and Right to steer around pale cracks.'
          : 'Some scene art is unavailable. Use Left and Right to steer around cracks.';
        if (phase === 'travel' && !document.hidden) left.focus({ preventScroll: true });
      });
    }
    if (atSpot && typeof getStopAction === 'function') {
      state.elapsed = route.durationMs;
      state.arrived = true;
      controls.hidden = true;
      updateDisplay(performance.now());
      void refreshStop();
    } else if (arrivalCoins !== undefined) {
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
      if (state.bumpMs > lastBump) showFeedback('Bump! Keep going', now);
      lastBump = state.bumpMs;

      if (state.recovery !== lastRecovery) {
        if (state.recovery) {
          trace('hazard', { status: 'fell' });
          cue.hidden = true;
          feedback.textContent = '';
          feedbackUntil = 0;
          recoveryCount.textContent = `${state.recovery.pulls} / 6`;
          recoveryPanel.hidden = false;
          recoveryPull.focus();
        } else {
          trace('hazard', { status: 'recovered' });
          recoveryPanel.hidden = true;
          left.focus();
          showFeedback('Back on solid ice. Keep going.', now);
        }
        const disabled = String(Boolean(state.recovery));
        left.setAttribute('aria-disabled', disabled);
        right.setAttribute('aria-disabled', disabled);
        lastRecovery = state.recovery;
      }

      if (!state.recovery) {
        const patch = state.objects.find(object => object.kind === 'thin-ice' && !object.resolved &&
          (object.at - progress) * route.durationMs <= 2100);
        if (patch && patch !== warnedPatch) {
          warnedPatch = patch;
          trace('hazard', { status: 'warning' });
          cue.hidden = true;
          showFeedback(`Thin ice ahead · ${['left', 'middle', 'right'][patch.lane]} lane`, now);
          feedbackUntil = now + 2100;
        }
      }
      if (!state.recovery && now > feedbackUntil && feedback.textContent) feedback.textContent = '';
    }

    function paintScene() {
      if (!ctx) return;
      const reduced = motion.matches || document.body.hasAttribute('data-reduced');
      paintIceTravel(ctx, canvas, art, state, modeId, route, reduced,
        state.drill ? drillMount.offsetTop : canvas.clientHeight);
    }

    function draw(now) {
      if (phase === 'settled') return;
      const dt = last === null ? 0 : Math.max(0, Math.min(100, now - last));
      last = now;
      if (artReady && !state.paused && !document.hidden) state.sceneTime += dt;
      if (artReady && phase === 'travel' && !document.hidden) {
        advanceTravelVisual(state, dt, vehicle.turnMs, motion.matches);
        advanceTravel(state, dt);
        recordTravelMarks(state);
        const visitor = nearbyEncounter(state);
        interact.hidden = !visitor;
        if (visitor) {
          interact.textContent = visitor.kind === 'camp' ? 'Visit Marnie' : 'Talk to angler';
          cue.hidden = true;
        }
        updateDisplay(now);
        if (state.encounter) showEncounter();
      }
      if (typeof getTentStage === 'function') state.tentStage = Math.max(0, Math.min(3, Number(getTentStage()) || 0));
      paintScene();
      if (state.arrived && phase === 'travel') void arrive();
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  });
}
