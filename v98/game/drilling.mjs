// Auger speed changes the number of strokes and the length of the pressure holds.
// Skill capacity lives in the saved fishing day.
export const augers = [
  { id: 'hand-auger', name: 'Hand auger', cost: 0, tapReduction: 0, holdScale: 1,
    effect: 'The starter hand crank. Tap to clear chips, then hold to cut.' },
  { id: 'cordless-auger', name: 'Cordless auger', cost: 30, level: 2, tapReduction: 2, holdScale: .72,
    effect: 'A cordless motor clears chips with fewer taps and cuts with shorter holds.' },
  { id: 'brushless-auger', name: 'Brushless auger', cost: 90, level: 4, tapReduction: 3, holdScale: .54,
    effect: 'The fastest auger clears ice in the fewest strokes and pushes through with brief holds.' },
];
export const starterAuger = augers[0];
export const equippedAuger = profile => augers.find(auger => auger.id === profile?.equipped?.auger) ?? starterAuger;
export const drillPracticeMilestones = [3, 8, 16];
export const activeDrillLimit = 9000;

export function drillPasses(auger, depthFt) {
  const edge = depthFt >= 15 ? 1 : 0;
  const deep = depthFt >= 25 ? 1 : 0;
  return [4, 5 + deep, 3].map((taps, index) => ({
    taps: Math.max(2, taps + edge - auger.tapReduction),
    holdMs: Math.round([440, 560, 660][index] * auger.holdScale),
  }));
}

export function newDrillRound(passes, { oneHold = false } = {}) {
  return { passes, oneHold, heldMs: 0, pass: 0, taps: 0, pressedAt: null, phaseAtPress: null, started: null, lastInput: null, result: null };
}

export function drillPhase(round) {
  if (round.result) return 'complete';
  if (round.oneHold) return 'hold';
  return round.taps < round.passes[round.pass].taps ? 'tap' : 'hold';
}

export function drillPressure(round, now) {
  if (round.oneHold) return Math.min(1, (round.heldMs + (round.pressedAt === null ? 0 : Math.max(0, now - round.pressedAt))) / 2400);
  if (round.pressedAt === null || round.phaseAtPress !== 'hold') return 0;
  return Math.min(1, (now - round.pressedAt) / round.passes[round.pass].holdMs);
}

export function pressDrill(round, now) {
  if (round.result || round.pressedAt !== null) return;
  round.started ??= now;
  round.lastInput = now;
  round.pressedAt = now;
  round.phaseAtPress = drillPhase(round);
}

export function advanceDrill(round, now) {
  if (round.result || round.started === null) return;
  if (round.oneHold && drillPressure(round, now) >= 1) {
    round.result = 'manual';
    return;
  }
  if (!round.oneHold && drillPressure(round, now) >= 1) {
    round.pass++;
    round.taps = 0;
    round.phaseAtPress = null;
    if (round.pass === round.passes.length) {
      round.result = 'manual';
      return;
    }
  }
  if (now - round.started >= activeDrillLimit) {
    round.result = round.pressedAt !== null || now - round.lastInput < 2000 ? 'assisted' : 'idle';
  }
}

export function releaseDrill(round, now, canceled = false) {
  if (round.pressedAt === null) return;
  if (!canceled && !round.result) {
    advanceDrill(round, now);
    if (round.oneHold && !round.result) round.heldMs += Math.max(0, now - round.pressedAt);
    if (!round.result && round.phaseAtPress === 'tap') round.taps++;
    round.lastInput = now;
  }
  if (canceled) round.lastInput = -Infinity;
  round.pressedAt = null;
  round.phaseAtPress = null;
}
