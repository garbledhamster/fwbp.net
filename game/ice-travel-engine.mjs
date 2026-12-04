// The course uses normalized positions so the same layout works at every speed.
export function createTravelState({ durationMs, maxCoins, cellId = "" }) {
  let seed = 2166136261;
  for (const c of String(cellId)) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const objects = [];
  const count = Math.max(0, Math.floor(maxCoins));
  for (let i = 0; i < count; i++) objects.push({ kind: 'coin', lane: Math.floor(random() * 3), at: .18 + .72 * (i + 1) / (count + 1), resolved: false });
  for (let i = 0; i < 5; i++) objects.push({ kind: i % 2 ? 'camp' : 'hole', lane: Math.floor(random() * 3), at: .22 + i * .145, resolved: false });
  return { durationMs, elapsed: 0, lane: 1, visualLane: 1, paused: false, bumpMs: 0, coins: 0, objects, arrived: false };
}
export function steerTravel(state, direction) {
  if (!state.paused && !state.arrived) state.lane = Math.max(0, Math.min(2, state.lane + Math.sign(direction)));
}
export function advanceTravel(state, deltaMs) {
  if (state.paused || state.arrived || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  const before = state.elapsed / state.durationMs;
  const slowdown = Math.min(deltaMs, state.bumpMs);
  state.bumpMs = Math.max(0, state.bumpMs - deltaMs);
  state.elapsed = Math.min(state.durationMs, state.elapsed + deltaMs - slowdown * .55);
  const progress = state.elapsed / state.durationMs;
  for (const object of state.objects) {
    if (!object.resolved && object.at >= before && object.at <= progress) {
      object.resolved = true;
      if (object.lane === state.lane) {
        if (object.kind === 'coin') state.coins++;
        else state.bumpMs = 700;
      }
    }
  }
  state.arrived = state.elapsed >= state.durationMs;
}
