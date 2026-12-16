import { bindInfoCard } from './info-card.mjs';
import { createDrillingDialog } from './drilling-dialog.mjs?v=v101';
import lakeMap from './lake-map-data.mjs';
import { collectibleSpecies } from './species-catalog.mjs?v=v101';
import { guestAlternative } from './guest-anglers.mjs';
const rideStyle = document.createElement('link');
rideStyle.rel = 'stylesheet';
rideStyle.href = new URL('./ride-picker.css', import.meta.url).href;
document.head.append(rideStyle);
export const mapCells = lakeMap.cells;
export const firstShoreHole = mapCells.find((cell) => cell.area === 'starter-shore').id;
const map = document.createElement('dialog');
map.className = 'fishing-picker fishing-map';
map.setAttribute('aria-labelledby', 'lake-map-title');
const starterSpots = mapCells.filter(cell => cell.area === 'starter-shore');
const currentSpotMark = '<svg class="fishing-map-current-mark" viewBox="0 0 16 20" width="16" height="20" aria-hidden="true"><path d="M8 19 2.4 10.8A6.5 6.5 0 1 1 13.6 10.8Z" fill="#fff5a3" stroke="#112831" stroke-width="1.5"/><circle cx="8" cy="7" r="2.5" fill="#112831"/></svg>';
const lockMark = '<span class="fishing-map-lock-mark" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="7" width="9" height="7" rx="1"/><path d="M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7"/></svg></span>';
const symbol = id => `<svg class="tackle-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="./assets/tackle-icons.svg#${id}"/></svg>`;
const destinations = [
  ['gear', 'Gear', 'Gear', 'gear'],
  ['shop', 'Tackle shop', 'Shop', 'shop'],
  ['camp', 'Fishing camp', 'Camp', 'tent'],
  ['practice', 'Practice', 'Practice', 'training'],
];
map.innerHTML = `<header class="fishing-map-heading">
    <h2 id="lake-map-title">Campaign · Mille Lacs</h2>
    <button type="button" data-map-start aria-haspopup="dialog" aria-controls="campaign-start">
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path stroke="currentColor" stroke-width="2" d="M2 4h16M2 10h16M2 16h16"/></svg>Start
    </button>
    <nav class="fishing-map-shortcuts" aria-label="Campaign shortcuts">
      ${destinations.map(([id, label, short, art]) => `<button type="button" data-map-${id} aria-label="${label}" aria-haspopup="dialog">${symbol(art)}<span>${short}</span></button>`).join('')}
    </nav>
  </header>
  <dialog id="campaign-start" aria-label="Start menu">
    <div class="start-scene">
      <small>Campaign</small>
      <h3>Mille Lacs</h3>
      <div class="start-stats">
        <span data-start-spot></span><span data-start-attempts></span>
        <span>${symbol('coin')}<span data-start-coins></span></span>
      </div>
    </div>
    <div class="start-options">
      <button type="button" data-start-resume autofocus>${symbol('play')}Resume</button>
      ${destinations.map(([id, label, , art]) => `<button type="button" data-start-go="${id}" aria-haspopup="dialog">${symbol(art)}${label}</button>`).join('')}
      <button type="button" data-return-fishing>${symbol('jig')}Return to fishing</button>
      <button type="button" data-map-end aria-haspopup="dialog">${symbol('sunset')}End day</button>
      <button type="button" data-map-main>${symbol('home')}Main menu</button>
    </div>
    <p data-start-error role="status"></p>
    <dialog id="map-end-check" aria-labelledby="map-end-title">
      <h3 id="map-end-title">End this fishing day?</h3>
      <p>You’ll leave the ice and give up any unused attempts.</p>
      <div><button type="button" data-end-stay autofocus>Keep playing</button>
      <button type="button" data-end-day-confirm>End day</button></div>
    </dialog>
  </dialog>
  <div class="fishing-map-scroll">
  <div class="map-next-step" data-map-next-step>
    <p data-map-guidance></p>
    <div class="map-next-step-actions"><button type="button" data-map-free-permit>Claim free permit</button></div>
  </div>
  <div class="fishing-map-layout"><div class="fishing-map-water" role="group" aria-label="Mille Lacs water cells">
    <span class="fishing-map-guest-label" data-map-guest-label hidden><span aria-hidden="true">●</span> Visiting angler</span>
    <img src="./assets/maps/mille-lacs.svg" alt="Mille Lacs shoreline and depth contours, north at the top" width="500" height="500">
    <div class="fishing-map-cells">${mapCells.map((cell) => `<button type="button" aria-haspopup="dialog" data-map-cell="${cell.id}" style="left:${cell.x / 5}%;top:${cell.y / 5}%">${cell.id}${lockMark}${currentSpotMark}</button>`).join('')}</div></div>
  <div class="map-extras">
    <p role="status" data-map-alert></p>
    <div class="map-extras-actions" role="group" aria-label="Map tools">
      <button type="button" data-layer-toggle>${symbol('chart')}Map key</button>
      <button type="button" data-quest-toggle>
        <img src="./assets/fishing/fish/perch.webp" alt="" width="48" height="30">
        <span><small data-quest-status></small><span data-quest-goal></span></span>
      </button>
      <button type="button" data-map-help>
        <img src="./assets/branding/bryan-headshot.webp" alt="" width="38" height="40"> Ask Bryan
      </button>
    </div>
    <dialog id="map-quest" aria-label="Daily challenge">
      <section class="fishing-daily-lead" aria-label="Perch progress" hidden>
        <div>
          <p data-daily-progress role="status" tabindex="-1"></p>
          <p data-daily-tip>Try a jig along the shallow weed edge.</p>
        </div>
        <button type="button" data-daily-spot hidden>Show a perch spot</button>
        <button type="button" data-daily-claim hidden></button>
        <p data-daily-notice role="status" hidden></p>
      </section>
    </dialog>
    <dialog id="map-layers" aria-label="Map key">
    <div class="fishing-map-tools">
        <fieldset class="fishing-map-overlays"><legend>Map layer</legend>
          <label><input type="radio" name="map-layer" data-map-depth checked> Depth</label>
          <label><input type="radio" name="map-layer" data-map-temperature> Temperature</label>
        </fieldset>
        <div data-map-legend>
          <ul data-depth-legend aria-label="Depth legend">
            <li><span data-depth="shallow" aria-hidden="true"></span>10–15 ft</li>
            <li><span data-depth="middle" aria-hidden="true"></span>16–25 ft</li>
            <li><span data-depth="deep" aria-hidden="true"></span>26–35 ft</li>
          </ul>
          <ul data-temperature-legend aria-label="Water temperature legend" hidden>
            <li><span data-temperature="35" aria-hidden="true"></span>35 °F</li>
            <li><span data-temperature="36" aria-hidden="true"></span>36 °F</li>
            <li><span data-temperature="37" aria-hidden="true"></span>37 °F</li>
            <li><span data-temperature="38" aria-hidden="true"></span>38 °F</li>
          </ul>
        </div>
        <ul class="fishing-map-markers fishing-map-access-key" aria-label="Spot access legend">
          <li><span class="fishing-map-unlocked-mark" aria-hidden="true"></span>Unlocked</li>
          <li>${lockMark}Permit needed</li>
        </ul>
          <ul class="fishing-map-markers" aria-label="Map markers">
            <li>${currentSpotMark}Your location</li>
            <li><span class="fishing-map-open-mark" aria-hidden="true"></span>Open hole today</li>
            <li><span class="fishing-map-guest-mark" aria-hidden="true">●</span>Visiting angler</li>
            <li><span class="fishing-map-past-mark" aria-hidden="true"></span>Past catch</li>
          </ul>

      </div>
      <p class="fishing-map-note">Rounded depths · Estimated bottom temperatures</p>
      <small>Bathymetry © Minnesota DNR · <a href="https://www.dnr.state.mn.us/sitetools/data_software_license.html" target="_blank" rel="noopener">Data terms</a></small>
    </dialog>
  </div>
  </div>
  </div>
  <dialog id="map-help" aria-label="Bryan’s map tips">
    <p data-map-layer-tip></p><p data-map-habitat-tip></p>
  </dialog>
  <dialog class="fishing-map-inspector trip-panel" data-spot-menu aria-labelledby="map-hole-title">
    <div class="spot-body">
      <div class="spot-facts">
        <header class="spot-header">
          <h3 id="map-hole-title" tabindex="-1"></h3>
          <strong data-selected-depth></strong>
        </header>
        <p data-map-permit><strong data-map-access-label></strong> <span data-map-permit-name></span></p>
        <div class="spot-stats">
          <p data-map-budget></p>
          <p data-map-allowance></p>
          <p data-travel-wallet></p>
        </div>
        <p data-map-walking-lead hidden></p>
        <p data-map-fish hidden></p>
        <p data-map-history hidden>Past catch here. See My Lake for your catch history.</p>
      </div>
      <p data-travel-estimate></p>
      <details class="spot-notes" open>
        <summary data-spot-notes>Fishing notes</summary>
        <p data-map-goal></p>
        <p data-map-info></p>
        <p data-map-water-choice></p>
        <p data-travel-default></p>
        <p>Your first jig starts an attempt and the search timer. The map pauses the clock. Returning to an open hole is free.</p>
      </details>
      <p data-map-message role="status"></p>
    </div>
    <footer class="spot-footer">
      <p id="map-trip-summary" data-map-trip-summary></p>
      <div class="fishing-map-commands">
        <button type="button" data-spot-close>Back to map</button>
        <button type="button" data-map-scout hidden>Scan hole</button>
        <button type="button" data-map-drill aria-describedby="map-trip-summary">Walk to hole</button>
      </div>
    </footer>
  </dialog>
  <dialog class="trip-panel" data-ride-menu aria-labelledby="ride-picker-title" aria-describedby="ride-summary">
    <div class="spot-body ride-picker">
      <div class="ride-picker-heading">
        <h3 id="ride-picker-title">Choose your ride</h3>
        <span data-ride-count></span>
      </div>
      <div class="ride-route"><strong data-ride-route></strong><span data-ride-wallet></span></div>
      <div class="ride-row" role="group" aria-label="Ride from the ramp">
        <button type="button" data-ride-prev aria-label="Previous vehicle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
        <div class="ride-track" data-ride-grid></div>
        <button type="button" data-ride-next aria-label="Next vehicle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>
      </div>
      <div class="ride-picker-details" aria-live="polite" aria-atomic="true">
        <p data-travel-active></p>
        <p data-travel-notice role="status"></p>
      </div>
    </div>
    <footer class="spot-footer">
      <p id="ride-summary">Your choice becomes your default ride.</p>
      <div class="fishing-map-commands">
        <button type="button" data-ride-back>Back to spot</button>
        <button type="button" data-travel-purchase>Buy vehicle</button>
        <button type="button" data-ride-go>Walk to hole</button>
      </div>
    </footer>
  </dialog>`;
const drilling = createDrillingDialog({
  onFinish: manual => void openHole(drill, drillCell, manual),
  onBack: backToMap,
});
const drill = drilling.dialog;
const confirm = document.createElement('dialog');
confirm.className = 'fishing-picker fishing-end-attempt';
confirm.setAttribute('aria-labelledby', 'end-attempt-title');
confirm.innerHTML =
  '<h2 id="end-attempt-title">End this attempt?</h2><p data-end-message></p><button type="button" data-end-confirm>End attempt</button> <button type="button" data-end-cancel>Keep fishing</button>';
const guestCard = document.createElement('dialog');
guestCard.className = 'fishing-picker fishing-frame fishing-guest-card';
guestCard.setAttribute('aria-labelledby', 'guest-card-title');
guestCard.innerHTML = `<header class="fishing-guest-heading">
    <img src="./assets/fishing/visiting-angler.webp" width="320" height="320" alt="">
    <h2 id="guest-card-title">Visiting angler</h2>
  </header>
  <p class="fishing-guest-dialogue" data-guest-dialogue></p>
  <p data-guest-message></p><p data-guest-alternative></p>
  <div class="fishing-guest-actions"><button type="button" data-guest-back>Back to map</button>
  <button type="button" data-guest-try>Try another spot</button></div>`;
document.body.append(map, drill, confirm, guestCard);
const spotMenu = map.querySelector('[data-spot-menu]');
const mapAlert = map.querySelector('[data-map-alert]');
const questToggle = map.querySelector('[data-quest-toggle]');
const chart = map.querySelector('.fishing-map-water');
const questCard = map.querySelector('#map-quest');
bindInfoCard(questToggle, questCard, chart);
bindInfoCard(map.querySelector('[data-layer-toggle]'), map.querySelector('#map-layers'), chart);
const rideMenu = map.querySelector('[data-ride-menu]');
const rideGo = rideMenu.querySelector('[data-ride-go]');

function showSpot() {
  if (residentAt(selected)) return showGuest();
  spotMenu.querySelector('.spot-notes').open = true;
  mapAlert.textContent = '';
  spotMenu.showModal();
  spotMenu.querySelector('.spot-body').scrollTop = 0;
  spotMenu.querySelector('h3').focus({ preventScroll: true });
}
function dismissSpot() {
  if (saving) return;
  spotMenu.close();
  focusSelectedCell();
}
spotMenu.querySelector('[data-spot-close]').onclick = dismissSpot;
spotMenu.addEventListener('cancel', event => {
  event.preventDefault();
  event.stopPropagation();
  dismissSpot();
});
spotMenu.addEventListener('click', event => {
  if (event.target !== spotMenu) return;
  const rect = spotMenu.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dismissSpot();
});
function closeMap() {
  mapSession++;
  if (startMenu.open) startMenu.close();
  if (rideMenu.open) rideMenu.close();
  if (spotMenu.open) spotMenu.close();
  map.close();
}

const firstChoice = document.createElement('section');
firstChoice.className = 'fishing-first-choice';
firstChoice.hidden = true;
firstChoice.innerHTML = `<h3 tabindex="-1">Where would you open your first hole?</h3>
  <p>Bryan says, “Both weed edges can hold your goal fish. Pick the depth you want to try.”</p>
  <div class="fishing-starter-spots">${starterSpots.map(cell =>
    `<button type="button" data-starter-spot="${cell.id}"><strong>${cell.id} · ${cell.depthFt} ft</strong>
      <span>${cell.id === 'E4' ? '10 ft · the shallower weed edge' : '15 ft · a deeper weed edge'}. Same shore fish odds.</span></button>`
  ).join('')}</div>
  <button type="button" data-explore-map>Explore the full map</button>`;
map.querySelector('.fishing-map-scroll').prepend(firstChoice);
firstChoice.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.starterSpot) {
    selected = button.dataset.starterSpot;
    context.onSelect?.(selected);
  }
  firstChoice.hidden = true;
  map.removeAttribute('data-first-choice');
  drawMap();
  focusSelectedCell();
  if (button.dataset.starterSpot) mapAlert.textContent = `Select ${selected} on the map to choose your ride and fish there.`;
});
let context,
  drillCell,
  selected = firstShoreHole,
  mapSession = 0,
  saving = false,
  confirmCallback;
const habitatTips = {
  'Weed edge': 'In early winter, look for the outside edge of the weeds. Healthy weeds give small fish cover, and larger fish can feed along that edge.',
  'Reef edge': 'Look for the slope where the reef drops into deeper water. Fish can move along that edge to feed, especially in the lower light around dawn or dusk.',
  'Deep basin': 'Compare the basin with the nearest shallower spot. Start near the slope if you want to try the edge where those two depths meet.',
};
const quietMessage = 'This hole is quiet. Choose another spot to fish.';
const dailyLead = map.querySelector('.fishing-daily-lead');
const dailyProgress = dailyLead.querySelector('[data-daily-progress]');
const dailyTip = dailyLead.querySelector('[data-daily-tip]');
const dailySpot = dailyLead.querySelector('[data-daily-spot]');
const dailyClaim = dailyLead.querySelector('[data-daily-claim]');
const dailyNotice = dailyLead.querySelector('[data-daily-notice]');

export function openWalkingLeadMap(lead, destination) {
  const cell = mapCells.find(item => item.id === lead.cellId);
  if (!cell) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'fishing-picker fishing-frame fishing-walking-lead';
  dialog.setAttribute('aria-labelledby', 'walking-lead-title');
  dialog.innerHTML = `<h2 id="walking-lead-title"></h2><p data-lead-message></p>
    <div class="fishing-walking-lead-map"><img src="./assets/maps/mille-lacs.svg" alt="Mille Lacs map" width="500" height="500"><span aria-hidden="true"></span></div>
    <p data-lead-destination></p><button type="button" autofocus>Back to crossing</button>`;
  dialog.querySelector('h2').textContent = `${lead.label ?? 'Fishing lead'} · ${cell.id}`;
  dialog.querySelector('[data-lead-message]').textContent = lead.message;
  dialog.querySelector('[data-lead-destination]').textContent = `Still walking to ${destination}.`;
  const marker = dialog.querySelector('span');
  marker.style.left = `${cell.x / 5}%`;
  marker.style.top = `${cell.y / 5}%`;
  marker.textContent = cell.id;
  dialog.querySelector('button').onclick = () => dialog.close();
  document.body.append(dialog);
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    dialog.remove();
    resolve();
  }, { once: true }));
}

function residentAt(cellId) {
  const anglers = context.anglers ?? (context.day.guest ? [context.day.guest] : []);
  return anglers.find(angler => angler.cellId === cellId && !context.day.opened.includes(cellId));
}

function dailyPerchSpot() {
  if ('questLead' in context) return mapCells.find(cell => cell.id === context.questLead?.cellId);
  const { allowance, opened, rosters } = context.day;
  const available = starterSpots.filter(cell => !residentAt(cell.id) && context.hasAccess(cell.area, cell));
  return available.find(cell => rosters?.[cell.id]?.some(fish => fish.speciesId === 'perch'))
    ?? available.find(cell => !opened.includes(cell.id) && opened.length < allowance)
    ?? available.find(cell => rosters?.[cell.id]?.length > 0);
}

function drawDailyLead() {
  const quest = context.dailyQuest;
  questToggle.hidden = !quest;
  dailyLead.hidden = !quest || !firstChoice.hidden;
  if (dailyLead.hidden) return;
  const complete = quest.count >= quest.target;
  dailyProgress.textContent = quest.claimed ? `${quest.coins} coins collected` : `${quest.count} of ${quest.target} yellow perch · ${quest.coins} coins`;
  questToggle.querySelector('[data-quest-status]').textContent = quest.claimed ? 'Daily complete' : `Daily · ${quest.count}/${quest.target}`;
  questToggle.querySelector('[data-quest-goal]').textContent = complete
    ? (quest.claimed ? 'Reward claimed' : 'Claim reward')
    : `Catch ${quest.target} perch`;
  dailyTip.hidden = complete;
  dailySpot.hidden = complete || !dailyPerchSpot();
  dailyClaim.hidden = !complete || quest.claimed;
  dailyClaim.textContent = `Collect ${quest.coins} coins`;
}

dailySpot.onclick = () => {
  if (saving) return;
  const cell = dailyPerchSpot();
  if (!cell) return;
  questCard.close();
  selected = cell.id;
  context.onSelect?.(selected);
  drawMap();
  focusSelectedCell();
};

dailyClaim.onclick = async () => {
  if (saving) return;
  saving = true;
  dailyClaim.setAttribute('aria-disabled', 'true');
  dailyLead.setAttribute('aria-busy', 'true');
  dailyNotice.hidden = false;
  dailyNotice.textContent = 'Collecting reward…';
  try {
    const { status } = await context.onClaimDailyQuest();
    drawDailyLead();
    dailyNotice.textContent = status === 'claimed' || context.dailyQuest.claimed
      ? '' : status === 'nothing-to-claim' ? 'Today’s quest has no reward to collect.' : 'Couldn’t collect yet. Try again.';
    dailyNotice.hidden = !dailyNotice.textContent;
    if (questCard.open && dailyClaim.hidden) dailyProgress.focus({ preventScroll: true });
  } catch {
    dailyNotice.textContent = 'Couldn’t collect yet. Try again.';
  } finally {
    saving = false;
    dailyClaim.removeAttribute('aria-disabled');
    dailyLead.removeAttribute('aria-busy');
  }
};

function drawMap() {
  drawDailyLead();
  const cell = mapCells.find((c) => c.id === selected);
  const { allowance, opened, rosters } = context.day;
  const remaining = allowance - opened.length;
  const permitOwned = context.hasAccess(cell.area);
  const accessible = context.hasAccess(cell.area, cell);
  const access = accessible ? 'Unlocked' : 'Locked';
  const alreadyOpen = opened.includes(cell.id);
  const roster = alreadyOpen ? rosters?.[cell.id] : undefined;
  const quiet = roster?.length === 0;
  const recognized = new Set(context.recognizedSpecies);
  const pastCatches = new Set(context.pastCatchSpots);
  const temperature = map.querySelector('[data-map-temperature]').checked;
  const guide = map.querySelector('[data-map-guidance]');
  const permitAction = map.querySelector('[data-map-free-permit]');
  permitAction.hidden = context.permitOwned || Boolean(context.day.readyStarter);
  guide.textContent = permitAction.hidden
    ? context.newAngler && !residentAt(firstShoreHole)
      ? `Try ${firstShoreHole} near the ramp for a short walk, or choose any spot.`
      : 'Choose a spot on the map to plan your trip and open a hole.'
    : 'Claim the free Mille Lacs permit, then choose any spot on the map.';
  const from = context.currentSpot;
  const alreadyHere = from?.id === cell.id;
  const returning = !alreadyHere && context.reachedSpot?.(cell.id);
  const lead = context.walkingLead;
  const leadText = map.querySelector('[data-map-walking-lead]');
  leadText.hidden = !lead;
  leadText.textContent = lead ? `${lead.label ?? 'Fishing lead'} · ${lead.cellId}` : '';
  let anglerCount = 0;

  for (const button of map.querySelectorAll('[data-map-cell]')) {
    const c = mapCells.find((c) => c.id === button.dataset.mapCell);
    const owned = context.hasAccess(c.area);
    const spotAccess = context.hasAccess(c.area, c);
    const open = opened.includes(c.id);
    const pastCatch = pastCatches.has(c.id);
    const guest = Boolean(residentAt(c.id));
    const marked = lead?.cellId === c.id;
    if (guest) anglerCount++;
    button.setAttribute(
      'aria-label',
      `${c.id}, ${c.habitat}, ${c.depthFt} ft${temperature ? `, ${c.temperatureF} °F modeled near the bottom` : ''}, ${owned ? 'permit owned' : spotAccess ? 'starter access' : 'permit required'}${open ? ', hole open' : ''}${guest ? ', visiting angler' : ''}${pastCatch ? ', past catch' : ''}${c.id === from?.id ? ', your location' : ''}${marked ? `, ${lead.label ?? 'fishing lead'}` : ''}`,
    );
    button.setAttribute('aria-pressed', String(c.id === selected));
    if (c.id === from?.id) button.setAttribute('aria-current', 'location');
    else button.removeAttribute('aria-current');
    button.dataset.spotAccess = spotAccess ? 'unlocked' : 'locked';
    const depthBand = c.depthFt <= 15 ? 'shallow' : c.depthFt <= 25 ? 'middle' : 'deep';
    button.dataset.depth = temperature ? 'off' : depthBand;
    button.dataset.temperature = temperature ? String(c.temperatureF) : 'off';
    button.toggleAttribute('data-hole-open', open);
    button.toggleAttribute('data-guest', guest);
    button.toggleAttribute('data-past-catch', pastCatch);
    button.toggleAttribute('data-map-lead', marked);
    const recommended = context.newAngler && context.permitOwned && c.id === firstShoreHole && !guest;
    button.toggleAttribute('data-map-recommended', recommended);
    if (recommended) button.setAttribute('aria-label', `${button.getAttribute('aria-label')}, suggested short walk`);
  }
  const guestLabel = map.querySelector('[data-map-guest-label]');
  guestLabel.hidden = !anglerCount;
  guestLabel.lastChild.textContent = anglerCount === 1 ? ' Visiting angler' : ` ${anglerCount} visiting anglers`;
  map.querySelector('[data-depth-legend]').hidden = temperature;
  map.querySelector('[data-temperature-legend]').hidden = !temperature;
  map.querySelector('[data-selected-depth]').textContent = `${cell.depthFt} ft`;
  map.querySelector('#map-hole-title').textContent = `${cell.id} · ${cell.habitat}`;
  map.querySelector('[data-map-info]').textContent = temperature
    ? `${cell.id} · ${access} · ${cell.temperatureF} °F near-bottom estimate · ${cell.depthFt} ft deep`
    : `${cell.temperatureF} °F near the bottom (estimate) · ${cell.depthFt} ft deep`;
  const accessLabel = map.querySelector('[data-map-access-label]');
  accessLabel.dataset.spotAccess = accessible ? 'unlocked' : 'locked';
  accessLabel.textContent = access;
  map.querySelector('[data-map-permit-name]').textContent =
    permitOwned ? 'Mille Lacs permit · Owned' : accessible ? 'Starter access · Get a permit to move' : 'Mille Lacs permit · Free';
  const present = new Set(roster?.map((fish) => fish.speciesId));
  const familiar = collectibleSpecies.filter(({ id }) => present.has(id) && recognized.has(id)).map(({ name }) => name);
  const fishInfo = map.querySelector('[data-map-fish]');
  fishInfo.hidden = !alreadyOpen;
  fishInfo.textContent = quiet ? quietMessage : familiar.length
    ? `Recognized at this hole · ${familiar.join(', ')}`
    : alreadyOpen ? 'No familiar fish spotted here yet.' : '';
  map.querySelector('[data-map-history]').hidden = !pastCatches.has(cell.id);
  const depthChoice = cell.habitat === 'Reef edge'
    ? `${cell.depthFt} ft reef edge. Reef and basin start with the same fish odds; the basin is deeper. Your goal can favor its matching habitat.`
    : cell.habitat === 'Deep basin'
      ? `${cell.depthFt} ft basin. Basin and reef start with the same fish odds; this is deeper water. Your goal can favor its matching habitat.`
      : `${cell.depthFt} ft weed edge. Shore spots share the same species odds.`;
  const phase = context.phase ?? 'day';
  map.querySelector('[data-map-water-choice]').textContent = alreadyOpen
    ? `${depthChoice} Open hole: its remaining fish stay here; returning does not draw fresh fish as light changes.`
    : `${depthChoice} New hole: a fresh draw uses the current ${phase} light when opened. Light can change the odds.`;
  map.querySelector('[data-map-budget]').textContent =
    `${context.budget ?? 6} of 6 attempts`;
  map.querySelector('[data-map-goal]').textContent = context.goalClue;
  map.querySelector('[data-travel-wallet]').textContent = (context.travelCoins ?? 0) + ' coins';
  const mode = from ? 'walk' : defaultRide();
  const rideName = rideLabel(mode);
  map.querySelector('[data-travel-default]').textContent = from ? 'Ramp default: ' + rideLabel(defaultRide()) + '.' : '';
  map.querySelector('[data-travel-estimate]').hidden = !from && !returning;
  const route = alreadyHere || returning ? null : context.travelRoute?.(cell, mode, from);
  const estimate = route ? context.formatTravelTime?.(route.durationMs) ?? `${Math.ceil(route.durationMs / 1000)} sec` : '';
  map.querySelector('[data-travel-estimate]').textContent = alreadyHere ? 'You’re here.'
    : returning ? 'You reached this spot earlier today. Return directly.'
    : from ? `Walk from ${from.id} · about ${estimate}. Vehicles leave from the ramp.` : estimate ? `From the ramp · about ${estimate}` : '';
  map.querySelector('[data-map-trip-summary]').textContent =
    [cell.id, alreadyHere ? 'You’re here' : returning ? 'Return directly' : rideName, estimate].filter(Boolean).join(' · ');

  map.querySelector('[data-map-allowance]').textContent = `${remaining} of ${allowance} new holes`;
  const scout = map.querySelector('[data-map-scout]');
  scout.hidden = !context.canScout || !alreadyOpen;
  const open = map.querySelector('[data-map-drill]');
  const outOfHoles = accessible && !alreadyOpen && !remaining;
  open.disabled = accessible && (quiet || outOfHoles);
  open.textContent = !accessible ? 'Check permit' : alreadyOpen ? 'Fish this hole'
    : residentAt(cell.id) ? 'Meet angler' : alreadyHere ? 'Drill here' : returning ? 'Return to hole' : travelAction(mode);
  map.querySelector('[data-map-message]').textContent = outOfHoles
    ? 'You’ve opened all your new holes for today. Return to an open hole or end the day.'
    : '';
}
const campButton = map.querySelector('[data-map-camp]');
campButton.onclick = () => {
  if (saving || !context.onCamp) return;
  context.onCamp({ close: () => closeMap(), focus: () => campButton.focus({ preventScroll: true }), firstChoice: !firstChoice.hidden });
};
let selectedRide = 'walk';
function defaultRide() {
  return context.travelModes?.some(item => item.id === context.equippedTravel) ? context.equippedTravel : 'walk';
}
function rideLabel(id) {
  const ride = context.travelModes?.find(item => item.id === id);
  return ride?.label ?? ride?.name ?? 'Walk';
}
function travelAction(id) {
  if (id === 'walk') return 'Walk to hole';
  return id === 'snowdog' || id === 'snowmobile' ? 'Ride to hole' : 'Drive to hole';
}
const rideArtwork = {
  walk: 'walk-idle.webp', snowdog: 'ride-snowdog-straight.webp',
  snowmobile: 'ride-snowmobile-straight.webp', car: 'ride-car-straight.webp',
  truck: 'ride-truck-straight.webp', 'snow-tractor': 'ride-tractor-straight.webp',
};
function fillTravelOptions(selectedMode) {
  const modes = context.travelModes ?? [{ id: 'walk', label: 'Walk' }];
  const all = context.allTravelModes ?? modes;
  const owned = new Set(modes.map(item => item.id));
  if (selectedMode) selectedRide = selectedMode;
  if (!all.some(item => item.id === selectedRide)) selectedRide = context.equippedTravel ?? 'walk';
  const grid = map.querySelector('[data-ride-grid]');
  const index = all.findIndex(item => item.id === selectedRide);
  const previous = (index + all.length - 1) % all.length;
  const next = (index + 1) % all.length;
  map.querySelector('[data-ride-count]').textContent = `${index + 1} / ${all.length}`;
  for (const arrow of map.querySelectorAll('[data-ride-prev], [data-ride-next]')) arrow.disabled = all.length < 2;
  grid.replaceChildren(...all.map((item, position) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ride-picker-card';
    button.dataset.ride = item.id;
    // Keep both neighbors in view, including the wrap from Walk to the tractor.
    button.hidden = ![previous, index, next].includes(position);
    const place = position === index ? 0 : position === previous ? -1 : 1;
    button.dataset.place = String(place);
    button.style.gridColumn = String(place + 2);
    button.setAttribute('aria-pressed', String(item.id === selectedRide));
    const status = owned.has(item.id) ? (item.id === context.equippedTravel ? 'Default' : 'Owned')
      : `${item.cost} coins`;
    button.setAttribute('aria-label', `${item.label ?? item.name} · ${status}`);
    const img = document.createElement('img');
    img.src = `./assets/fishing/travel/crossing/${rideArtwork[item.id]}`;
    img.alt = '';
    const name = document.createElement('strong'); name.textContent = item.label ?? item.name;
    const detail = document.createElement('span'); detail.textContent = status;
    button.append(img, name, detail);
    return button;
  }));
  const item = all.find(mode => mode.id === selectedRide);
  const isOwned = owned.has(selectedRide);
  const buy = map.querySelector('[data-travel-purchase]');
  buy.hidden = isOwned;
  buy.disabled = !item;
  buy.textContent = item ? `Buy · ${item.cost} coins` : 'Buy vehicle';
  buy.setAttribute('aria-label', item ? `${buy.textContent} · ${item.label ?? item.name}` : buy.textContent);
  rideGo.hidden = !isOwned;
  rideGo.textContent = travelAction(selectedRide);
  const wallet = (context.travelCoins ?? 0) + ' coins';
  map.querySelector('[data-travel-wallet]').textContent = wallet;
  rideMenu.querySelector('[data-ride-wallet]').textContent = wallet;
  const needsSnowdog = !isOwned && selectedRide !== 'snowdog' && !owned.has('snowdog');
  rideMenu.querySelector('[data-travel-active]').textContent = isOwned
    ? selectedRide === 'walk' ? 'Steer your sled around pale cracks.' : ''
    : needsSnowdog ? 'Requires Snowdog' : item.cost > context.travelCoins
      ? `Need ${item.cost - context.travelCoins} more coins` : 'Buy to use on this trip';
  const cell = mapCells.find(item => item.id === selected);
  const route = context.travelRoute?.(cell, selectedRide);
  const time = route ? context.formatTravelTime?.(route.durationMs) ?? Math.ceil(route.durationMs / 1000) + ' sec' : '';
  rideMenu.querySelector('[data-ride-route]').textContent = ['Ramp → ' + cell.id, time].filter(Boolean).join(' · ');
}
function selectRide(id, focusCard = false, direction = 0) {
  if (saving || !id) return;
  map.querySelector('[data-travel-notice]').textContent = '';
  fillTravelOptions(id);
  if (direction && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.hasAttribute('data-reduced')) {
    for (const card of rideMenu.querySelectorAll('[data-ride]:not([hidden])')) {
      const fromCenter = Number(card.dataset.place) === -direction;
      const toCenter = card.dataset.ride === id;
      card.animate([
        { translate: `${direction * 100}%`, opacity: toCenter ? .55 : fromCenter ? 1 : 0 },
        { translate: '0%', opacity: 1 },
      ], { duration: 210, easing: 'cubic-bezier(.2,.72,.2,1)' });
    }
  }
  if (focusCard) map.querySelector(`[data-ride="${selectedRide}"]`).focus({ preventScroll: true });
}
function stepRide(delta, focusCard) {
  const modes = context.allTravelModes ?? context.travelModes ?? [];
  const index = modes.findIndex(mode => mode.id === selectedRide);
  if (index !== -1) selectRide(modes[(index + delta + modes.length) % modes.length].id, focusCard, delta);
}
map.querySelector('[data-ride-prev]').onclick = () => stepRide(-1);
map.querySelector('[data-ride-next]').onclick = () => stepRide(1);
map.querySelector('[data-ride-grid]').addEventListener('click', event => {
  const card = event.target.closest('[data-ride]');
  if (card) selectRide(card.dataset.ride, true, Number(card.dataset.place));
});
rideMenu.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  stepRide(event.key === 'ArrowRight' ? 1 : -1, true);
});
async function changeTravel(type, vehicleId) {
  if (saving || !vehicleId || !context.onTravelChange) return;
  saving = true;
  const notice = map.querySelector('[data-travel-notice]');
  notice.textContent = 'Saving…';
  try {
    const { status } = await context.onTravelChange(type, vehicleId);
    if (status === 'vehicle-equipped' || status === 'already-equipped') return true;
    fillTravelOptions(vehicleId);
    const messages = { 'vehicle-bought': 'Vehicle purchased.', 'already-owned': 'You already own that vehicle.',
      'unaffordable': 'Not enough coins for this vehicle.', 'vehicle-locked': 'Unlock the Snowdog first.',
      'stale-save': 'Your save changed. Reopen the game to continue.', 'not-owned': 'Own this vehicle before equipping it.' };
    notice.textContent = messages[status] ?? 'Couldn’t update your vehicle. Try again.';
  } catch { notice.textContent = 'Couldn’t update your vehicle. Try again.'; }
  finally {
    saving = false;
    if (rideMenu.open) map.querySelector(`[data-ride="${selectedRide}"]`)?.focus({ preventScroll: true });
  }
}
let ridePurpose;
function requestTrip(cell, scout) {
  // A vehicle can only leave the ramp. Walking between spots never changes it.
  if (context.currentSpot || context.reachedSpot?.(cell.id)) return void beginTrip(cell, scout);
  ridePurpose = { cell, scout };
  rideMenu.querySelector('[data-travel-notice]').textContent = '';
  fillTravelOptions(defaultRide());
  spotMenu.close();
  rideMenu.showModal();
  rideMenu.querySelector('.spot-body').scrollTop = 0;
  rideMenu.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
}
function backToSpot() {
  if (saving) return;
  rideMenu.close();
  spotMenu.showModal();
  spotMenu.querySelector(ridePurpose.scout ? '[data-map-scout]' : '[data-map-drill]').focus({ preventScroll: true });
}
rideMenu.querySelector('[data-ride-back]').onclick = backToSpot;
rideMenu.addEventListener('cancel', event => {
  event.preventDefault();
  event.stopPropagation();
  backToSpot();
});
rideGo.onclick = async () => {
  if (saving || !rideMenu.open || rideGo.hidden) return;
  if (selectedRide !== defaultRide() && !(await changeTravel('equip-vehicle', selectedRide))) return;
  void beginTrip(ridePurpose.cell, ridePurpose.scout);
};
map.querySelector('[data-travel-purchase]').onclick = () => void changeTravel('buy-vehicle', selectedRide);
const practiceButton = map.querySelector('[data-map-practice]');
practiceButton.onclick = () => {
  if (saving) return;
  context.onPractice({ close: () => closeMap(), focus: () => practiceButton.focus({ preventScroll: true }),
    firstChoice: !firstChoice.hidden });
};
map.querySelector('[data-map-free-permit]').onclick = async () => {
  if (saving) return;
  const session = mapSession;
  saving = true;
  const button = map.querySelector('[data-map-free-permit]');
  button.disabled = true;
  mapAlert.textContent = 'Claiming your permit…';
  try {
    const claimed = await context.onClaimPermit();
    if (!map.open || session !== mapSession) return;
    drawMap();
    if (claimed) {
      mapAlert.textContent = 'Permit claimed.';
      focusSelectedCell();
    } else {
      mapAlert.textContent = 'Couldn’t claim the permit. Try again.';
      button.disabled = false;
      button.focus({ preventScroll: true });
    }
  } catch {
    if (!map.open || session !== mapSession) return;
    mapAlert.textContent = 'Couldn’t save your permit. Try again.';
    button.disabled = false;
    button.focus({ preventScroll: true });
  } finally {
    button.disabled = false;
    saving = false;
  }
};
const shopButton = map.querySelector('[data-map-shop]');
shopButton.onclick = () => {
  if (saving) return;
  closeMap();
  context.onShop(!firstChoice.hidden);
};
const helpButton = map.querySelector('[data-map-help]');
const help = map.querySelector('#map-help');
helpButton.onclick = () => {
  const cell = mapCells.find((c) => c.id === selected);
  const temperature = map.querySelector('[data-map-temperature]').checked;
  help.querySelector('[data-map-layer-tip]').textContent = temperature
    ? 'In winter, the water just under the ice can be colder than the water near the bottom. These shades show an estimate near the bottom. Compare them with the habitat and the time of day when you decide where to fish.'
    : 'Look for spots that change shade over a short distance. That’s where the bottom drops away. Try a spot near the change so you can fish along the slope.';
  help.querySelector('[data-map-habitat-tip]').textContent = habitatTips[cell.habitat];
};
bindInfoCard(helpButton, help, chart);
function showGuest() {
  const guest = residentAt(selected);
  if (!guest) return;
  const day = context.day;
  const cell = mapCells.find(c => c.id === guest.cellId);
  const viable = candidate => !residentAt(candidate.id)
    && (day.opened.includes(candidate.id) ? day.rosters?.[candidate.id]?.length > 0 : day.opened.length < day.allowance);
  const canFish = candidate => context.hasAccess(candidate.area, candidate) && viable(candidate);
  const suggested = guestAlternative({ ...day, guest }, context.hasAccess);
  const accessibleAlternative = suggested && canFish(suggested) ? suggested : mapCells.find(canFish);
  const alternative = accessibleAlternative ?? mapCells.find(candidate => !context.hasAccess(candidate.area, candidate) && viable(candidate));
  const needsPermit = alternative && !accessibleAlternative;
  guestCard.querySelector('[data-guest-dialogue]').textContent = alternative
    ? `“I’m set up here for today. You’ve got some room over at ${alternative.id}.”`
    : '“I’m set up here for today. I’ll be off the ice by tonight.”';
  guestCard.querySelector('[data-guest-message]').textContent = `${cell.id} is occupied today.`;
  guestCard.querySelector('[data-guest-alternative]').textContent = alternative
    ? needsPermit
      ? `You’ll need the free Mille Lacs permit to fish ${alternative.id}.`
      : `${alternative.id} is available: ${alternative.depthFt} ft at the ${alternative.habitat.toLowerCase()}.`
    : 'No other fishing spot is available today. Return to the map or end the day.';
  const tryButton = guestCard.querySelector('[data-guest-try]');
  tryButton.hidden = !alternative;
  tryButton.textContent = alternative ? `Try ${alternative.id}` : '';
  tryButton.onclick = () => {
    selected = alternative.id;
    context.onSelect?.(selected);
    guestCard.close();
    drawMap();
    showSpot();
  };
  guestCard.showModal();
  (alternative ? tryButton : guestCard.querySelector('[data-guest-back]')).focus();
}
guestCard.querySelector('[data-guest-back]').onclick = () => guestCard.close();
guestCard.addEventListener('close', () => { if (!spotMenu.open) focusSelectedCell(); });

function focusSelectedCell() {
  const cell = map.querySelector(`[data-map-cell="${selected}"]`);
  cell.focus({ preventScroll: true });
  cell.scrollIntoView({ block: 'nearest' });
}

export function openCampaignMap(options) {
  mapSession++;
  context = options;
  campButton.hidden = !options.onCamp;
  dailyNotice.hidden = true;
  dailyNotice.textContent = '';
  selected = options.selected ?? selected;
  firstChoice.hidden = !options.firstChoice;
  map.toggleAttribute('data-first-choice', Boolean(options.firstChoice));
  showMap(options.focusShortcut);
  if (options.travelNotice) mapAlert.textContent = options.travelNotice;
  if (options.pendingTravel) {
    const cell = mapCells.find(item => item.id === selected);
    void beginTrip(cell, options.pendingTravel.scout, options.pendingTravel);
  }
}
function showMap(focusShortcut) {
  mapAlert.textContent = '';
  drawMap();
  map.showModal();
  const shortcut = { gear: gearButton, practice: practiceButton, shop: shopButton, camp: campButton }[focusShortcut];
  if (shortcut) shortcut.focus({ preventScroll: true });
  else if (firstChoice.hidden) focusSelectedCell();
  else firstChoice.querySelector('h3').focus();
}
map.addEventListener('click', (e) => {
  const b = e.target.closest('[data-map-cell]');
  if (!b || saving) return;
  selected = b.dataset.mapCell;
  context.onSelect?.(selected);
  drawMap();
  showSpot();
});
map.addEventListener('keydown', (e) => {
  if (
    saving || !e.target.matches('[data-map-cell]') ||
    !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
  )
    return;
  e.preventDefault();
  const current = mapCells.find((c) => c.id === e.target.dataset.mapCell);
  const vertical = ['ArrowUp', 'ArrowDown'].includes(e.key);
  const sign = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1;
  const next = mapCells
    .filter((c) => sign * ((vertical ? c.y : c.x) - (vertical ? current.y : current.x)) > 1)
    .sort((a, b) => {
      const distance = (c) =>
        Math.abs((vertical ? c.y : c.x) - (vertical ? current.y : current.x)) +
        Math.abs((vertical ? c.x : c.y) - (vertical ? current.x : current.y)) * 4;
      return distance(a) - distance(b);
    })[0];
  if (next) {
    selected = next.id;
    context.onSelect?.(selected);
    drawMap();
    focusSelectedCell();
  }
});
map.querySelectorAll('input').forEach((input) => input.addEventListener('change', () => { if (!saving) drawMap(); }));
const startButton = map.querySelector('[data-map-start]');
const startMenu = map.querySelector('#campaign-start');
const endCheck = map.querySelector('#map-end-check');
const gearButton = map.querySelector('[data-map-gear]');
const resume = startMenu.querySelector('[data-start-resume]');
const startError = startMenu.querySelector('[data-start-error]');

function openStart() {
  if (saving || startMenu.open || map.querySelector('dialog[open]')) return;
  startMenu.querySelector('[data-start-spot]').textContent = 'Spot ' + selected;
  startMenu.querySelector('[data-start-attempts]').textContent = (context.budget ?? 6) + (context.budget === 1 ? ' attempt' : ' attempts');
  startMenu.querySelector('[data-start-coins]').textContent = (context.travelCoins ?? 0) + ' coins';
  startMenu.querySelector('[data-return-fishing]').hidden = !context.active;
  startError.textContent = '';
  startMenu.showModal();
  resume.focus({ preventScroll: true });
}
function resumeMap() {
  if (saving) return;
  startMenu.close();
  startButton.focus({ preventScroll: true });
}
function moveSelection(event) {
  if (!event.target.matches('button') || event.target.closest('dialog') === endCheck) return;
  const twoColumns = event.currentTarget === startMenu &&
    getComputedStyle(startMenu.querySelector('.start-options')).gridTemplateColumns.split(' ').length === 2;
  const row = twoColumns ? 2 : 1;
  const step = { ArrowDown: row, ArrowRight: 1, ArrowUp: -row, ArrowLeft: -1 }[event.key];
  if (!step) return;
  const buttons = [...event.currentTarget.querySelectorAll('button')].filter(b => b.getClientRects().length);
  event.preventDefault();
  buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].focus();
}
map.querySelector('nav').addEventListener('keydown', moveSelection);
startMenu.addEventListener('keydown', moveSelection);
startButton.onclick = openStart;
resume.onclick = resumeMap;
map.addEventListener('cancel', event => {
  event.preventDefault();
  openStart();
});
startMenu.addEventListener('cancel', event => {
  event.preventDefault();
  resumeMap();
});
gearButton.onclick = () => {
  if (saving) return;
  closeMap();
  context.onGear(!firstChoice.hidden);
};
startMenu.querySelectorAll('[data-start-go]').forEach(button => {
  button.onclick = () => {
    if (saving) return;
    startMenu.close();
    const shortcut = map.querySelector('[data-map-' + button.dataset.startGo + ']');
    shortcut.focus({ preventScroll: true });
    shortcut.click();
  };
});
startMenu.querySelector('[data-return-fishing]').onclick = () => {
  if (saving) return;
  closeMap();
  context.onReturnFishing();
};
startMenu.querySelector('[data-map-main]').onclick = async () => {
  if (saving) return;
  saving = true;
  try {
    if (await context.onMain(closeMap)) return;
    startError.textContent = 'Couldn’t save the clock. Try Main menu again.';
  } finally { saving = false; }
};
startMenu.querySelector('[data-map-end]').onclick = () => { if (!saving) endCheck.showModal(); };
endCheck.querySelector('[data-end-stay]').onclick = () => endCheck.close();
endCheck.querySelector('[data-end-day-confirm]').onclick = () => {
  endCheck.close();
  resumeMap();
  void save(map, { type: 'end-day' }, context.onEnd);
};
map.querySelector('[data-map-scout]').onclick = () => {
  if (saving || !spotMenu.open || !context.canScout || !context.day.opened.includes(selected)) return;
  const cell = mapCells.find(cell => cell.id === selected);
  requestTrip(cell, true);
};
map.querySelector('[data-map-drill]').onclick = () => {
  if (saving || !spotMenu.open || map.querySelector('[data-map-drill]').disabled) return;
  const cell = mapCells.find((c) => c.id === selected);
  if (residentAt(cell.id)) return showGuest();
  if (!context.hasAccess(cell.area, cell)) {
    closeMap();
    return context.onPermit(cell);
  }
  requestTrip(cell, false);
};

async function beginTrip(cell, scout, pending) {
  const from = context.currentSpot;
  if (!pending && from?.id === cell.id) {
    if (scout) {
      closeMap();
      return context.onScout(cell);
    }
    if (context.day.opened.includes(cell.id)) return openHole(map, cell);
    if (!context.crossingStop) return openDrill(cell);
  }
  const atSpot = !pending && from?.id === cell.id;
  const shortcut = pending ? pending.shortcut === true : !atSpot && Boolean(context.reachedSpot?.(cell.id));
  const mode = pending?.modeId ?? (from || shortcut ? 'walk' : defaultRide());
  saving = true;
  closeMap();
  let result;
  try { result = await context.onTravel(cell, mode, { from, scout, pending, shortcut, atSpot }); }
  catch { result = { result: 'rejected', message: 'Couldn’t start the trip. Please try again.' }; }
  saving = false;
  if (result.stale) return context.onStale(result.stale);
  if (result.result === 'fish') return context.onFish(cell);
  if (result.result === 'scout') return context.onScout(cell);
  if (result.result !== 'arrived') {
    if (result.currentSpot) {
      selected = result.currentSpot.id;
      context.onSelect?.(selected);
    }
    showMap();
    if (result.message) mapAlert.textContent = result.message;
    return;
  }
  if (scout) return context.onScout(cell);
  if (context.day.opened.includes(cell.id)) {
    showMap();
    return void openHole(map, cell);
  }
  openDrill(cell);
}

function openDrill(cell) {
  if (map.open) closeMap();
  drillCell = cell;
  drilling.open(cell, context.auger, context.drillAudio, { oneHold: context.oneHold });
}

async function save(surface, command, next) {
  if (saving) return;
  saving = true;
  surface.setAttribute('aria-busy', 'true');
  const message = surface === map && !spotMenu.open ? mapAlert : surface.querySelector('[data-map-message]');
  message.textContent = 'Saving…';
  try {
    const { status, profile } = await context.save({ ...command, dayId: context.day.id });
    if (status === 'stale-day') {
      if (surface === map) closeMap();
      else surface.close();
      context.onStale();
    } else if (['hole-opened', 'hole-current', 'day-ended'].includes(status)) {
      if (surface === map) closeMap();
      else surface.close();
      next();
    } else {
      context.day = profile.day;
      if (status === 'spot-changed' && context.currentSpot) {
        selected = context.currentSpot.id;
        context.onSelect?.(selected);
      }
      if (surface === drill) {
        drill.close();
        showMap();
      } else drawMap();
      const mapMessage = spotMenu.open ? map.querySelector('[data-map-message]') : mapAlert;
      if (status === 'hole-quiet') {
        mapMessage.textContent = quietMessage;
        focusSelectedCell();
      } else if (status === 'guest-occupied') {
        if (spotMenu.open) spotMenu.close();
        showGuest();
      } else if (status === 'spot-changed') {
        mapMessage.textContent = 'Your location changed in another tab. The map shows your current spot.';
        focusSelectedCell();
      } else if (status === 'recovery-pending') {
        mapMessage.textContent = 'A catch is pending recovery. Reload to retry it before ending the day.';
      } else if (status !== 'daily-limit') {
        mapMessage.textContent = status === 'permit-required'
          ? 'Check the permit for this spot before fishing here.'
          : 'Couldn’t open this spot. Choose a spot and try again.';
      }
    }
  } catch {
    message.textContent = command.type === 'end-day'
      ? 'Couldn’t end the day. Try again.'
      : 'Couldn’t save this hole. Try again.';
  } finally {
    surface.removeAttribute('aria-busy');
    saving = false;
  }
}

function openHole(surface, cell, drilled = false) {
  return save(surface, { type: 'open-hole', cellId: cell.id, drilled, requireCurrentSpot: true }, () => context.onFish(cell));
}

function backToMap() {
  if (saving) return;
  drill.close();
  showMap();
}
export function confirmEndAttempt(fighting, onConfirm, onCancel) {
  confirmCallback = { onConfirm, onCancel };
  confirm.querySelector('[data-end-message]').textContent = fighting
    ? 'Release this fish and spend this attempt? The fish earns no catch reward.'
    : 'Give up this fish and spend this attempt? You already started fishing.';
  confirm.querySelector('[data-end-confirm]').textContent = fighting ? 'Release fish' : 'End attempt';
  confirm.showModal();
  confirm.querySelector('[data-end-cancel]').focus();
}
confirm.querySelector('[data-end-confirm]').onclick = () => {
  confirm.close();
  confirmCallback.onConfirm();
};
function cancelConfirm() {
  confirm.close();
  confirmCallback.onCancel();
}
confirm.querySelector('[data-end-cancel]').onclick = cancelConfirm;
confirm.addEventListener('cancel', (e) => {
  e.preventDefault();
  cancelConfirm();
});
