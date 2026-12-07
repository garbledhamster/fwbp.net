import { applyProfile, shopItems } from './profile.mjs?v=gear-packing';
import { gearFits, gearFootprint, pendingGearPacking } from './gear-packing.mjs';

const labels = new Map(shopItems.map(item => [item.id, item]));
const feedback = {
  'packing-no-fit': 'That piece doesn’t fit there. Try another space.',
  'packing-incomplete': 'Pack the gear that’s still in the tray.',
  'packing-updated': 'Packing saved.',
};

export function openGearPacking(saved, { onComplete, onExit, itemArt }) {
  if (document.querySelector('.fishing-gear-packing[open]')) return;
  let packing = pendingGearPacking(saved);
  if (!packing) return onComplete(saved);
  const { dayId } = packing;
  let selected;
  let rotated = false;
  let saving = false;
  const dialog = document.createElement('dialog');
  dialog.className = 'fishing-picker fishing-frame fishing-gear-packing';
  dialog.setAttribute('aria-labelledby', 'packing-title');
  dialog.innerHTML = `
    <header class="packing-header">
      <div><p>End Day · Mille Lacs Lake</p><h2 id="packing-title" tabindex="-1">Pack your gear</h2></div>
      <button type="button" data-packing-action="exit">Save and leave</button>
    </header>
    <div class="packing-body">
      <section class="packing-workbench" aria-label="Gear case">
        <div class="packing-board" role="group" aria-label="Case spaces"></div>
        <p class="packing-count"></p>
      </section>
      <section class="packing-tray" aria-label="Unpacked gear">
        <p>Choose gear, then a space in the case.</p>
        <div class="packing-pieces"></div>
      </section>
    </div>
    <p class="packing-feedback" role="status"></p>
    <footer class="packing-actions">
      <button type="button" data-packing-action="rotate" title="Rotate a quarter turn">Rotate</button>
      <button type="button" data-packing-action="remove">Take out</button>
      <button type="button" data-packing-action="reset">Clear case</button>
      <button type="button" data-packing-action="finish">Finish packing</button>
    </footer>`;
  document.body.append(dialog);

  const find = selector => dialog.querySelector(selector);
  const board = find('.packing-board');
  const tray = find('.packing-pieces');
  const status = find('.packing-feedback');
  const control = name => find(`[data-packing-action="${name}"]`);
  board.style.setProperty('--packing-columns', packing.columns);
  board.style.setProperty('--packing-rows', packing.rows);

  function render() {
    const packed = Object.keys(packing.placements).length;
    find('.packing-count').textContent = `${packed} / ${packing.items.length} packed`;
    const cells = [];
    let firstFit = true;
    for (let y = 0; y < packing.rows; y++) {
      for (let x = 0; x < packing.columns; x++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.packingCell = `${x},${y}`;
        cell.style.gridArea = `${y + 1} / ${x + 1}`;
        cell.setAttribute('aria-label', `Row ${y + 1}, column ${x + 1}`);
        cell.disabled = saving || !selected || !gearFits(packing, selected, { x, y, rotated });
        cell.tabIndex = cell.disabled || !firstFit ? -1 : 0;
        if (!cell.disabled) firstFit = false;
        cells.push(cell);
      }
    }
    const inCase = [];
    const unpacked = [];
    for (const item of packing.items) {
      const entry = labels.get(item.id);
      const name = entry?.name ?? item.id;
      const spot = packing.placements[item.id];
      const { width, height } = gearFootprint(item, selected?.id === item.id ? rotated : spot?.rotated);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.packingItem = item.id;
      button.setAttribute('aria-label', `${name}, ${width} by ${height}${spot ? ', packed' : ''}`);
      button.setAttribute('aria-pressed', String(selected?.id === item.id));
      button.disabled = saving;
      if (entry) {
        button.dataset.packingKind = entry.category;
        button.innerHTML = itemArt(entry);
      }
      if (spot) {
        const actual = gearFootprint(item, spot.rotated);
        button.className = 'packing-placed';
        button.style.gridArea = `${spot.y + 1} / ${spot.x + 1} / span ${actual.height} / span ${actual.width}`;
        button.title = name;
        if (spot.rotated) button.dataset.rotated = '';
        inCase.push(button);
      } else {
        const label = document.createElement('span');
        label.textContent = name;
        button.append(label);
        const size = document.createElement('small');
        size.textContent = `${width} × ${height}`;
        button.append(size);
        unpacked.push(button);
      }
    }
    board.replaceChildren(...cells, ...inCase);
    board.classList.toggle('packing-placing', Boolean(selected));
    paintFootprint(chooseCell());
    tray.replaceChildren(...unpacked);
    find('.packing-tray p').hidden = !unpacked.length;
    if (!unpacked.length) tray.textContent = 'Everything is in the case.';
    control('exit').disabled = saving;
    control('rotate').disabled = saving || !selected || selected.width === selected.height;
    control('remove').disabled = saving || !selected || !packing.placements[selected.id];
    control('reset').disabled = saving || !packed;
    control('finish').disabled = saving || packed < packing.items.length;
  }

  function exit() {
    if (saving) return;
    dialog.close();
    dialog.remove();
    onExit();
  }
  function buttonFor(id) { return find(`[data-packing-item="${CSS.escape(id)}"]`); }
  function chooseCell() { return board.querySelector('[data-packing-cell]:enabled'); }

  function paintFootprint(anchor) {
    const origin = anchor?.closest('[data-packing-cell]:enabled');
    const size = origin && selected ? gearFootprint(selected, rotated) : undefined;
    const [left, top] = origin?.dataset.packingCell.split(',').map(Number) ?? [];
    for (const cell of board.querySelectorAll('[data-packing-cell]')) {
      const [x, y] = cell.dataset.packingCell.split(',').map(Number);
      cell.toggleAttribute('data-packing-preview', Boolean(size && x >= left && y >= top
        && x < left + size.width && y < top + size.height));
    }
  }

  async function save(action, fields, focusAfter) {
    if (saving) return;
    saving = true;
    dialog.setAttribute('aria-busy', 'true');
    status.textContent = 'Saving…';
    render();
    try {
      const result = await applyProfile({ type: 'pack-gear', dayId, action, ...fields });
      const next = pendingGearPacking(result.profile);
      if (next?.dayId !== dayId) {
        dialog.close();
        dialog.remove();
        onComplete(result.profile);
        return;
      }
      packing = next;
      if (result.status === 'packing-updated') selected = undefined;
      status.textContent = feedback[result.status] ?? 'Couldn’t pack that piece. Try again.';
    } catch {
      status.textContent = 'Couldn’t save your packing. Try again.';
    } finally {
      saving = false;
      dialog.removeAttribute('aria-busy');
      if (dialog.open) {
        render();
        const focus = focusAfter?.() ?? tray.querySelector('button') ?? control('finish');
        focus?.focus();
      }
    }
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); exit(); });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || saving) return;
    const { packingItem, packingCell, packingAction } = button.dataset;
    if (packingItem) {
      const wasInCase = board.contains(button);
      selected = packing.items.find(item => item.id === packingItem);
      rotated = packing.placements[packingItem]?.rotated ?? false;
      const { width, height } = gearFootprint(selected, rotated);
      status.textContent = `${labels.get(packingItem)?.name ?? packingItem} selected. ${width} by ${height}.`;
      render();
      const target = wasInCase ? buttonFor(packingItem) : chooseCell() ?? buttonFor(packingItem);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (packingCell && selected) {
      const [x, y] = packingCell.split(',').map(Number);
      void save('place', { itemId: selected.id, x, y, rotated }, () => selected && chooseCell());
    } else if (packingAction === 'exit') exit();
    else if (packingAction === 'rotate' && selected) {
      rotated = !rotated;
      const { width, height } = gearFootprint(selected, rotated);
      status.textContent = `Turned to ${width} by ${height}. Choose a space.`;
      render();
      (chooseCell() ?? control('rotate')).focus();
    } else if (packingAction === 'remove' && selected) {
      const itemId = selected.id;
      void save('remove', { itemId }, () => buttonFor(itemId));
    } else if (packingAction === 'reset' || packingAction === 'finish') void save(packingAction);
  });
  board.addEventListener('focusin', event => {
    if (event.target.matches('[data-packing-cell]:enabled')) paintFootprint(event.target);
  });
  board.addEventListener('pointerover', event => {
    if (event.pointerType === 'mouse' && event.target.matches('[data-packing-cell]:enabled')) paintFootprint(event.target);
  });
  board.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    const focused = document.activeElement;
    paintFootprint(board.contains(focused) && focused.matches('[data-packing-cell]:enabled') ? focused : chooseCell());
  });
  board.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    const current = event.target.dataset.packingCell;
    if (!direction || !current) return;
    event.preventDefault();
    const [dx, dy] = direction;
    let [x, y] = current.split(',').map(Number);
    while (true) {
      x += dx;
      y += dy;
      if (x < 0 || y < 0 || x >= packing.columns || y >= packing.rows) return;
      const target = board.querySelector(`[data-packing-cell="${x},${y}"]:enabled`);
      if (!target) continue;
      event.target.tabIndex = -1;
      target.tabIndex = 0;
      target.focus();
      return;
    }
  });
  render();
  dialog.showModal();
  find('h2').focus({ preventScroll: true });
}
