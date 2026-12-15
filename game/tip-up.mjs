import { createDrillingDialog } from './drilling-dialog.mjs';
import { equippedAuger } from './drilling.mjs';
import { illustratedFish } from './species-catalog.mjs?v=painted-fish';

const baitNames = { hotdog: 'Hot dog', sucker: 'Sucker minnow' };
const flag = `<svg class="tackle-icon" viewBox="0 0 36 36" aria-hidden="true">
  <path d="M10 32V3" stroke="#fff1c5" stroke-width="3"/>
  <path d="M11 3Q17 1 23 4T34 4L31 17Q26 20 21 17T11 17Z" fill="#ff5b31" stroke="#74230d"/>
  <path d="M3 31H27M8 28L24 33" stroke="#e9b363" stroke-width="4" stroke-linecap="round"/>
</svg>`;
const rig = `<svg class="tip-rig" viewBox="0 0 120 108" aria-hidden="true">
  <ellipse cx="60" cy="94" rx="55" ry="12" fill="#8aafbc"/>
  <ellipse cx="60" cy="91" rx="48" ry="11" fill="#163948" stroke="#f6f7df" stroke-width="3"/>
  <path d="M58 101V58" stroke="#5f371e" stroke-width="6"/>
  <path d="M9 84L108 96M11 98L107 84" stroke="#653c21" stroke-width="10"/>
  <path d="M9 81L108 93M11 95L107 81" stroke="#e8aa50" stroke-width="6"/>
  <circle cx="57" cy="68" r="12" fill="#284a46" stroke="#ffce70" stroke-width="3"/>
  <circle cx="57" cy="68" r="4" fill="#ffd483"/>
  <g class="tip-spring"><path d="M35 85V7" stroke="#303d37" stroke-width="3"/>
  <path d="M35 7C57 0 61 18 84 10L79 36C61 44 52 26 35 33Z" fill="#ff522a" stroke="#ad371d" stroke-width="2"/></g>
</svg>`;

export function createTipButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.tipUp = '';
  button.hidden = true;
  button.innerHTML = flag + '<span>Tip-up</span>';
  return button;
}

export function showTipButton(button, tip, elapsed, blocked) {
  const raised = Boolean(tip && elapsed >= tip.flagAt);
  const changed = raised && !button.hasAttribute('data-flag-up');
  button.toggleAttribute('data-flag-up', raised);
  button.toggleAttribute('data-armed', Boolean(tip));
  const label = raised ? 'Flag up!' : tip ? 'Set · ' + tip.cellId : 'Tip-up';
  const span = button.querySelector('span');
  if (span.textContent !== label) span.textContent = label;
  button.title = tip ? baitNames[tip.bait] + ' at ' + tip.cellId + (blocked ? ' · Finish your fight first' : '') : 'Drill and set a tip-up';
  button.disabled = blocked;
  return changed;
}

// Open one native modal over the suspended outing. Its own drill, approach
// and hand pulls never advance a rod fight or the fishing clock.
export function openTipUp({ hole, profile, elapsed, audio, save, onClose, reduced }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'tip-panel';
  dialog.setAttribute('aria-labelledby', 'tip-title');
  dialog.innerHTML = `<h2 id="tip-title"></h2>
    <div class="tip-lake" aria-hidden="true">
      <div class="tip-runner"></div>${rig}
      <div class="tip-catch"></div>
    </div>
    <p role="status"></p>
    <div class="tip-controls"></div>
    <button type="button" data-tip-back>Back to fishing</button>`;
  document.body.append(dialog);
  const title = dialog.querySelector('h2');
  const message = dialog.querySelector('p');
  const actions = dialog.querySelector('.tip-controls');
  const back = dialog.querySelector('[data-tip-back]');
  const tip = profile.day.tipUp;
  let saving = false, timer, drill;
  back.onclick = () => dialog.close();
  dialog.oncancel = e => { if (saving) e.preventDefault(); };
  dialog.onclose = () => {
    clearTimeout(timer);
    drill?.dispose();
    dialog.remove();
    onClose();
  };
  function screen(stage, heading, text) {
    dialog.dataset.step = stage;
    title.textContent = heading;
    message.textContent = text;
    actions.replaceChildren();
  }
  function option(label, fn, image) {
    const button = document.createElement('button');
    button.type = 'button';
    if (image) button.innerHTML = `<img src="./assets/fishing/tackle/${image}" alt="">`;
    button.append(label);
    button.onclick = fn;
    actions.append(button);
    return button;
  }
  async function change(type, bait) {
    if (saving) return;
    saving = true;
    dialog.inert = false;
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    try {
      const result = await save(type, tip?.id, bait);
      if (['tip-drilled', 'tip-set', 'tip-cleared', 'awarded'].includes(result.status)) return result;
      screen('error', 'Check your outing', 'The saved day changed. Reopen Campaign before trying again.');
    } catch {
      message.textContent = 'Couldn’t save. Try again or return to fishing.';
    } finally {
      saving = false;
      for (const b of dialog.querySelectorAll('button')) b.disabled = false;
    }
    back.focus();
  }
  function chooseBait() {
    screen('bait', 'Bait the tip-up', 'Hot dogs draw pike and muskie. Sucker minnows can also draw walleye.');
    for (const [bait, label] of Object.entries(baitNames)) {
      option(label, async () => {
        if (await change('set-tip', bait)) dialog.close();
      }, bait === 'hotdog' ? 'hotdog.svg' : 'minnow.webp');
    }
    actions.firstElementChild.focus();
  }
  function startDrill() {
    const dispose = () => {
      drill.dialog.close();
      drill.dispose();
      drill = undefined;
    };
    drill = createDrillingDialog({
      onBack: () => { dispose(); actions.firstElementChild.focus(); },
      onFinish: async () => {
        dispose();
        if (await change('drill-tip')) chooseBait();
      },
    });
    document.body.append(drill.dialog);
    drill.dialog.querySelector('h2').textContent = 'Drill the tip-up hole';
    drill.dialog.querySelector('[data-drill-back]').textContent = 'Back to tip-up';
    drill.open(hole, equippedAuger(profile), audio, { oneHold: true });
  }
  function pullByHand() {
    screen('pull', 'Hand over hand', 'Pull four times to land the fish. The last pull uses one attempt.');
    let pulls = 0;
    const progress = document.createElement('progress');
    progress.max = 4;
    progress.value = 0;
    progress.setAttribute('aria-label', 'Line pulled in');
    actions.append(progress);
    const pull = option('Pull line', async () => {
      if (saving) return;
      if (pulls < 3) {
        progress.value = ++pulls;
        audio.play('reel');
        message.textContent = `${4 - pulls} ${pulls === 3 ? 'pull' : 'pulls'} left · 1 attempt to land`;
        if (!reduced) dialog.querySelector('.tip-rig').animate([{ translate: '0 -6px' }, { translate: '0 0' }], 180);
        return;
      }
      const result = await change('land-tip');
      if (!result) return;
      const fish = result.profile.landedFish[result.key];
      screen('landed', fish.name, `${fish.length} in · ${fish.grade} · +${fish.points} pts · ${baitNames[tip.bait]} at ${tip.cellId}`);
      dialog.querySelector('.tip-catch').innerHTML = illustratedFish(fish.speciesId, 'swim');
      audio.play('landed');
      back.textContent = result.profile.day.attempts.length === 6 ? 'Day recap' : 'Keep fishing';
      back.focus();
    });
    pull.focus();
  }
  if (tip) {
    const ready = elapsed >= tip.flagAt;
    screen(ready ? 'flag' : 'waiting', ready ? 'Flag up!' : 'Tip-up set',
      baitNames[tip.bait] + ' · ' + tip.cellId + (ready ? ' · Something’s taking line!' : ' · Keep fishing until the flag pops.'));
    if (ready) option('Run to flag', () => {
      screen('running', 'Across the ice', 'Heading to the flag at ' + tip.cellId + '…');
      if (reduced) pullByHand();
      else timer = setTimeout(pullByHand, 1450);
    });
    else option('Pick up tip-up', async () => { if (await change('clear-tip')) dialog.close(); });
  } else if (profile.day.tipHole === hole.id) chooseBait();
  else {
    screen('drill', 'Set a tip-up', 'Drill a second hole beside ' + hole.id + '. Keep jigging at your first hole while you watch the flag.');
    option('Drill nearby hole', startDrill);
  }
  dialog.showModal();
}
