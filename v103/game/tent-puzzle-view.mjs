// Keep the asset order aligned with the existing saved tile IDs.
const supplies = [
  ['tent poles', 'tent-poles'],
  ['tarp', 'tarp'],
  ['ice anchors', 'ice-anchors'],
  ['guyline', 'guyline'],
].map(([name, filename]) => ({
  name,
  src: new URL(`../assets/fishing/tent-puzzle/${filename}.png`, import.meta.url).href,
}));

function setupStage({ won, progress, goal }) {
  if (won) return ['secured', 'Tent anchored'];
  if (progress >= goal * 2 / 3) return ['canvas', 'Pull the canvas tight'];
  if (progress > 0) return ['frame', 'Poles standing'];
  return ['kit', 'Supplies laid out'];
}

// The caller supplies a transaction-backed action and resolves the walk when closed.
export async function openTentPuzzle({ act, personal = false }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'tent-puzzle';
  dialog.setAttribute('aria-labelledby', 'tent-puzzle-title');
  dialog.innerHTML = `<style>
    .tent-puzzle { box-sizing:border-box; width:min(94vw, 29rem); max-height:90dvh; overflow:auto; border:3px solid #344d50; border-radius:1rem; background:#f4ead2; color:#1e3233; padding:1rem; font:inherit; }
    .tent-puzzle::backdrop { background:rgba(8,25,30,.72); }
    .tent-puzzle h2 { margin:.1rem 0 .5rem; } .tent-puzzle p { margin:.5rem 0; }
    .tent-puzzle button { font:inherit; cursor:pointer; min-height:44px; border:2px solid #42656a; border-radius:.5rem; background:#fffaf0; color:#1e3233; padding:.45rem .65rem; }
    .tent-puzzle button:focus-visible { outline:3px solid #c37118; outline-offset:2px; }
    .tent-puzzle [data-actions] { display:flex; flex-wrap:wrap; gap:.5rem; margin:.8rem 0; }
    .tent-puzzle [data-board] { display:grid; grid-template-columns:repeat(5,1fr); gap:.3rem; max-width:21rem; margin:.8rem auto; }
    .tent-puzzle [data-tile] { display:grid; place-items:center; aspect-ratio:1; min-width:0; padding:0; }
    .tent-puzzle [data-tile] img { display:block; width:82%; height:82%; object-fit:contain; pointer-events:none; }
    .tent-puzzle [data-tile][aria-pressed=true] { outline:3px solid #b25b10; outline-offset:-4px; background:#ffe0a9; }
    .tent-puzzle [data-build] { display:grid; grid-template-columns:minmax(0, 1.1fr) minmax(0, 1fr); align-items:center; gap:.45rem;
      margin:.4rem 0; padding:.28rem .5rem; border:1px solid #344d50; border-radius:.6rem;
      background:radial-gradient(ellipse at 25% 68%, #5e6654, #213b3b 70%); color:#fff0ce; }
    .tent-puzzle [data-build][hidden] { display:none; }
    .tent-puzzle [data-build] img { display:block; width:100%; height:clamp(64px,11dvh,102px); object-fit:contain; }
    .tent-puzzle [data-build] p { margin:.1rem 0; font-size:.86rem; line-height:1.2; }
    .tent-puzzle [data-stage] { color:#ffe0a9; }
    .tent-puzzle [data-notice] { min-height:1.4em; }
  </style>
  <h2 id="tent-puzzle-title">Tackle tent</h2>
  <p data-intro>Help set up the tent for 5 coins. Starting the puzzle uses your tent choice for this fishing day.</p>
  <div data-actions><button type="button" data-start>Help set up</button></div>
  <div data-build hidden><img alt=""><div><strong data-stage></strong><p data-progress></p></div></div>
  <p data-instructions hidden>Swap neighboring supplies to line up three of the same kind. You can return to this board anytime today.</p>
  <div data-board aria-label="Tent setup board"></div>
  <div data-actions><button type="button" data-reshuffle hidden>Reshuffle board</button><button type="button" data-close>Return to walk</button></div>
  <p data-notice role="status" aria-live="polite"></p>`;
  if (personal) {
    dialog.querySelector('#tent-puzzle-title').textContent = 'Pitch shelter';
    dialog.querySelector('[data-intro]').textContent = 'Set up your equipped shelter. Your progress is saved for this fishing day.';
    dialog.querySelector('[data-start]').textContent = 'Pitch shelter';
    dialog.querySelector('[data-close]').textContent = 'Back';
  }
  document.body.append(dialog);
  const get = selector => dialog.querySelector(selector);
  const board = get('[data-board]');
  const build = get('[data-build]');
  const stageArt = build.querySelector('img');
  const notice = get('[data-notice]');
  let selected = null;
  let state = null;
  let busy = false;
  let closed = false;
  const previousFocus = document.activeElement;
  const render = result => {
    state = result?.profile?.day?.[personal ? 'personalShelter' : 'tentChoice'] ?? null;
    const unavailable = result?.status === 'stale-day' || result?.status === 'stale-save';
    const help = !unavailable && state?.branch === 'help';
    const hint = !unavailable && state?.branch === 'hint';
    get('[data-start]').hidden = help || hint || unavailable;
    get('[data-intro]').hidden = help || hint || unavailable;
    build.hidden = !help;
    if (help) {
      const [stage, description] = setupStage(state);
      if (build.dataset.build !== stage) {
        stageArt.src = new URL(`../assets/fishing/tent-puzzle/setup-${stage}.webp`, import.meta.url).href;
        build.dataset.build = stage;
      }
      get('[data-stage]').textContent = description;
      get('[data-progress]').textContent = personal
        ? (state.won ? 'Shelter set up for today.' : `${state.progress} of ${state.goal} matched`)
        : (state.won ? 'Tent set up! You earned 5 coins.' : `${state.progress} of ${state.goal} matched · reward: 5 coins`);
    }
    get('[data-instructions]').hidden = !help || state.won;
    get('[data-reshuffle]').hidden = !help || state.won;
    board.replaceChildren();
    if (help && !state.won) state.board.forEach((kind, index) => {
      const tile = document.createElement('button');
      tile.type = 'button'; tile.dataset.tile = String(index); tile.dataset.kind = String(kind);
      const supply = supplies[kind];
      const art = document.createElement('img');
      art.src = supply.src;
      art.alt = '';
      art.draggable = false;
      tile.append(art);
      tile.title = supply.name;
      tile.setAttribute('aria-label', `Row ${Math.floor(index / 5) + 1}, column ${index % 5 + 1}, ${supply.name}`);
      tile.setAttribute('aria-pressed', String(selected === index));
      board.append(tile);
    });
    const messages = {
      'no-lead': 'There is no reachable rare-fish lead right now. You can still choose either option later.',
      'hint-locked': 'You chose the rare-fish lead today. Help will be available next fishing day.',
      'help-locked': 'You chose to help today. Finish or return to this board later.',
      'no-match': 'That swap does not make a match of three. Try another pair.',
      'invalid-swap': 'Choose two neighboring supplies.',
      'stale-board': 'This board changed in another tab. The latest board is shown.',
      'stale-day': personal ? 'This fishing day has ended. Go back.' : 'This fishing day has ended. Return to the walk.',
      'stale-save': personal ? 'This save changed. Go back.' : 'This save changed. Return to the walk.',
      'invalid-wallet': 'Could not save the reward. Please return and try again.',
      'no-shelter': 'Equip an owned shelter before pitching.',
      'no-spot': 'Reach a fishing spot before pitching.',
      'won': personal ? 'Your shelter is ready for today.' : 'The tent is ready and your 5 coins are saved.'
    };
    notice.textContent = unavailable ? messages[result.status] : hint ? messages['hint-locked'] : messages[result?.status] ?? '';
  };
  async function run(command) {
    if (busy || closed) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    try { render(await act(command)); }
    catch { notice.textContent = 'Couldn’t save that choice. Please try again.'; }
    finally { busy = false; dialog.removeAttribute('aria-busy'); }
  }
  get('[data-start]').addEventListener('click', () => run({ action: 'start' }));
  get('[data-reshuffle]').addEventListener('click', () => { selected = null; run({ action: 'reshuffle', revision: state.revision }); });
  board.addEventListener('click', event => {
    const tile = event.target.closest('[data-tile]');
    if (!tile || busy || !state) return;
    const index = Number(tile.dataset.tile);
    if (selected === null) {
      selected = index;
      tile.setAttribute('aria-pressed', 'true');
      notice.textContent = `${supplies[state.board[index]].name} selected. Choose a neighboring supply.`;
    } else if (selected === index) {
      selected = null; tile.setAttribute('aria-pressed', 'false'); notice.textContent = 'Selection cleared.';
    } else {
      const from = selected; selected = null;
      run({ action: 'swap', from, to: index, revision: state.revision }).then(() => board.querySelector(`[data-tile="${index}"]`)?.focus());
    }
  });
  get('[data-close]').addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.showModal();
  const finished = new Promise(resolve => dialog.addEventListener('close', () => {
    closed = true; dialog.remove(); previousFocus?.focus?.(); resolve();
  }, { once: true }));
  await run({ action: 'status' });
  return finished;
}
