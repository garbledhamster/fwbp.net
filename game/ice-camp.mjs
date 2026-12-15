import { campDecor, campShelters, campState, equippedCampShelter, placedCampDecor } from './ice-camp-model.mjs?v=shelter-fishing';
import { currentCampaignSpot } from './profile.mjs?v=mille-lacs';
import { openTentPuzzle } from './tent-puzzle-view.mjs?v=mille-lacs';

const shelterArt = {
  tent: new URL('../assets/fishing/travel/tent.webp', import.meta.url).href,
  'ice-castle': new URL('../assets/fishing/travel/ice-castle.webp', import.meta.url).href,
};
const slotLabels = { wall: 'Wall', shelf: 'Shelf', tv: 'TV stand', bench: 'Bench' };
const statusLabels = {
  'shelter-bought': 'Shelter purchased.', 'shelter-equipped': 'Shelter equipped.',
  'decor-bought': 'Decoration purchased.', 'decor-placed': 'Decoration placed.',
  'decor-removed': 'Decoration removed.', 'already-owned': 'You already own this.',
  'already-equipped': 'This shelter is equipped.', 'already-placed': 'It’s already here.',
  'slot-empty': 'This spot is empty.', 'unaffordable': 'You need more coins.',
  'not-owned': 'Buy this item before placing it.', 'stale-save': 'This save changed. Go back to the map.',
  'incompatible-slot': 'This decoration needs a different spot.',
};

function ensureStyle() {
  if (document.querySelector('link[data-ice-camp]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./ice-camp.css?v=painted-shelter', import.meta.url).href;
  link.dataset.iceCamp = '';
  document.head.append(link);
}

function decorMarkup(parts) {
  return parts.map(([slot, item]) =>
    `<span class="ice-camp-prop" data-slot="${slot}" data-item="${item}"></span>`).join('');
}

function shelterMarkup(camp, shelterId) {
  const art = shelterArt[shelterId];
  if (!art) return '';
  return `<img class="ice-camp-shelter-art" src="${art}" alt="">
    ${decorMarkup(placedCampDecor(camp, shelterId))}`;
}

function interiorMarkup(parts) {
  return `<div class="ice-camp-interior">
    <div class="ice-camp-cutaway"></div>
    <div class="ice-camp-fishing-station">
      <div class="ice-camp-furnishings">${decorMarkup(parts)}</div>
      <img class="ice-camp-seated" src="${new URL('../assets/fishing/camp/seated-player.webp', import.meta.url).href}" alt="">
      <span class="ice-camp-auger-hole"></span>
      <svg class="ice-camp-surface-rig" viewBox="0 0 185 120" aria-hidden="true">
        <path d="M65 67 Q100 38 142 48" style="stroke:#231c1b;stroke-width:4;vector-effect:non-scaling-stroke"></path>
        <path class="ice-camp-rod" d="M65 67 Q100 38 142 48" style="stroke:#e8bb72;stroke-width:2;vector-effect:non-scaling-stroke"></path>
        <path class="ice-camp-surface-line" d="M142 48 Q161 71 166 113"></path>
      </svg>
    </div>
  </div>`;
}

export function mountIceCampView(parent) {
  ensureStyle();
  const view = document.createElement('div');
  view.className = 'ice-camp-scene';
  view.hidden = true;
  view.setAttribute('aria-hidden', 'true');
  parent.append(view);
  let signature = '', lastProfile, lastSpot, lastLineStyle, lastTension;
  return {
    show(profile, cell) {
      view.hidden = !cell;
      if (!cell || (lastProfile === profile && lastSpot === cell.id)) return;
      lastProfile = profile;
      lastSpot = cell.id;
      const shelterId = equippedCampShelter(profile);
      const parts = placedCampDecor(campState(profile), shelterId);
      const next = JSON.stringify([cell.id, shelterId, parts]);
      if (next === signature) return;
      signature = next;
      view.dataset.shelter = shelterId;
      view.dataset.spot = cell.id;
      const side = (cell.id.charCodeAt(0) + cell.id.charCodeAt(1)) % 2 ? 'left' : 'right';
      view.innerHTML = shelterId === 'open-ice'
        ? `<span class="ice-camp-angler" data-side="${side}"></span>`
        : interiorMarkup(parts);
    },
    rig(style, tight = false) {
      if (style === lastLineStyle && tight === lastTension) return;
      lastLineStyle = style;
      lastTension = tight;
      view.toggleAttribute('data-rig-live', Boolean(style));
      if (!style) return;
      view.style.setProperty('--camp-line-color', tight ? style.pull : style.color);
      view.style.setProperty('--camp-line-width', tight ? style.width + .4 : style.width);
    }
  };
}

// Capture the day and save before opening; every action is checked in the save transaction.
export async function openPersonalShelter({ profile, apply }) {
  const dayId = profile?.day?.id;
  const saveEpoch = profile?.saveEpoch ?? null;
  let latest = profile;
  await openTentPuzzle({ personal: true, act: async command => {
    const result = await apply({ ...command, type: 'personal-shelter', dayId, saveEpoch });
    latest = result.profile;
    return result;
  } });
  return latest;
}

export function openIceCamp({ profile, apply }) {
  ensureStyle();
  const dialog = document.createElement('dialog');
  dialog.className = 'ice-camp-picker';
  dialog.setAttribute('aria-labelledby', 'ice-camp-title');
  dialog.innerHTML = `
    <header class="ice-camp-header"><button type="button" data-camp-back>Back to map</button>
      <h2 id="ice-camp-title">Fishing camp</h2><p data-camp-wallet></p></header>
    <div class="ice-camp-body">
      <section class="ice-camp-preview" aria-label="Shelter preview">
        <h3 data-camp-current tabindex="-1"></h3>
        <div class="ice-camp-preview-art" data-camp-preview aria-hidden="true"></div>
        <p role="status" data-camp-message></p>
        <p data-camp-pitch-status></p><button type="button" data-camp-pitch hidden>Pitch shelter</button>
      </section>
      <div class="ice-camp-shop">
        <section aria-labelledby="camp-shelters"><h3 id="camp-shelters">Shelters</h3><ul data-camp-shelters></ul></section>
        <section aria-labelledby="camp-slots"><h3 id="camp-slots">Placements</h3><div data-camp-slots></div></section>
        <section aria-labelledby="camp-decor"><h3 id="camp-decor">Decor</h3><ul data-camp-decor></ul></section>
      </div>
    </div>`;
  document.body.append(dialog);
  let pending = false;
  let previewId = campState(profile).shelterId;
  const get = selector => dialog.querySelector(selector);
  const button = (text, action, data, disabled = false) =>
    `<button type="button" data-camp-action="${action}" ${data} ${disabled ? 'disabled' : ''}>${text}</button>`;
  const slotRow = (slot, camp) => {
    const installed = camp.placements[camp.shelterId]?.[slot];
    const choices = campDecor.filter(item => camp.ownedDecor.includes(item.id) && item.slots.includes(slot));
    if (!choices.length && !installed) return `<p class="ice-camp-empty">${slotLabels[slot]} · Empty</p>`;
    return `<div class="ice-camp-slot"><label for="camp-slot-${slot}">${slotLabels[slot]}</label>
      <select id="camp-slot-${slot}" data-slot-select="${slot}" ${pending ? 'disabled' : ''}>
        <option value="">Empty</option>
        ${choices.map(item => `<option value="${item.id}" ${item.id === installed ? 'selected' : ''}>${item.label}</option>`).join('')}
      </select></div>`;
  };
  function draw() {
    const camp = campState(profile);
    const current = campShelters.find(item => item.id === camp.shelterId) ?? campShelters[0];
    const preview = campShelters.find(item => item.id === previewId) ?? current;
    const balance = profile.coins ?? 0;
    const costLabel = cost => `${cost} ${cost === 1 ? 'coin' : 'coins'}`;
    const afford = cost => balance >= cost || profile.cheats?.unlimited;
    get('[data-camp-wallet]').textContent = `${balance.toLocaleString()} coins`;
    const pitched = profile.day?.personalShelter;
    const spot = currentCampaignSpot(profile);
    const canPitch = Boolean(spot && (pitched || (current.id !== 'open-ice' && camp.ownedShelters.includes(current.id))));
    const pitch = get('[data-camp-pitch]');
    pitch.hidden = !canPitch;
    pitch.disabled = pending || Boolean(pitched?.won);
    pitch.textContent = pitched?.won ? 'Shelter pitched' : pitched ? 'Resume shelter setup' : 'Pitch shelter';
    const pitchedName = campShelters.find(item => item.id === pitched?.shelterId)?.label ?? 'Shelter';
    get('[data-camp-pitch-status]').textContent = pitched?.won ? `${pitchedName} is set up for today.`
      : pitched ? `${pitchedName} setup is saved for today.`
        : canPitch ? `Pitch at ${spot.id}.` : '';
    get('[data-camp-preview]').innerHTML = `<div class="ice-camp-preview-model">${shelterMarkup(camp, preview.id)}</div>`;
    get('[data-camp-current]').textContent = preview.id === current.id
      ? `${current.label} · Equipped`
      : `${preview.label} preview · ${current.label} equipped`;
    get('[data-camp-shelters]').innerHTML = campShelters.map(item => {
      const owned = item.id === 'open-ice' || camp.ownedShelters.includes(item.id);
      const equipped = item.id === camp.shelterId;
      const action = equipped ? '<span class="ice-camp-equipped">Equipped</span>'
        : owned ? button(`Equip ${item.label}`, 'equip-shelter', `data-shelter="${item.id}"`, pending)
          : button(`Buy ${item.label} · ${costLabel(item.cost)}`, 'buy-shelter', `data-shelter="${item.id}"`, pending || !afford(item.cost));
      return `<li><span><strong>${item.label}</strong><small>${item.slots.map(slot => slotLabels[slot]).join(', ')}</small></span><span class="ice-camp-shelter-actions"><button type="button" data-camp-preview-shelter="${item.id}" aria-label="Preview ${item.label}" aria-pressed="${item.id === previewId}">Preview</button>${action}</span></li>`;
    }).join('');
    get('[data-camp-slots]').innerHTML = current.slots.length
      ? current.slots.map(slot => slotRow(slot, camp)).join('')
      : '<p class="ice-camp-empty">Equip a shelter to place decor.</p>';
    get('[data-camp-decor]').innerHTML = campDecor.map(item => {
      const action = camp.ownedDecor.includes(item.id) ? '<span class="ice-camp-equipped">Owned</span>'
        : button(`Buy ${item.label} · ${costLabel(item.cost)}`, 'buy-decor', `data-item="${item.id}"`, pending || !afford(item.cost));
      return `<li><span><strong>${item.label}</strong><small>${item.slots.map(slot => slotLabels[slot]).join(', ')}</small></span>${action}</li>`;
    }).join('');
  }
  async function change(command, preferred) {
    if (pending) return;
    pending = true;
    dialog.setAttribute('aria-busy', 'true');
    draw();
    try {
      const result = await apply(command);
      profile = result.profile;
      if (result.status === 'shelter-equipped') previewId = command.shelterId;
      get('[data-camp-message]').textContent = statusLabels[result.status] ?? 'Couldn’t save that change.';
    } catch {
      get('[data-camp-message]').textContent = 'Couldn’t save that change. Try again.';
    } finally {
      pending = false;
      draw();
      dialog.removeAttribute('aria-busy');
      (get(preferred) ?? get('[data-camp-back]')).focus({ preventScroll: true });
    }
  }
  dialog.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || pending) return;
    if (target.hasAttribute('data-camp-back')) dialog.close();
    if (target.hasAttribute('data-camp-pitch')) {
      pending = true;
      draw();
      void openPersonalShelter({ profile, apply }).then(saved => { profile = saved; })
        .catch(() => { get('[data-camp-message]').textContent = 'Couldn’t open shelter setup. Try again.'; })
        .finally(() => { pending = false; draw();
          (get('[data-camp-pitch]:not(:disabled):not([hidden])') ?? get('[data-camp-back]')).focus({ preventScroll: true }); });
      return;
    }
    if (target.dataset.campPreviewShelter) {
      previewId = target.dataset.campPreviewShelter;
      get('[data-camp-message]').textContent = '';
      draw();
      get('.ice-camp-body').scrollTop = 0;
      get('[data-camp-current]').focus({ preventScroll: true });
      return;
    }
    if (!target.dataset.campAction) return;
    const { campAction: type, shelter: shelterId, item: itemId } = target.dataset;
    const preferred = shelterId ? `[data-shelter="${shelterId}"]:not(:disabled)` : `[data-item="${itemId}"]:not(:disabled)`;
    void change({ type, shelterId, itemId }, preferred);
  });
  dialog.addEventListener('change', event => {
    const slotId = event.target.dataset.slotSelect;
    if (!slotId) return;
    const itemId = event.target.value;
    void change({ type: itemId ? 'place-decor' : 'remove-decor', itemId, slotId }, `[data-slot-select="${slotId}"]`);
  });
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  draw();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); }, { once: true });
    dialog.showModal();
    get('[data-camp-back]').focus();
  });
}
