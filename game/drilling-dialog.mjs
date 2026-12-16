import { advanceDrill, drillPasses, drillPhase, drillPressure, newDrillRound, pressDrill, releaseDrill } from './drilling.mjs';

const CHIP_FLIGHT_MS = 260;
const MANUAL_HANDOFF_MS = 420;

export function createDrillingDialog({ onFinish, onBack, inline = false, onVisual }) {
  const dialog = document.createElement(inline ? 'section' : 'dialog');
  const titleId = inline ? 'crossing-drill-title' : 'drill-title';
  const cueId = inline ? 'crossing-drill-cue' : 'drill-cue';
  dialog.className = 'fishing-picker fishing-drill';
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML = `<header class="drill-heading">
    <button type="button" data-drill-back class="fishing-back">${inline ? 'Back to spot' : 'Back to map'}</button>
    <h2 id="${titleId}">Drill the hole</h2>
    <p data-drill-hole></p>
  </header>
  <div class="drill-stage" aria-hidden="true">
    <div class="drill-ice"></div>
    <div class="drill-auger"></div><div class="drill-ice drill-ice-front"></div>
    <div class="drill-contact"></div><div class="drill-water"></div>
    <div class="drill-spray"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="drill-splash"><i></i><i></i><i></i><i></i><i></i><i></i></div>
  </div>
  <div class="drill-console">
    <div class="drill-readout">
      <span data-drill-auger></span><span data-drill-pass></span>
      <p id="${cueId}" data-drill-progress role="status"></p>
      <div class="drill-strokes" aria-hidden="true"></div>
    </div>
    <div class="drill-gauges">
      <label>Cut depth <progress data-drill-depth max="100" value="0"></progress></label>
      <label>Pressure <meter data-drill-pressure min="0" max="100" value="0"></meter></label>
    </div>
    <button type="button" data-drill-turn aria-describedby="${cueId}">Tap to clear</button>
    <p data-map-message role="status"></p>
  </div>`;
  if (inline) {
    const actions = document.createElement('div');
    actions.className = 'drill-actions';
    actions.append(dialog.querySelector('[data-drill-back]'), dialog.querySelector('[data-drill-turn]'));
    dialog.append(actions);
  }
  const turn = dialog.querySelector('[data-drill-turn]');
  const stage = dialog.querySelector('.drill-stage');
  const cue = dialog.querySelector('[data-drill-progress]');
  const passCounter = dialog.querySelector('[data-drill-pass]');
  const strokes = dialog.querySelector('.drill-strokes');
  const cutDepth = dialog.querySelector('[data-drill-depth]');
  const gauge = dialog.querySelector('[data-drill-pressure]');
  let round, passes, auger, source, frame, finishTimer, completionSent, shownPass, shownTaps, audio, oneHold;
  let chipAt = -Infinity, strainPlayed = false, suppressReleaseClick = false;
  const busy = () => dialog.hasAttribute('aria-busy');

  function draw(now, announcement) {
    const phase = drillPhase(round);
    const pressed = round.pressedAt !== null && !round.result;
    const pass = round.passes[round.pass];
    const pressure = drillPressure(round, now);
    const done = Boolean(round.result);
    const depth = done ? 100 : oneHold ? Math.round(100 * pressure) : Math.round(100 * (round.pass + .24 * round.taps / pass.taps + .7 * pressure) / passes.length);
    const breakthrough = round.result === 'manual' ? 'Ice cleared.' : 'Ice cleared with help.';
    const message = announcement ?? (done ? breakthrough
      : oneHold ? (pressed ? 'Keep holding to cut through the ice.' : 'Press and hold to drill. Release to pause.')
      : pressed && round.phaseAtPress === null ? 'Release the auger.'
      : phase === 'tap' ? `Clear the chips · ${round.taps} of ${pass.taps} taps` : 'Lean in until the pressure gauge fills.');
    const action = done ? 'Enter hole' : oneHold ? 'Hold to drill' : phase === 'tap' ? 'Tap to clear' : 'Press and hold';
    const shownStage = done ? -1 : round.pass;
    if (shownPass !== shownStage) {
      shownPass = shownStage;
      shownTaps = undefined;
      passCounter.textContent = done ? 'Breakthrough' : oneHold ? 'One hold' : `Pass ${round.pass + 1} / ${passes.length}`;
      strokes.replaceChildren(...Array.from({ length: done || oneHold ? 0 : pass.taps }, () => document.createElement('span')));
    }
    if (shownTaps !== round.taps) {
      shownTaps = round.taps;
      Array.from(strokes.children).forEach((stroke, index) => stroke.toggleAttribute('data-cleared', index < shownTaps));
    }
    if (turn.textContent !== action) turn.textContent = action;
    if (cue.textContent !== message) cue.textContent = message;
    cutDepth.value = depth;
    gauge.value = Math.round(100 * pressure);
    stage.dataset.pressed = String(pressed);
    turn.toggleAttribute('data-plate-held', pressed);
    stage.dataset.cut = round.result ?? (pressed ? round.phaseAtPress ?? 'contact' : 'ready');
    stage.style.setProperty('--drill-pressure', String(pressure));
    const flight = Math.min(1, (now - chipAt) / CHIP_FLIGHT_MS);
    stage.style.setProperty('--chip-flight', String(flight));
    stage.style.setProperty('--chip-rise', String(4 * flight * (1 - flight)));
    stage.style.setProperty('--chip-fade', String(1 - flight));
    stage.style.setProperty('--frost-seal', String(depth === 100 ? 0 : 1 - depth / 100));
    const sink = .43 * depth;
    stage.style.setProperty('--auger-sink', `${sink}%`);
    const animationFrame = pressed
      ? Math.floor((now - round.pressedAt) / (auger.id === 'hand-auger' ? 74 : 52)) + round.taps + 1
      : round.taps + round.pass;
    stage.style.setProperty('--auger-frame', `${(animationFrame % 4) * 100 / 3}%`);
    stage.style.setProperty('--auger-torque', `${pressed ? (animationFrame % 2 ? 1 : -1) * pressure * 1.3 : 0}deg`);
    onVisual?.({ phase: done ? 'complete' : phase, depth, pressed, animationFrame, chipFlight: flight, auger: auger.id });
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(finishTimer);
    frame = undefined;
    finishTimer = undefined;
    source = undefined;
  }

  function tick(now) {
    frame = undefined;
    if (!(inline ? dialog.isConnected : dialog.open) || busy()) return;
    advanceDrill(round, now);
    if (oneHold && round.pressedAt !== null && !round.result && now - chipAt >= 360) {
      chipAt = now;
      audio?.play('drill-chip');
    }
    if (source === 'assistive' && round.phaseAtPress === null) {
      releaseDrill(round, now);
      source = undefined;
    }
    if (round.result === 'idle') {
      stop();
      chipAt = -Infinity;
      round = newDrillRound(passes, { oneHold });
      draw(now, oneHold ? 'Hold to start a new cut.' : 'Tap to start a new cut.');
      return;
    }
    if (!round.result && !strainPlayed && drillPressure(round, now) >= .55) {
      strainPlayed = true;
      audio?.play('drill-strain');
    }
    draw(now);
    if (round.result) {
      if (oneHold && typeof source === 'number') suppressReleaseClick = true;
      stop();
      if (round.result === 'manual') audio?.play('drill-splash');
      else audio?.stopCue();
      finishTimer = setTimeout(() => {
        completionSent = true;
        onFinish(round.result === 'manual');
      }, round.result === 'manual' ? MANUAL_HANDOFF_MS : 220);
    } else if (round.started !== null) {
      frame = requestAnimationFrame(tick);
    }
  }

  function begin(input) {
    if (busy() || source !== undefined || round.result) return false;
    source = input;
    const now = performance.now();
    pressDrill(round, now);
    strainPlayed = false;
    if (round.phaseAtPress === 'hold') audio?.play('drill-cut');
    draw(now);
    if (frame === undefined) frame = requestAnimationFrame(tick);
    return true;
  }

  function end(input, canceled) {
    if (source !== input) return;
    source = undefined;
    const now = performance.now();
    const { taps, pass, phaseAtPress } = round;
    releaseDrill(round, now, canceled);
    if (round.taps > taps) {
      chipAt = now;
      audio?.play('drill-chip');
    } else if (canceled || (phaseAtPress === 'hold' && pass === round.pass && !round.result)) {
      audio?.stopCue();
    }
    draw(now);
  }

  turn.addEventListener('pointerdown', event => {
    if (event.button === 0 && begin(event.pointerId)) turn.setPointerCapture(event.pointerId);
  });
  turn.addEventListener('pointerup', event => end(event.pointerId, false));
  for (const type of ['pointercancel', 'lostpointercapture']) {
    turn.addEventListener(type, event => end(event.pointerId, true));
  }
  turn.addEventListener('contextmenu', event => event.preventDefault());
  turn.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (round.result) {
      if (completionSent && !busy()) onFinish(round.result === 'manual');
    } else begin(event.code);
  });
  turn.addEventListener('keyup', event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    end(event.code, false);
  });
  turn.addEventListener('blur', () => {
    if (typeof source === 'string' && source !== 'assistive') end(source, true);
  });
  turn.addEventListener('click', event => {
    if (suppressReleaseClick) { suppressReleaseClick = false; return; }
    if (busy()) return;
    if (round.result) {
      if (completionSent) onFinish(round.result === 'manual');
    } else if (event.detail === 0 && begin('assistive') && drillPhase(round) === 'tap') {
      end('assistive', false);
    }
  });

  // A lost window or browser gesture releases pressure without opening a hole.
  function interrupt() {
    if (!(inline ? dialog.isConnected : dialog.open)) return;
    audio?.stopCue();
    if (busy() || round.result) return;
    stop();
    chipAt = -Infinity;
    round = newDrillRound(passes, { oneHold });
    draw(performance.now());
  }
  window.addEventListener('blur', interrupt);
  const visibility = () => { if (document.hidden) interrupt(); };
  document.addEventListener('visibilitychange', visibility);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    stop();
    audio?.stopCue();
  });
  dialog.querySelector('[data-drill-back]').onclick = onBack;
  dialog.addEventListener('cancel', event => { event.preventDefault(); onBack(); });

  return {
    dialog,
    dispose() { stop(); audio?.stopCue(); window.removeEventListener('blur', interrupt); document.removeEventListener('visibilitychange', visibility); dialog.remove(); },
    open(cell, equipped, drillAudio, { oneHold: useOneHold = false } = {}) {
      stop();
      audio = drillAudio;
      void audio?.unlock();
      chipAt = -Infinity;
      auger = equipped;
      oneHold = useOneHold;
      dialog.dataset.face = auger.id;
      passes = drillPasses(auger, cell.depthFt);
      round = newDrillRound(passes, { oneHold });
      completionSent = false;
      suppressReleaseClick = false;
      shownPass = undefined;
      const url = new URL(`../assets/fishing/augers/${auger.id}.webp`, import.meta.url);
      stage.style.setProperty('--auger-sheet', `url("${url}")`);
      dialog.querySelector('[data-drill-hole]').textContent = `${cell.id} · ${cell.habitat} · ${cell.depthFt} ft`;
      dialog.querySelector('[data-drill-auger]').textContent = auger.name;
      dialog.querySelector('[data-map-message]').textContent = '';
      draw(performance.now());
      if (!inline) dialog.showModal();
      turn.focus({ preventScroll: !inline });
    },
  };
}
