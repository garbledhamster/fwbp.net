import { anglerProgress, applyProfile, campaignDayCatch, loadProfile } from './profile.mjs?v=gear-packing';
import { illustratedFish, collectibleSpecies } from './species-catalog.mjs?v=painted-fish';

const species = new Map(collectibleSpecies.map(fish => [fish.id, fish]));
const coins = amount => `${amount.toLocaleString()} ${amount === 1 ? 'coin' : 'coins'}`;
const recap = document.createElement('dialog');
recap.className = 'fishing-picker fishing-frame fishing-day-recap';
recap.setAttribute('aria-labelledby', 'fishing-recap-title');
recap.innerHTML = `
  <header class="recap-header">
    <div><button type="button" class="fishing-back" data-recap-exit aria-label="Outings">Outings</button><p data-recap-location>Mille Lacs Lake</p><h2 id="fishing-recap-title" tabindex="-1">Day Recap</h2></div>
    <dl class="recap-totals">
      <div><dt>Catch coins earned</dt><dd data-recap-total></dd></div>
      <div><dt>Best day</dt><dd data-recap-best></dd></div>
      <div><dt>Skill points available</dt><dd data-recap-points></dd></div>
    </dl>
  </header>
  <div class="recap-body">
    <p data-recap-empty hidden>No fish caught today.</p>
    <section class="recap-rewards" aria-label="Today’s fish rewards" data-recap-rewards hidden>
      <h3>Today’s fish rewards</h3>
      <div class="recap-catch-list" data-recap-list role="group" aria-label="Today’s catches"></div>
    </section>
    <section class="recap-inspection" data-recap-inspection hidden>
      <div class="recap-fish-art" data-recap-art></div>
      <div class="recap-fish-details">
        <h3 data-recap-fish-name></h3>
        <button type="button" data-recap-claim></button>
      <dl data-recap-details></dl>
      </div>
    </section>
  </div>
  <p class="recap-status" data-recap-status role="status" tabindex="-1"></p>
  <footer class="recap-actions">
    <button type="button" data-recap-shop>Tackle Shop</button>
    <button type="button" data-recap-skills>Angler Skills</button>
    <button type="button" data-recap-next>Start next day</button>
  </footer>`;
document.body.append(recap);

const get = selector => recap.querySelector(selector);
const total = get('[data-recap-total]');
const list = get('[data-recap-list]');
const claim = get('[data-recap-claim]');
const status = get('[data-recap-status]');
let callbacks;
let profile;
let catches = [];
let selection;
let saving = false;
let collectingReward = false;
let tallyFrame;

const fishArt = (entry, kind) => illustratedFish(entry.speciesId, kind);

function renderCatch() {
  const entry = catches.find(({ key }) => key === selection);
  get('[data-recap-inspection]').hidden = !entry;
  if (!entry) return;
  const { fish, cellId, xp } = entry;
  for (const button of list.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(catches[button.dataset.recapCatch].key === selection));
  }
  get('[data-recap-art]').innerHTML = fishArt(entry, 'full');
  get('[data-recap-fish-name]').textContent = species.get(entry.speciesId).name;
  const stats = [
    ['Size', fish && `${fish.length} in`], ['Age', fish && `${fish.age} yr`],
    ['Grade', fish?.grade], ['Quality', fish?.quality.toFixed(2)],
    ['Hole', cellId], ['Campaign XP', xp],
    ['Hook', fish?.hook?.name], ['Line', fish?.line?.name],
  ];
  get('[data-recap-details]').replaceChildren(...stats.filter(([, value]) => value !== undefined).map(([label, value]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    row.append(term, detail);
    return row;
  }));
  claim.disabled = saving || entry.claimed || !entry.coins;
  claim.textContent = collectingReward ? 'Collecting…' : entry.claimed ? `${coins(entry.coins)} collected` : entry.coins ? `Collect ${coins(entry.coins)}` : 'No reward';
}

function render(saved, { keepTotal = false } = {}) {
  profile = saved;
  const packed = saved.packedGear && saved.dayRecap?.id === saved.packedGear.dayId || saved.dayRecap?.packing?.finished;
  get('[data-recap-location]').textContent = packed ? 'Mille Lacs Lake · Gear packed' : 'Mille Lacs Lake';
  const records = saved.dayRecap?.catchKeys ?? [];
  catches = records.map(key => campaignDayCatch(saved, key)).filter(entry => species.has(entry?.speciesId));
  if (!catches.some(({ key }) => key === selection)) selection = catches[0]?.key;
  if (!keepTotal) total.textContent = coins(saved.dayRecap?.earned ?? 0);
  get('[data-recap-best]').textContent = coins(saved.bestDayCoins ?? 0);
  get('[data-recap-points]').textContent = anglerProgress(saved).points;
  get('[data-recap-empty]').hidden = Boolean(catches.length);
  list.hidden = !catches.length;
  get('[data-recap-rewards]').hidden = !catches.length;
  const scroll = list.scrollLeft;
  list.innerHTML = catches.map((entry, index) =>
    `<button type="button" data-recap-catch="${index}" aria-label="${species.get(entry.speciesId).name}, catch ${index + 1}">
      ${fishArt(entry, 'sprite')}<span>${species.get(entry.speciesId).name}</span>
      <small>${entry.claimed ? 'Collected' : `${coins(entry.coins)} to collect`}</small>
    </button>`).join('');
  list.scrollLeft = scroll;
  renderCatch();
}

function animateTotal(value) {
  cancelAnimationFrame(tallyFrame);
  total.setAttribute('aria-label', coins(value));
  if (!value || matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.hasAttribute('data-reduced')) {
    total.textContent = coins(value);
    return;
  }
  const start = performance.now();
  total.textContent = coins(0);
  const count = now => {
    const portion = Math.max(0, Math.min(1, (now - start) / 850));
    total.textContent = coins(Math.floor(value * portion));
    if (portion < 1 && recap.open) tallyFrame = requestAnimationFrame(count);
  };
  tallyFrame = requestAnimationFrame(count);
}

export function openDayRecap(saved, handlers) {
  if (recap.open || !saved.dayRecap) return;
  callbacks = handlers;
  selection = undefined;
  status.textContent = '';
  render(saved);
  recap.showModal();
  get('h2').focus({ preventScroll: true });
  animateTotal(saved.dayRecap.earned);
}

async function refreshAfterVisit(control) {
  setSaving(true);
  try {
    const saved = await loadProfile();
    if (!recap.open) return;
    if (saved.dayRecap?.id !== profile.dayRecap?.id) return openMap(saved);
    render(saved);
  } catch {
    status.textContent = 'Couldn’t refresh the recap. Your saved catches are still in My Lake.';
  } finally {
    setSaving(false);
    if (recap.open) control.focus({ preventScroll: true });
  }
}

function setSaving(value) {
  saving = value;
  recap.toggleAttribute('aria-busy', value);
  for (const button of recap.querySelectorAll('footer button, [data-recap-exit]')) button.disabled = value;
  renderCatch();
}

function openMap(saved) {
  recap.close();
  callbacks.onMap(saved);
}
function returnToOutings() {
  recap.close();
  callbacks.onExit();
}
recap.addEventListener('cancel', event => {
  event.preventDefault();
  if (!saving) returnToOutings();
});
recap.addEventListener('close', () => cancelAnimationFrame(tallyFrame));

recap.addEventListener('click', async event => {
  const control = event.target.closest('button');
  if (!control || saving) return;
  if (control.hasAttribute('data-recap-exit')) return returnToOutings();
  if (control.hasAttribute('data-recap-shop')) return callbacks.onShop(() => void refreshAfterVisit(control));
  if (control.hasAttribute('data-recap-skills')) return callbacks.onSkills(() => void refreshAfterVisit(control));
  if (control.hasAttribute('data-recap-catch')) {
    selection = catches[control.dataset.recapCatch].key;
    status.textContent = '';
    renderCatch();
    return;
  }
  if (control !== claim && !control.hasAttribute('data-recap-next')) return;
  status.textContent = '';
  const collecting = control === claim;
  collectingReward = collecting;
  setSaving(true);
  try {
    const result = await applyProfile(collecting
      ? { type: 'collect-catch', key: selection }
      : { type: 'next-day', dayId: profile.dayRecap.id });
    if (!collecting && result.profile.day) return openMap(result.profile);
    if (result.profile.dayRecap?.id !== profile.dayRecap.id) {
      if (result.profile.day) return openMap(result.profile);
      return returnToOutings();
    }
    render(result.profile, { keepTotal: true });
    status.textContent = result.status === 'claimed' ? `${coins(result.coins)} collected.`
      : result.status === 'nothing-to-claim' ? 'This reward was already collected.'
      : collecting ? 'Couldn’t collect this reward. Try again.' : 'Couldn’t start the next day. Try again.';
  } catch {
    status.textContent = collecting ? 'Couldn’t collect this reward. Try again.' : 'Couldn’t start the next day. Try again.';
  } finally {
    collectingReward = false;
    setSaving(false);
    if (recap.open) (control.disabled ? status : control).focus({ preventScroll: true });
  }
});
