// The course uses normalized positions so the same layout works at every speed.
export function createTravelState({ durationMs, distance = 0, cellId = "", modeId }) {
  let seed = 2166136261;
  for (const c of String(cellId)) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const objects = [];
  if (modeId === 'walk') {
    for (const [i, kind] of ['hole', 'camp'].entries()) {
      objects.push({ kind, lane: Math.floor(random() * 3), at: .22 + i * .42, resolved: false,
        visitorId: `${cellId}:${kind}:${i}` });
    }
  }
  if (modeId === 'walk' && (cellId === 'A3' || cellId === 'E4' || random() < .75)) {
    objects.push({ kind: 'thin-ice', lane: 1, at: .32, resolved: false });
    if (durationMs >= 20000) {
      objects.push({ kind: 'thin-ice', lane: Math.floor(random() * 3), at: .72, resolved: false });
    }
  }
  objects.sort((a, b) => a.at - b.at);
  return { durationMs, distance, elapsed: 0, lane: 1, visualLane: 1, laneVelocity: 0, visualTurn: 0,
    paused: false, bumpMs: 0, coins: 0, objects, arrived: false, recovery: null, encounter: null, modeId };
}

export const travelProgress = state => state.elapsed / state.durationMs;
export const travelDistance = state => travelProgress(state) * state.distance;

export function steerTravel(state, direction) {
  if (!state.paused && !state.arrived && !state.recovery && !state.encounter) {
    state.lane = Math.max(0, Math.min(2, state.lane + Math.sign(direction)));
  }
}

export function advanceTravelVisual(state, deltaMs, turnMs, reducedMotion) {
  if (state.paused) return;
  const settle = () => {
    state.visualLane = state.lane;
    state.laneVelocity = 0;
    state.visualTurn = 0;
  };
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
  if (Math.abs(nextOffset) < .004 && Math.abs(velocity) * turnMs < .018) return settle();
  if (nextLane < 0 || nextLane > 2) {
    state.visualLane = Math.max(0, Math.min(2, nextLane));
    state.laneVelocity = state.visualTurn = 0;
    return;
  }
  state.visualLane = nextLane;
  state.laneVelocity = velocity;
  state.visualTurn = Math.max(-1, Math.min(1, velocity * turnMs / 1.85));
}

function safeRecoveryLane(state, at) {
  const lanes = [0, 1, 2].filter(lane => Math.abs(lane - state.lane) === 1).map(lane => {
    const next = state.objects.find(object =>
      !object.resolved && object.kind !== 'coin' && object.lane === lane && object.at >= at);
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

export function pullUpTravel(state) {
  if (!state.recovery || state.paused || state.arrived) return;
  state.recovery.pulls++;
  if (state.recovery.pulls >= 6) {
    state.lane = state.visualLane = state.recovery.safeLane;
    state.laneVelocity = state.visualTurn = 0;
    state.recovery = null;
  }
}

export function advanceTravel(state, deltaMs) {
  if (state.paused || state.arrived || state.encounter || state.recovery || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  const before = travelProgress(state);
  const slowdown = Math.min(deltaMs, state.bumpMs);
  const nextElapsed = Math.min(state.durationMs, state.elapsed + deltaMs - slowdown * .55);
  const contact = state.objects.find(object => !object.resolved && object.lane === state.lane &&
    (object.kind === 'thin-ice' || (state.modeId && ['hole', 'camp'].includes(object.kind))) &&
    object.at >= before && object.at <= nextElapsed / state.durationMs);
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
    if (object.resolved || object.at < before || object.at > progress) continue;
    object.resolved = true;
    if (object.lane !== state.lane || object.kind === 'thin-ice') continue;
    if (object.kind === 'coin') state.coins++;
    else if (object !== contact && object.at !== falling?.at) state.bumpMs = 700;
  }
  state.arrived = state.elapsed >= state.durationMs;
  if (remaining > 0) advanceTravel(state, remaining);
}
