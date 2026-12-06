// The course uses normalized positions so the same layout works at every speed.
const recoveryDurationMs = 1050;

export function createTravelState({ durationMs, maxCoins, distance = 0, cellId = "", modeId }) {
  let seed = 2166136261;
  for (const c of String(cellId)) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const objects = [];
  const count = Math.max(0, Math.floor(maxCoins));
  for (let i = 0; i < count; i++) objects.push({ kind: 'coin', lane: Math.floor(random() * 3), at: .18 + .72 * (i + 1) / (count + 1), resolved: false });
  for (let i = 0; i < 5; i++) {
    const kind = i % 2 ? 'camp' : 'hole';
    objects.push({ kind, lane: Math.floor(random() * 3), at: .22 + i * .145, resolved: false,
      visitorId: `${cellId}:${kind}:${i}` });
  }
  if (modeId === 'walk' && (cellId === 'A3' || cellId === 'E4' || random() < .75)) {
    objects.push({ kind: 'thin-ice', lane: 1, at: .32, resolved: false });
    if (durationMs >= 20000) {
      objects.push({ kind: 'thin-ice', lane: Math.floor(random() * 3), at: .72, resolved: false });
    }
  }
  objects.sort((a, b) => a.at - b.at);
  return { durationMs, distance, elapsed: 0, lane: 1, visualLane: 1, paused: false, bumpMs: 0, coins: 0, objects, arrived: false, recovery: null, encounter: null, modeId };
}

export const travelProgress = state => state.elapsed / state.durationMs;
export const travelDistance = state => travelProgress(state) * state.distance;

export function steerTravel(state, direction) {
  if (!state.paused && !state.arrived && !state.recovery && !state.encounter) {
    state.lane = Math.max(0, Math.min(2, state.lane + Math.sign(direction)));
  }
}

function safeRecoveryLane(state, at) {
  const lanes = [0, 1, 2].filter(lane => lane !== state.lane).map(lane => {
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

export function advanceTravel(state, deltaMs) {
  if (state.paused || state.arrived || state.encounter || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  if (state.recovery) {
    const time = Math.min(deltaMs, state.recovery.remainingMs);
    state.recovery.remainingMs -= time;
    deltaMs -= time;
    if (state.recovery.remainingMs > 0) return;
    state.lane = state.visualLane = state.recovery.safeLane;
    state.recovery = null;
    if (deltaMs <= 0) return;
  }

  const before = travelProgress(state);
  const slowdown = Math.min(deltaMs, state.bumpMs);
  const nextElapsed = Math.min(state.durationMs, state.elapsed + deltaMs - slowdown * .55);
  const contact = state.objects.find(object => !object.resolved && object.lane === state.lane &&
    (object.kind === 'thin-ice' || (state.modeId && ['hole', 'camp'].includes(object.kind))) &&
    object.at >= before && object.at <= nextElapsed / state.durationMs);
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
      durationMs: recoveryDurationMs,
      remainingMs: recoveryDurationMs,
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
