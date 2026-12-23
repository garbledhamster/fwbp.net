// A saved board and seed make each move replayable inside the profile transaction.
const SIDE = 5;
const GOAL = 12;
const next = seed => (Math.imul(seed, 1664525) + 1013904223) >>> 0;
const seedFor = id => [...String(id)].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) || 1;

function matches(board) {
  const found = new Set();
  for (let i = 0; i < 25; i++) {
    if (i % SIDE < 3 && board[i] === board[i + 1] && board[i] === board[i + 2]) {
      found.add(i); found.add(i + 1); found.add(i + 2);
    }
    if (i < 15 && board[i] === board[i + 5] && board[i] === board[i + 10]) {
      found.add(i); found.add(i + 5); found.add(i + 10);
    }
  }
  return found;
}
function adjacent(a, b) {
  return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < 25 && b < 25 &&
    (Math.abs(a - b) === 5 || (Math.floor(a / 5) === Math.floor(b / 5) && Math.abs(a - b) === 1));
}
function swapped(board, a, b) {
  const copy = board.slice(); [copy[a], copy[b]] = [copy[b], copy[a]]; return copy;
}
function hasMove(board) {
  return board.some((_, i) => [i + 1, i + 5].some(j => adjacent(i, j) && matches(swapped(board, i, j)).size));
}
function freshBoard(seed) {
  // Fill without existing matches and retry until a legal swap exists.
  for (;;) {
    const board = [];
    for (let i = 0; i < 25; i++) {
      const choices = [0, 1, 2, 3].filter(v => !(i % 5 >= 2 && board[i - 1] === v && board[i - 2] === v)
        && !(i >= 10 && board[i - 5] === v && board[i - 10] === v));
      seed = next(seed); board.push(choices[(seed >>> 16) % choices.length]);
    }
    if (hasMove(board)) return { board, seed };
  }
}
function resolve(board, seed) {
  let removed = 0;
  for (let cascade = 0; ; cascade++) {
    if (cascade >= 100) { ({ board, seed } = freshBoard(seed)); break; }
    const hit = matches(board);
    if (!hit.size) break;
    removed += hit.size;
    for (let col = 0; col < SIDE; col++) {
      const remaining = [];
      for (let row = SIDE - 1; row >= 0; row--) {
        const i = row * SIDE + col;
        if (!hit.has(i)) remaining.push(board[i]);
      }
      for (let row = SIDE - 1; row >= 0; row--) {
        if (remaining.length) board[row * SIDE + col] = remaining.shift();
        else { seed = next(seed); board[row * SIDE + col] = (seed >>> 16) % 4; }
      }
    }
  }
  if (!hasMove(board)) ({ board, seed } = freshBoard(seed));
  return { board, seed, removed };
}

export function applyTentAction(profile, command, leadForProfile = () => null, options = {}) {
  const personal = options.personal === true;
  const key = personal ? 'personalShelter' : 'tentChoice';
  if ((profile?.saveEpoch ?? null) !== (command?.saveEpoch ?? null)) return { profile, status: 'stale-save' };
  if (!profile?.day || profile.day.id !== command?.dayId) return { profile, status: 'stale-day' };
  const choice = profile.day[key];
  const save = (tentChoice, status, extra = {}) => ({ profile: { ...profile, revision: (profile.revision ?? 0) + 1, day: { ...profile.day, [key]: tentChoice } }, status, ...extra });
  if (command.action === 'status') return { profile, status: choice?.branch ?? 'available', ...(choice?.lead ? { lead: choice.lead } : {}) };
  if (command.action === 'hint' && !personal) {
    if (choice?.branch === 'help') return { profile, status: 'help-locked' };
    if (choice?.branch === 'hint') return { profile, status: 'hint', lead: choice.lead };
    const lead = leadForProfile(profile);
    if (!lead) return { profile, status: 'no-lead' };
    return save({ branch: 'hint', lead }, 'hint', { lead });
  }
  if (command.action === 'start') {
    if (choice?.branch === 'hint') return { profile, status: 'hint-locked', lead: choice.lead };
    if (choice?.branch === 'help') return { profile, status: choice.won ? 'won' : 'help' };
    let shelter;
    if (personal) {
      shelter = options.shelterForProfile?.(profile);
      if (!shelter) return { profile, status: 'no-shelter' };
      if (!options.spotForProfile?.(profile)) return { profile, status: 'no-spot' };
    }
    const { board, seed } = freshBoard(seedFor(`${profile.day.id}${personal ? ':personal-shelter' : ''}`));
    return save({ branch: 'help', board, seed, revision: 0, progress: 0, goal: GOAL, won: false,
      ...(personal && { shelterId: shelter, dayId: profile.day.id, saveEpoch: profile.saveEpoch ?? null }) }, 'help');
  }
  if (choice?.branch !== 'help') return { profile, status: choice?.branch === 'hint' ? 'hint-locked' : 'not-started' };
  if (choice.won) return { profile, status: 'won' };
  if (command.revision !== choice.revision) return { profile, status: 'stale-board' };
  if (command.action === 'reshuffle') {
    const { board, seed } = freshBoard(choice.seed);
    return save({ ...choice, board, seed, revision: choice.revision + 1 }, 'help');
  }
  if (command.action !== 'swap' || !adjacent(command.from, command.to)) return { profile, status: 'invalid-swap' };
  const board = swapped(choice.board, command.from, command.to);
  if (!matches(board).size) return { profile, status: 'no-match' };
  const result = resolve(board, choice.seed);
  const progress = Math.min(choice.goal, choice.progress + result.removed);
  const won = progress >= choice.goal;
  if (won && !personal && !Number.isSafeInteger((profile.coins ?? 0) + 5)) return { profile, status: 'invalid-wallet' };
  const saved = save({ ...choice, board: result.board, seed: result.seed, revision: choice.revision + 1, progress, won }, won ? 'won' : 'help');
  if (won && !personal) saved.profile = { ...saved.profile, coins: (profile.coins ?? 0) + 5 };
  return saved;
}
