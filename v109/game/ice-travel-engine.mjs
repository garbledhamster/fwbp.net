import { chooseVisitingAngler } from './ice-travel-anglers.mjs?v=visiting-cast';

// The course uses normalized positions so the same layout works at every speed.
export function createTravelState({ durationMs, distance = 0, cellId = "", modeId, randomVisitor = Math.random }) {
  let seed = 2166136261;
  for (const c of String(cellId)) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const objects = [];
  if (modeId) {
    objects.push({ kind: 'camp', lane: -.78, at: .27, resolved: false });
    // Pick once per walk, independently of the seeded ice layout. The same
    // object is carried into the encounter, so its portrait cannot reroll.
    const angler = modeId === 'walk' ? chooseVisitingAngler(randomVisitor()) : 'rival';
    objects.push({ kind: 'hole', lane: 2.64, at: .56, resolved: false, angler });
  }
  if (modeId === 'walk' && (cellId === 'A3' || cellId === 'E4' || random() < .75)) {
    objects.push({ kind: 'thin-ice', lane: 1, at: .32, resolved: false });
    if (durationMs >= 20000) {
      objects.push({ kind: 'thin-ice', lane: Math.floor(random() * 3), at: .72, resolved: false });
    }
  }
  objects.sort((a, b) => a.at - b.at);
  return { durationMs, distance, elapsed: 0, lane: 1, visualLane: 1, laneVelocity: 0, visualTurn: 0, visualHeading: 0,
    paused: false, bumpMs: 0, coins: 0, objects, arrived: false, recovery: null, encounter: null, modeId,
    marks: [], pathLength: 0, nextMark: modeId === 'walk' ? .725 : 0, previousLane: 1, previousDistance: 0 };
}

export const travelProgress = state => state.elapsed / state.durationMs;
export const travelDistance = state => travelProgress(state) * state.distance;

export function nearbyEncounter(state) {
  if (state.paused || state.recovery || state.arrived || state.encounter) return;
  const progress = travelProgress(state);
  return state.objects.find(object => ['camp', 'hole'].includes(object.kind) && !object.resolved &&
    (object.at - progress) * state.durationMs <= Math.min(3200, state.durationMs * .21) &&
    (progress - object.at) * state.durationMs <= 400);
}

export function openTravelEncounter(state) {
  const visitor = nearbyEncounter(state);
  if (!visitor) return;
  visitor.resolved = true;
  state.encounter = visitor;
}

export function recordTravelMarks(state) {
  const distance = travelDistance(state);
  const delta = distance - state.previousDistance;
  if (delta <= 0) {
    state.previousLane = state.visualLane;
    return;
  }
  const spacing = state.modeId === 'walk' ? 1.45 : .34;
  const lateral = (state.visualLane - state.previousLane) * 3.75;
  const length = Math.hypot(delta, lateral);
  const end = state.pathLength + length;
  while (state.nextMark <= end) {
    const mark = state.nextMark;
    const fraction = Math.max(0, Math.min(1, (mark - state.pathLength) / length));
    const lane = state.previousLane + (state.visualLane - state.previousLane) * fraction;
    state.marks.push({ distance: state.previousDistance + delta * fraction, lane,
      side: Math.round(mark / spacing) % 2 ? 1 : -1, turn: Math.atan2(lateral, delta) });
    state.nextMark += spacing;
  }
  state.pathLength = end;
  state.previousDistance = distance;
  state.previousLane = state.visualLane;
  if (state.marks.length > 68) state.marks.splice(0, state.marks.length - 68);
}

export function steerTravel(state, direction) {
  if (!state.paused && !state.arrived && !state.recovery && !state.encounter) {
    state.lane = Math.max(0, Math.min(2, state.lane + Math.sign(direction)));
  }
}

export function advanceTravelVisual(state, deltaMs, turnMs, reducedMotion) {
  if (state.paused) return;
  if (state.recovery) {
    advanceRecovery(state, deltaMs, reducedMotion);
    if (state.recovery) {
      const recovery = state.recovery;
      const exit = recoveryExitProgress(recovery);
      state.visualLane = recovery.lane + (recovery.safeLane - recovery.lane) * exit;
      state.laneVelocity = state.visualTurn = state.visualHeading = 0;
    }
    return;
  }
  const settle = () => {
    state.visualLane = state.lane;
    state.laneVelocity = 0;
    state.visualTurn = 0;
    state.visualHeading = 0;
  };
  // Stop at the actual contact rather than snapping from an in-flight turn to
  // the center of the requested lane when the encounter opens.
  if (state.encounter && !reducedMotion) {
    state.laneVelocity = state.visualTurn = state.visualHeading = 0;
    return;
  }
  if (reducedMotion || state.recovery || state.encounter || state.arrived) return settle();
  if (deltaMs <= 0) return;

  // A damped spring gives the same position and velocity across different
  // frame sizes and carries momentum through a quick reversal.
  const speed = 5 / turnMs;
  const offset = state.visualLane - state.lane;
  const momentum = state.laneVelocity + speed * offset;
  const decay = Math.exp(-speed * deltaMs);
  const nextOffset = (offset + momentum * deltaMs) * decay;
  const nextLane = state.lane + nextOffset;
  const velocity = (state.laneVelocity - speed * momentum * deltaMs) * decay;
  if (Math.abs(nextOffset) < .004 && Math.abs(velocity) * turnMs < .018) {
    state.visualLane = state.lane;
    state.laneVelocity = state.visualTurn = 0;
    state.visualHeading *= Math.exp(-deltaMs / (turnMs * .36));
    if (Math.abs(state.visualHeading) < .03) state.visualHeading = 0;
    return;
  }
  if (nextLane < 0 || nextLane > 2) {
    state.visualLane = Math.max(0, Math.min(2, nextLane));
    state.laneVelocity = state.visualTurn = 0;
    state.visualHeading *= Math.exp(-deltaMs / (turnMs * .36));
    return;
  }
  state.visualLane = nextLane;
  state.laneVelocity = velocity;
  state.visualTurn = Math.max(-1, Math.min(1, velocity * turnMs / 1.85));
  state.visualHeading += (state.visualTurn - state.visualHeading) * (1 - Math.exp(-deltaMs / (turnMs * .22)));
}

function safeRecoveryLane(state, at) {
  const lanes = [0, 1, 2].filter(lane => Math.abs(lane - state.lane) === 1).map(lane => {
    const next = state.objects.find(object =>
      !object.resolved && object.kind === 'thin-ice' && object.lane === lane && object.at >= at);
    return { lane, gap: ((next?.at ?? Infinity) - at) * state.durationMs };
  });
  // Prefer a neighboring lane when there is time to steer again after climbing out.
  const clear = lanes.filter(({ gap }) => gap >= 650);
  if (clear.length) {
    return clear.reduce((nearer, candidate) =>
      Math.abs(candidate.lane - state.lane) < Math.abs(nearer.lane - state.lane) ? candidate : nearer).lane;
  }
  return lanes.reduce((safer, candidate) => candidate.gap > safer.gap ? candidate : safer).lane;
}

const RECOVERY_FALL_MS = 250;
export const RECOVERY_PULL_MS = 420;
export const RECOVERY_EXIT_MS = 800;

// The first part of pull six stays planted; the rest carries the body and
// camera together from the opening to the safe lane.
export function recoveryExitProgress(recovery) {
  if (recovery.shownPulls !== 5 || recovery.pulls < 6) return 0;
  const t = Math.max(0, Math.min(1, (recovery.pullMs / RECOVERY_EXIT_MS - .15) / .85));
  return t * t * (3 - 2 * t);
}

function finishRecovery(state) {
  state.lane = state.visualLane = state.recovery.safeLane;
  state.laneVelocity = state.visualTurn = state.visualHeading = 0;
  state.recovery = null;
}

function advanceRecovery(state, deltaMs, reducedMotion) {
  const recovery = state.recovery;
  if (!recovery) return;
  if (reducedMotion) {
    recovery.fallMs = RECOVERY_FALL_MS;
    recovery.shownPulls = recovery.pulls;
    recovery.pullMs = 0;
  } else {
    let remaining = Math.max(0, deltaMs);
    const falling = Math.min(remaining, RECOVERY_FALL_MS - recovery.fallMs);
    recovery.fallMs += falling;
    remaining -= falling;
    // Early presses are accepted, but their animations start only once the
    // fall reaches the rim. No pull starts without an activation.
    if (recovery.shownPulls >= recovery.pulls) return;
    recovery.pullMs += remaining;
    while (recovery.shownPulls < recovery.pulls) {
      const duration = recovery.shownPulls === 5 ? RECOVERY_EXIT_MS : RECOVERY_PULL_MS;
      if (recovery.pullMs < duration) break;
      recovery.pullMs -= duration;
      recovery.shownPulls++;
    }
    if (recovery.shownPulls === recovery.pulls) recovery.pullMs = 0;
  }
  if (recovery.shownPulls >= 6) finishRecovery(state);
}

// Calls without a motion preference retain the original immediate engine API.
// The crossing supplies the user's preference and renders each queued pull.
export function pullUpTravel(state, reducedMotion = true) {
  if (!state.recovery || state.paused || state.arrived) return;
  state.recovery.pulls = Math.min(6, state.recovery.pulls + 1);
  if (reducedMotion) advanceRecovery(state, 0, true);
}

export function advanceTravel(state, deltaMs) {
  if (state.paused || state.arrived || state.encounter || state.recovery || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  const before = travelProgress(state);
  const slowdown = Math.min(deltaMs, state.bumpMs);
  const nextElapsed = Math.min(state.durationMs, state.elapsed + deltaMs - slowdown * .55);
  const contact = state.objects.filter(object => !object.resolved &&
    object.at >= before && object.at <= nextElapsed / state.durationMs &&
    ((object.kind === 'thin-ice' && object.lane === state.lane) ||
      (state.modeId === 'walk' && ((object.kind === 'camp' && state.visualLane <= .4) ||
        (object.kind === 'hole' && state.visualLane >= 1.6)))))
    // Resolve the first obstacle encountered, including on a long frame.
    // Weak ice takes precedence when it shares a position with a visitor.
    .sort((a, b) => a.at - b.at || (a.kind === 'thin-ice' ? -1 : b.kind === 'thin-ice' ? 1 : 0))[0];
  // Exact contacts are consumed even if converting elapsed time back to a
  // normalized position rounds to just before the object.
  if (contact) contact.resolved = true;
  const falling = contact?.kind === 'thin-ice' ? contact : null;

  let remaining = 0;
  if (falling) {
    const distanceToPatch = falling.at * state.durationMs - state.elapsed;
    const slowedTravel = Math.min(distanceToPatch, slowdown * .45);
    const timeToPatch = slowedTravel / .45 + distanceToPatch - slowedTravel;
    remaining = Math.max(0, deltaMs - timeToPatch);
    state.elapsed = falling.at * state.durationMs;
    state.recovery = {
      lane: falling.lane,
      safeLane: safeRecoveryLane(state, falling.at),
      pulls: 0,
      fallMs: 0,
      shownPulls: 0,
      pullMs: 0,
    };
  } else if (contact) {
    state.elapsed = contact.at * state.durationMs;
    state.encounter = contact;
  } else {
    state.elapsed = nextElapsed;
  }
  state.bumpMs = Math.max(0, state.bumpMs - (deltaMs - remaining));

  const progress = falling?.at ?? travelProgress(state);
  for (const object of state.objects) {
    if (object.resolved || object.kind === 'hole' || object.kind === 'camp' || object.at < before || object.at > progress) continue;
    object.resolved = true;
    if (object.lane !== state.lane || object.kind === 'thin-ice') continue;
    if (object.kind === 'coin') state.coins++;
    else if (object !== contact && object.at !== falling?.at) state.bumpMs = 700;
  }
  state.arrived = state.elapsed >= state.durationMs;
  if (remaining > 0) advanceTravel(state, remaining);
}
