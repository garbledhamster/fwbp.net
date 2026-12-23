import { bindInfoCard } from './info-card.mjs';
import { travelVehicles, travelOptions, routeFor, formatTravelTime } from './ice-travel-catalog.mjs?v=mille-lacs';
import { runIceTravel } from './ice-travel.mjs?v=v108';
import { openTentPuzzle } from './tent-puzzle-view.mjs?v=mille-lacs';
import { mountIceCampView, openIceCamp, openPersonalShelter } from './ice-camp.mjs?v=v102';
import { campDecor, campState, equippedCampShelter } from './ice-camp-model.mjs?v=shelter-fishing';
import { openCampaignMap, mapCells, firstShoreHole, confirmEndAttempt } from './campaign-map.mjs?v=v106';
import { createTutorialAudio } from './tutorial-audio.mjs?v=drill-sound';
import { createSuspensionClock } from './suspension.mjs';
import { moveToHole, stepCampaignFish, abandonHoleFish, advanceCampaignBite, advanceTutorialBite, advanceLineFight, apply, campaignDepthBand, campaignMaxPayout, campaignPhase, lakes, lineBalanceLimits, lineEffort, lures, publicRun, skills, start, starterArea, startTutorial } from './rules.mjs?v=v102';
import { hotDogEquipped, areaPermit, hasAreaAccess, campaignGoal, campaignProgress, anglerSkills, anglerSkillLimits, anglerSkillRanks, anglerProgress, shopAvailability, applyProfile, saveLandingWithRecovery, recoverPendingLandings, cheatOptions, campaignMilestone, loadProfile, shopItems, drillingPractice, dailyLakeQuest, dailyQuestLead, dailyRareLead, campaignDayAnglers, randomId, currentCampaignSpot, reachedCampaignSpot, firstFishTrial, readyStarterHole } from './profile.mjs?v=v102';
import { equippedAuger } from './drilling.mjs';
import { createTipButton, showTipButton, openTipUp, mountIceTip } from './tip-up.mjs?v=v102-flag-168';
import { illustratedFish, lureTip } from './species-catalog.mjs?v=v102';
import { openYourLake } from './collection.mjs?v=practice-94';
import { renderSpeciesVideo } from './species-video.mjs?v=labels-180';
import { createSaveId } from './save-id.mjs';
import { openDayRecap } from './day-recap.mjs?v=recap-177';
import { pendingGearPacking } from './gear-packing.mjs';
import { openGearPacking } from './gear-packing-view.mjs?v=v102';
import { attachChangelog } from './changelog.mjs?v=v113';
import { addMenuHelp } from './menu-help.mjs?v=viewport-help';
import { createRigAppearance, tacklePath } from './rig-appearance.mjs?v=v102';
import { prepareGame } from './game-loading.mjs?v=v102';

// Only a fresh page replays interrupted landings. Ordinary profile reads during
// a live outing must not silently turn a failed save into a successful one.
const landingRecovery = recoverPendingLandings().then(() => true, () => false);
const pendingTravelKey = firstFishTrial ? `fwbp:trial-travel:${firstFishTrial.id}` : 'fwbp:pending-travel';
function matchesTravelReceipt(receipt, travel) {
  return Boolean(receipt && receipt.dayId === travel.dayId && receipt.cellId === travel.cellId && receipt.modeId === travel.modeId
    && receipt.coins === travel.coins && (receipt.saveEpoch ?? null) === (travel.saveEpoch ?? null)
    && Boolean(receipt.shortcut) === Boolean(travel.shortcut));
}
const newerArrivalNotice = spot => `Another tab reached ${spot.id}. The map shows your current spot.`;
const outingTime = createSuspensionClock();
let campaignScene, campaignPointer, depthVelocity;
const anglerOuting = () => (mode === 'campaign' && !audioTutorial()) || mode === 'practice';
// Keep the previous Campaign controls available while trying the bait-only tray.
const launchParams = new URLSearchParams(location.search);
const restoreCampaignLiveButtons = launchParams.get('campaign-live-buttons') === '1';
const audioPreview = launchParams.get('audio-preview') === '1' || location.pathname.startsWith('/audio-preview/');
const audioSettingsKey = 'fwbp-tutorial-audio';
const audioSettings = { sound: true, ambience: 'standard' };
try {
  const saved = JSON.parse(localStorage.getItem(audioSettingsKey));
  if (typeof saved?.sound === 'boolean') audioSettings.sound = saved.sound;
  if (['off', 'quiet', 'standard'].includes(saved?.ambience)) audioSettings.ambience = saved.ambience;
} catch { /* Sound settings are optional on this browser. */ }
const tutorialAudio = createTutorialAudio(audioSettings);
let tutorialAudioMode, previewLesson, previewHiddenRelease, openingSoundLesson;
let bitePhase, lastTension, lastSnap, reviewOpener, reviewRelease;
let earlyHookFeedback, hookWindowMissed = false, attemptNoticeUntil = -Infinity;
let audioRequest = 0;
const audioTutorial = () => tutorial && Boolean(tutorialAudioMode);

const directGameLaunch = document.body.hasAttribute('data-game-session');
const siteTitle = document.title;
const endpoint = document.querySelector('meta[name="fishing-api"]')?.content;
const lake = document.querySelector('.lake');
const water = [...lake.querySelectorAll(':scope > .dive')];
const scenes = water.slice(0, 6);
const backgroundFish = {
  pike: [['pike', 78, 56]],
  perch: [['perch', 23, 27], ['rock-bass', 76, 75]],
  weeds: [['smallmouth', 78, 30], ['perch', 30, 70]],
  midwater: [['pike', 21, 29], ['walleye', 76, 74]],
  camera: [['rock-bass', 27, 34], ['smallmouth', 84, 79]],
  coldwater: [['walleye', 77, 26], ['muskie', 23, 73]],
  bottomfish: [['muskie', 76, 31], ['rock-bass', 22, 71]],
};

for (const [depth, band] of water.entries()) {
  for (const [index, [id, x, y]] of (backgroundFish[band.dataset.dive] ?? []).entries()) {
    const fish = document.createElement('div');
    fish.className = 'fishing-background-fish';
    fish.setAttribute('aria-hidden', 'true');
    fish.toggleAttribute('data-facing-right', x < 50);
    fish.style.left = `${x}%`;
    fish.style.top = `${y}%`;
    fish.style.setProperty('--swim-time', `${20 + (depth * 3 + index * 7) % 13}s`);
    fish.style.setProperty('--swim-delay', `-${(depth * 5 + index * 12) % 23}s`);
    fish.innerHTML = illustratedFish(id, 'sprite');
    band.append(fish);
  }
}
const buildVersion = new URL(import.meta.url).pathname.match(/\/(v\d+)\/game\//)?.[1]
  ?? document.querySelector('meta[name="fishing-build"]')?.content;
const buildLabel = `Build ${buildVersion}`;
const versionMark = buildVersion ? `<small class="fishing-version">Game 1.0 · ${buildLabel}</small>` : '';
const iceCeiling = lake.querySelector('.dive-ceiling');
const campaignViewport = lake.closest('.fishing-route');
const depthHint = document.createElement('p');
depthHint.className = 'fishing-depth-hint';
depthHint.setAttribute('aria-hidden', 'true');
depthHint.hidden = true;
campaignViewport.append(depthHint);
const scenery = document.createElement('div');
scenery.className = 'fishing-scenery';
scenery.setAttribute('aria-hidden', 'true');
scenery.innerHTML = '<span class="fishing-sky"></span>';
lake.before(scenery);
const iceCampView = mountIceCampView(scenery);
const iceTip = mountIceTip(scenery);
const anglerMeter = document.createElement('div');
anglerMeter.className = 'fishing-angler-meter';
anglerMeter.hidden = true;
anglerMeter.setAttribute('role', 'meter');
anglerMeter.setAttribute('aria-label', 'Reel feedback');
anglerMeter.setAttribute('aria-valuemin', '0');
anglerMeter.setAttribute('aria-valuemax', '100');
anglerMeter.innerHTML = '<span></span><b>Line out</b><div><i></i></div>';
const anglerMeterCaption = anglerMeter.querySelector('span');

const icon = id => `<svg class="tackle-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="./assets/tackle-icons.svg?v=v102#${id}"/></svg>`;
const tackleArt = (id, detail = '') => `<img class="tackle-art" src="${tacklePath(id)}" alt="" width="96" height="76"${detail}>`;
const itemFace = item => item.id === 'live-minnow' ? 'hotdog' : item.id;
const baitName = item => item.name;
const carriedBait = (item, owner) => item.category === 'bait' && (item.id === 'live-minnow'
  ? hotDogEquipped(owner) : owner?.owned.includes(item.id));
const usingHotDog = () => mode !== 'ranked' && !!run?.campaign?.baits?.some(item => item.id === 'live-minnow');
const itemArt = item => item.category === 'ride'
  ? `<img class="tackle-art" src="./assets/fishing/travel/${item.id}.webp" alt="" width="96" height="76">`
  : item.category === 'decor'
    ? `<span class="ice-camp-prop shop-decor-art" data-item="${item.id}" aria-hidden="true"></span>`
    : tackleArt(item.id === 'live-minnow' ? 'hotdog' : item.id);
const practiceFish = lakes['mille-lacs'].fish;
const starterPracticeGear = { line: 'starter-line', hook: 'starter-hook' };
const practiceGearCategories = { line: 'Line', hook: 'Hooks', bait: 'Bait' };
let practiceSpecies = practiceFish[0], practiceLoadout, practiceEntry;
const firstFishRoutes = [
  { id: 'tutorial', name: 'Tutorial with Bryan', copy: 'Learn on a perch, then choose one of two Campaign holes.', art: 'tutorial' },
  { id: 'campaign', name: 'Direct Campaign', copy: 'Claim the free permit, pick a spot and drill your first hole.', art: 'campaign-map' },
  { id: 'starter', name: 'Ready starter hole', copy: 'Drop a line at A3. Get the permit when you’re ready to move.', art: 'campaign' },
];

const categoryArt = { sonar: 'fish-finder', camera: 'underwater-camera', bait: 'waxworm-bait', line: 'starter-line', hook: 'starter-hook', auger: 'hand-auger', training: 'line-control', license: 'starter-license' };
const titleScreen = document.createElement('dialog');
titleScreen.className = 'fishing-picker fishing-title fishing-frame';
titleScreen.setAttribute('aria-labelledby', 'fishing-title');
titleScreen.innerHTML = `
  <img class="fishing-title-bryan" src="./assets/branding/bryan-camera.webp" alt="" width="360" height="592">
  <h2 id="fishing-title">Ice Fishing<br>with Bryan</h2>
  <form method="dialog" class="fishing-title-actions" id="fishing-title-actions">
    <button type="button" data-start-game autofocus aria-label="Start Game">Start</button>
    <button type="button" data-changelog>Changelog</button>
  </form>
  <button form="fishing-title-actions" class="fishing-title-exit fishing-back" aria-label="Exit Game">Exit</button>${versionMark}`;

const picker = document.createElement('dialog');
picker.className = 'fishing-picker fishing-outing-picker fishing-frame';
picker.setAttribute('aria-labelledby', 'fishing-picker-title');
picker.innerHTML = `
  <section class="fishing-menu-page" data-picker-page="outings" aria-labelledby="fishing-picker-title">
    <nav class="fishing-page-nav" aria-label="Game navigation">
        <button type="submit" form="fishing-outing-exit" class="fishing-back">Back to the site</button>
        <button type="button" data-open-settings>${icon('settings')} Settings</button>
    </nav>
    <div class="fishing-outing-deck">
      <header class="fishing-menu-masthead fishing-outing-cover">
        <div>
          <p class="fishing-menu-kicker">Mille Lacs Lake</p>
          <h2 id="fishing-picker-title" tabindex="-1" autofocus>Choose an outing</h2>
        </div>
        <img src="./assets/fishing/outings/campaign.webp" alt="An angler pulls a loaded sled across Mille Lacs toward a red fishing tent." width="768" height="768">
        <p data-outing-message role="status"></p>
      </header>
      <div class="fishing-outing-choices">
        <button type="button" class="fishing-outing-card fishing-outing-campaign" data-mode="campaign" data-area="${starterArea}" aria-labelledby="campaign-label" aria-describedby="campaign-description">
          <span class="fishing-card-art"><img src="./assets/fishing/outings/campaign-map.webp" alt="" width="768" height="768"></span>
          <span class="fishing-sign"><strong id="campaign-label">Campaign</strong></span>
          <span id="campaign-description" class="fishing-announcement">Pick a hole and fish with your own tackle.</span>
        </button>
        <button type="button" class="fishing-outing-card fishing-outing-tutorial" data-open-tutorial aria-labelledby="tutorial-label" aria-describedby="tutorial-description">
          <span class="fishing-card-art"><img src="./assets/fishing/outings/tutorial.webp" alt="" width="768" height="768"></span>
          <span class="fishing-sign"><strong id="tutorial-label">Tutorial</strong><small class="fishing-mode-note">Solo Practice</small></span>
          <span id="tutorial-description" class="fishing-announcement">Fish with Bryan or practice on your own.</span>
        </button>
        <button type="button" class="fishing-outing-card fishing-outing-shop" data-open-shop aria-labelledby="shop-entry-label" aria-describedby="shop-entry-description">
          <span class="fishing-card-art"><img src="./assets/fishing/outings/tackle-shop.webp" alt="" width="768" height="768"></span>
          <span class="fishing-sign"><strong id="shop-entry-label">Tackle shop</strong></span>
          <span id="shop-entry-description" class="fishing-announcement">Buy bait and gear from Marnie.</span>
        </button>
        <button type="button" class="fishing-outing-card fishing-outing-skills" data-open-skills aria-labelledby="skills-entry-label" aria-describedby="skills-entry-description">
          <span class="fishing-card-art"><img src="./assets/fishing/outings/skills.webp" alt="" width="768" height="768"></span>
          <span class="fishing-sign"><strong id="skills-entry-label"><span class="fishing-announcement">Angler </span>Skills</strong></span>
          <span id="skills-entry-description" class="fishing-announcement">Spend points earned from Campaign catches.</span>
        </button>
      </div>
    </div>
    <form id="fishing-outing-exit" method="dialog" class="fishing-menu-footer fishing-outing-footer">
      <button type="button" data-open-first-fish aria-label="Compare first fish">Compare first fish <small>· test routes</small></button>
      ${endpoint ? `<button type="button" data-mode="ranked" aria-description="Fish for a score on the public board.">Ranked</button>` : ''}
    </form>
  </section>
  <section class="fishing-menu-page" data-picker-page="tutorial" aria-labelledby="fishing-tutorial-title" hidden>
    <nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" data-back-outings class="fishing-back">Back to outings</button></nav>
    <header class="fishing-menu-masthead">
      <p class="fishing-menu-kicker">Bryan’s practice hole</p>
      <h2 id="fishing-tutorial-title" tabindex="-1">Tutorial</h2>
    </header>
    <div class="fishing-training-choices">
      <section class="fishing-lesson" aria-labelledby="fishing-lesson-title">
        <div class="fishing-lesson-art" aria-hidden="true">
          <img src="./assets/fishing/outings/tutorial.webp" alt="" width="768" height="768">
        </div>
        <div class="fishing-lesson-copy">
          <h3 id="fishing-lesson-title">Your first perch</h3>
          <p>Bryan talks you through one perch. Learn the Campaign controls and try again if the perch gets away.</p>
          <ol class="fishing-lesson-steps" aria-label="What you’ll learn">
            <li>${icon('next')}<strong>Find</strong><small>Match its depth</small></li>
            <li>${icon('jig')}<strong>Jig</strong><small>Use the jig</small></li>
            <li>${icon('hook')}<strong>Hook</strong><small>Wait for the cue</small></li>
            <li>${icon('reel')}<strong>Land</strong><small>Reel it in</small></li>
          </ol>
          <button type="button" class="fishing-lesson-start" data-mode="tutorial">${audioPreview ? 'Learn the sounds' : 'Tutorial with Bryan'} <span aria-hidden="true">→</span></button>
        </div>
      </section>
      <section class="fishing-training-practice" aria-labelledby="fishing-practice-title">
        <div class="fishing-practice-art" aria-hidden="true">${illustratedFish('perch', 'sprite')}</div>
        <div class="fishing-practice-copy">
          <h3 id="fishing-practice-title">Fish on your own</h3>
          <p id="practice-description">Pick a fish and try your own tackle. Practice stays in this session and earns no progress.</p>
        </div>
        <button type="button" data-open-practice aria-describedby="practice-description">Practice <span aria-hidden="true">→</span></button>
      </section>
    </div>
  </section>
  <section class="fishing-menu-page" data-picker-page="practice" aria-labelledby="fishing-practice-picker-title" hidden>
    <nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" data-back-practice class="fishing-back">Back to Tutorial</button></nav>
    <header class="fishing-menu-masthead">
      <p class="fishing-menu-kicker">Solo Practice</p>
      <h2 id="fishing-practice-picker-title" tabindex="-1">Choose a fish</h2>
      <p>Try your tackle. Practice stays in this session and earns no progress.</p>
    </header>
    <p data-practice-message role="status" hidden></p>
    <div class="fishing-practice-fish">
      ${practiceFish.map(fish => `<button type="button" data-pick-fish="${fish.id}">
        ${illustratedFish(fish.id, 'full')}<span>${fish.name}</span>
      </button>`).join('')}
    </div>
  </section>
  <section class="fishing-menu-page fishing-first-fish" data-picker-page="first-fish" aria-labelledby="fishing-first-fish-title" hidden>
    <nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" data-first-fish-back class="fishing-back">Back to outings</button></nav>
    <header class="fishing-menu-masthead">
      <h2 id="fishing-first-fish-title" tabindex="-1">Compare first fish</h2>
      <p>Each route starts a fresh outing with its own save.</p>
    </header>
    <fieldset class="fishing-trial-auger">
      <legend>Auger</legend>
      <label><input type="radio" name="trial-auger" value="passes" checked> Multiple passes</label>
      <label><input type="radio" name="trial-auger" value="hold"> One hold</label>
      <p>Try your auger at the next undrilled hole.</p>
    </fieldset>
    <div class="fishing-first-fish-routes">
      ${firstFishRoutes.map(route => `<button type="button" data-first-fish-route="${route.id}" aria-labelledby="trial-${route.id}" aria-describedby="trial-${route.id}-hint">
        <img src="./assets/fishing/outings/${route.art}.webp" alt="" width="768" height="768">
        <span><strong id="trial-${route.id}">${route.name}</strong><small id="trial-${route.id}-hint">${route.copy}</small></span>
      </button>`).join('')}
    </div>
  </section>`;
const shop = document.createElement('dialog');
shop.className = 'fishing-picker fishing-frame fishing-shop';
shop.setAttribute('aria-labelledby', 'fishing-shop-title');
shop.innerHTML = `
  <form method="dialog" class="fishing-page-nav">
    <button data-shop-back class="fishing-back">Back to outings</button>
    <div class="fishing-shop-shortcuts">
      <button type="button" data-shop-practice aria-haspopup="dialog">Practice</button>
      <button type="button" data-shop-resume hidden>Resume fishing</button>
    </div>
  </form>
  <div class="fishing-dialog-intro">
    <div class="fishing-shop-heading">
      <div class="fishing-shopkeeper">
        <h2 id="fishing-shop-title" tabindex="-1" autofocus>Tackle shop</h2>
        <p><strong>Marnie</strong> · Shopkeeper</p>
      </div>
      <div class="fishing-shop-ledger"><strong data-shop-balance></strong></div>
    </div>
    <img class="fishing-dialog-art" src="./assets/fishing/outings/tackle-shop.webp" alt="" width="768" height="768" loading="lazy">
  </div>
  <p data-shop-message role="status"></p>
  <div class="fishing-category-controls"><span class="fishing-category-hint" aria-hidden="true">Categories · scroll →</span><nav class="fishing-shop-categories" aria-label="Shop categories; scroll sideways for more" data-shop-categories></nav></div>
  <div data-shop-items></div>`;
const permitDialog = document.createElement('dialog');
permitDialog.className = 'fishing-picker fishing-permit';
permitDialog.setAttribute('aria-labelledby', 'fishing-permit-title');
permitDialog.innerHTML = `
  <button type="button" data-permit-back class="fishing-back">Back to map</button>
  <div class="fishing-permit-guide">
    <img src="./assets/fishing/conservation-officer.webp" alt="" width="160" height="160" loading="lazy">
    <div><h2 id="fishing-permit-title" tabindex="-1">Check your permit</h2>
      <p><strong>Officer Rowan</strong> · Fictional conservation guide</p></div>
  </div>
  <p data-permit-message role="status"></p>
  <div class="fishing-permit-actions">
    <button type="button" data-permit-shop>Get this permit</button>
  </div>
  <p class="fishing-permit-note">This free game permit opens Mille Lacs. For real fishing, check
    <a href="https://www.dnr.state.mn.us/regulations/fishing/index.html" target="_blank" rel="noopener">Minnesota DNR requirements</a>
    and <a href="https://www.dnr.state.mn.us/fishing/millelacs.html" target="_blank" rel="noopener">Mille Lacs rules</a>.</p>`;

const pause = document.createElement('dialog');
pause.className = 'fishing-picker fishing-frame fishing-pause';
pause.setAttribute('aria-labelledby', 'fishing-pause-title');
pause.innerHTML = `
  <header class="fishing-pause-header">
    <nav class="fishing-page-nav" aria-label="Game navigation">
      <button type="button" class="fishing-back" data-action="back" hidden>Back to Pause</button>
      <button type="button" class="fishing-back" data-action="resume">Resume fishing</button>
      <button type="button" data-action="restore-lake" hidden>Restore lake</button>
    </nav>
    <h2 id="fishing-pause-title" tabindex="-1">Paused</h2>
  </header>
  <section data-pause-panel="menu">
    <p>Your fish and the outing clock will wait here.</p>
    <p id="pause-day-consequence"></p>
    <p data-pause-error role="status"></p>
    <div class="fishing-menu-actions">
      <button type="button" data-action="skills" data-tutorial-hide>Angler Skills</button>
      <button type="button" data-action="gear" data-tutorial-hide>${icon('gear')} Gear</button>
      <button type="button" data-action="shop" data-tutorial-hide>${icon('shop')} Tackle shop</button>
      <button type="button" data-action="your-lake" data-open-your-lake data-tutorial-hide>${icon('your-lake')} My Lake</button>
      <button type="button" data-action="settings">${icon('settings')} Settings</button>
      <button type="button" data-action="controls">${icon('controls')} Controls</button>
      <button type="button" data-action="change-fish" hidden>Change fish</button>
      <button type="button" data-action="end-day" data-pause-end aria-describedby="pause-day-consequence" hidden>End day</button>
      <button type="button" data-action="leave" aria-describedby="pause-day-consequence">Leave outing</button>
      <button type="button" data-action="end-game" aria-describedby="pause-day-consequence">End game</button>
    </div>
    <div class="fishing-website-links"><h3>On the website</h3>
      <a href="./#quick-reference" target="_blank" rel="noopener" data-website="reference">Quick Reference ↗</a>
      <a href="./#merch-heading" target="_blank" rel="noopener" data-website="merch">FWBP Merch ↗</a>
      <p>Opens separately. Your outing stays paused.</p>
    </div>
  </section>
  <section data-pause-panel="gear" hidden>
    <div data-gear-content></div>
  </section>
  <section data-pause-panel="controls" hidden>
    <p data-legacy-gestures>Scroll the lake to find fish. Choose a lure, then jig. Wait for gold to set the hook. Loosen a tight line, then reel when it clears.</p>
    <p data-campaign-gestures hidden>Drag to the fish’s depth. Tap the water to jig, tap again when Bryan says to set the hook, then keep tapping to reel. If you stop reeling, the fish takes line.</p>
    <h3>Keyboard shortcuts</h3>
    <dl class="fishing-controls-list">
      <dt><kbd>J</kbd></dt><dd>Jig while searching</dd>
      <dt><kbd>R</kbd></dt><dd data-reel-help></dd>
      <dt data-legacy-gestures><kbd>L</kbd></dt><dd data-legacy-gestures>Loosen during a fight</dd>
      <dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></dt><dd>Jig, Spoon, Minnow or equipped Hot dog (Ranked: Minnow)</dd>
      <dt><kbd>Esc</kbd></dt><dd>Menu / Back / Resume</dd>
      <dt>Arrows / Page keys</dt><dd>Scroll the lake. In Gear, use arrow keys to browse focused item tiles.</dd>
    </dl>
    <p>Practice uses the same fishing controls as Campaign. Change lures underwater between bites or use Gear to try tackle you own. Practice stays in the session and earns no progress. Ranked uses labeled buttons, server timing and an Exit button. Details shows each item’s effect. Campaign tackle changes apply to the next outing.</p>
  </section><div class="fishing-frame-footer">${versionMark}</div>`;
const itemDetails = document.createElement('dialog');
itemDetails.className = 'fishing-picker fishing-frame fishing-item-details';
itemDetails.setAttribute('aria-labelledby', 'fishing-item-title');
itemDetails.innerHTML = '<form class="fishing-page-nav" method="dialog"><button class="fishing-back">Back to item</button></form><h2 id="fishing-item-title"></h2><div data-item-description></div>';
const tray = document.createElement('section');
tray.className = 'fishing-tray';
tray.hidden = true;
tray.setAttribute('aria-label', 'Fishing controls');
tray.innerHTML = `
  <header class="fishing-hud">
    <div class="fishing-location">
      <div data-score><strong data-water></strong><span class="fishing-score-progress"><span data-run-progress></span></span></div>
      <div class="fishing-location-details"><p data-fishing-goal hidden></p><p data-phase aria-live="polite" hidden></p></div>
      <p data-hole-report aria-live="polite" hidden></p>
    </div>
    <nav class="fishing-utilities" aria-label="Outing controls">
      <button type="button" data-open-gear hidden>${icon('gear')}<span>Gear</span></button>
      <button type="button" data-exit>Exit fishing</button>
    </nav>
  </header>
  <div class="fishing-dialogue">
    <span class="fishing-portrait" hidden><img src="./assets/branding/bryan-front-facing.webp" data-portrait="front-facing" alt="" width="56" height="56" loading="lazy"></span>
    <div class="fishing-speech">
      <span class="fishing-speaker" aria-hidden="true" hidden>Bryan</span>
      <div class="fishing-status" role="status" aria-atomic="true"><p class="fishing-words"></p></div>
      <button type="button" class="fishing-speech-more" aria-label="More from Bryan" hidden>${icon('next')}</button>
    </div>
  </div>
  <div class="fishing-tray-inner">
    <div class="fishing-row fishing-encounter">
      <p class="fishing-wallet" data-wallet hidden>${icon('coin')}<span></span></p>
      <span class="fishing-dev-badge" data-dev-badge hidden>Dev mode</span>
      <ul class="fishing-skill-stats" data-skill-stats hidden>${Object.entries(anglerSkills).map(([id, label]) =>
        `<li title="${label}"><span class="fishing-announcement">${label}</span>${icon(id === 'rhythm' ? 'reel' : id)}<b data-rank="${id}">0</b></li>`).join('')}</ul>
      <span data-outing-time hidden></span>
      <p class="fishing-countdown" role="timer" hidden></p>
    </div>
    <div class="fishing-timing" aria-hidden="true" hidden><i></i></div>
    <div class="fishing-rack">
      <div class="fishing-pressure" hidden>
        <label><span>Line tension</span><meter min="0" max="100" high="60" optimum="0"></meter></label>
        <span data-pulls></span>
      </div>
      <div class="fishing-row fishing-tools">
        <div class="fishing-lures" role="group" aria-label="Lures">
          ${Object.entries(lures).map(([id, name]) => `<button type="button" data-lure="${id}">${tackleArt(id)}<span>${name}</span></button>`).join('')}
          <button type="button" data-reel-up hidden>${icon('reel')}<span>Reel up</span></button>
        </div>
        <div class="fishing-actions" role="group" aria-label="Fishing actions">
          <button type="button" class="fishing-action"></button>
          <button type="button" data-audio-line hidden>Line status</button>
          <button type="button" data-loosen hidden>${icon('loosen')}<span>Loosen</span></button>
        </div>
      </div>
    </div>
    <div class="fishing-outcome-actions"></div>
    <div class="fishing-row fishing-skills" hidden aria-label="Spend one skill point">
      ${Object.entries(skills).map(([id, name]) => `<button type="button" data-skill="${id}">${icon(id)}<span>${name}</span></button>`).join('')}
    </div>
    <div class="fishing-catch-actions" hidden><button type="button" data-catch-lake>${icon('your-lake')}<span>My Lake</span></button><div data-catch-video></div></div>
    <button type="button" data-log-open hidden>Catch log</button>
    <dialog id="catch-log" class="fishing-frame" aria-label="Catch log"><ul></ul></dialog>
    <form hidden><label>Nickname <input name="nickname" maxlength="20" required></label> <button>Post score</button></form>
    <ol data-board hidden></ol>
  </div>`;
tray.querySelector('.fishing-hud').append(anglerMeter);
const bobber = document.createElement('div');
bobber.className = 'fishing-bobber';
bobber.hidden = true;
bobber.setAttribute('aria-hidden', 'true');
lake.append(bobber);
const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
line.classList.add('fishing-line');
line.setAttribute('hidden', '');
line.setAttribute('aria-hidden', 'true');
line.innerHTML = `<defs><linearGradient id="fishing-waxworm-light" x2="0" y2="1">
  <stop stop-color="#fff5bf"/><stop offset=".55" stop-color="#e9b869"/><stop offset="1" stop-color="#be7838"/>
</linearGradient></defs>
<path class="fishing-line-path"/><g class="fishing-line-rig">
  <circle class="fishing-bite-ripple" hidden/><circle class="fishing-bite-flash" hidden/>
  <image data-rig-art/>
  <image data-rig-minnow href="./assets/fishing/tackle/minnow.webp" width="25" height="12" hidden/>
  <g data-rig-waxworm hidden>
    <path d="M-.5 1.3C1 5.5 3.5 9.2 7.7 8.7c3.4-.4 5-3.3 3.2-4.9-.8-.7-2 0-2.5 1-1 2-3.4.5-4.3-.7C2.7 2.1 2-.8.5-.4c-.8.2-1.3 1-.9 1.7Z"
      fill="url(#fishing-waxworm-light)" stroke="#7e542d" stroke-width=".6"/>
    <path d="m1.4 3.9 1.6-.8m.4 3.2 1.2-1.1m1.1 2.5.4-1.4m1.9 1.7-.2-1.5m2.3.4-.8-1"
      stroke="#a37040" stroke-width=".7" fill="none"/>
  </g><circle class="fishing-line-eye" r="1.5"/>
</g><g class="fishing-line-callout" hidden>
  <path d="M-4 -3l-13 -12h-8"/><text x="-29" y="-12" text-anchor="end"></text>
</g>`;
lake.append(line);
const linePath = line.querySelector('.fishing-line-path');
const lineRig = line.querySelector('.fishing-line-rig');
const paintRig = createRigAppearance(line);
const lineCallout = line.querySelector('.fishing-line-callout');
const biteRipple = line.querySelector('.fishing-bite-ripple');
const biteFlash = line.querySelector('.fishing-bite-flash');
const campaignSwimmers = new Map();
let swimFrame, swimPositions, campaignBiteAnchor;
let missedJigAt = -Infinity;
const lineGestureMarker = document.createElement('div');
lineGestureMarker.className = 'fishing-line-gesture';
lineGestureMarker.setAttribute('data-line-gesture-marker', '');
lineGestureMarker.hidden = true;
lineGestureMarker.innerHTML = `<button type="button" class="fishing-lure-action" hidden></button>
  <div class="fishing-fight-guide" data-fight-guide hidden>
    <span>Line balance</span>
    <div data-fight-balance role="meter" aria-label="Line balance" aria-valuemin="0"><i aria-hidden="true"></i></div>
    <strong data-fight-balance-state></strong>
    <span data-line-gesture-up hidden><b></b><small></small></span>
    <span data-line-gesture-down hidden><b></b><small>Loosen</small></span>
  </div>`;
lake.append(lineGestureMarker);
const lureAction = lineGestureMarker.querySelector('button');
const lineGestureUp = lineGestureMarker.querySelector('[data-line-gesture-up]');
const lineGestureDown = lineGestureMarker.querySelector('[data-line-gesture-down]');
const fightGuide = lineGestureMarker.querySelector('[data-fight-guide]');
const fightBalance = fightGuide.querySelector('[data-fight-balance]');
const fightBalanceState = fightGuide.querySelector('[data-fight-balance-state]');
const coarsePointer = matchMedia('(pointer: coarse)');
// Hybrid devices can switch inputs during an outing; capability alone is not the current input.
let touchInput = coarsePointer.matches;
document.addEventListener('pointerdown', event => { touchInput = event.pointerType === 'touch'; }, { capture: true });
document.addEventListener('keydown', event => {
  if (!event.altKey && !event.ctrlKey && !event.metaKey) touchInput = false;
}, { capture: true });
const celebration = document.createElement('div');
celebration.className = 'fishing-celebration';
celebration.hidden = true;
celebration.innerHTML = `
  <div class="fishing-splash" aria-hidden="true">
    ${[-130, -87, -53, 53, 87, 130].map((x, i) => `
      <svg style="--dx:${x}px;--dy:${-30 - i % 3 * 16}px;--delay:${i * 45}ms" viewBox="0 0 32 18">
        <path d="M1 3l7 3C14 0 24 1 31 9c-7 8-17 9-23 3l-7 3 3-6z"/>
      </svg>`).join('')}
  </div>
  <img src="./assets/bryan-level-up.webp" alt="" width="320" height="320">
  <div class="fishing-ribbon"><strong data-level></strong><span>+1 skill point</span></div>`;
const landingBeat = document.createElement('dialog');
landingBeat.className = 'fishing-landing-beat';
landingBeat.dataset.landingBeat = '';
landingBeat.hidden = true;
landingBeat.setAttribute('aria-label', 'Fish landed');
landingBeat.innerHTML = `<div class="fishing-landing-scene" aria-hidden="true">
  <span class="fishing-landing-water"></span>
  <div class="fishing-landing-above-ice">
    <span class="fishing-landing-line"></span><span class="fishing-landing-fish"></span>
  </div>
  <span class="fishing-landing-rim"></span>
  </div><p role="status" data-landing-label></p><form method="dialog"><button data-landing-continue>Continue</button></form>`;
const announcement = document.createElement('span');
announcement.className = 'fishing-announcement';
announcement.setAttribute('role', 'status');
document.body.append(titleScreen, picker, pause, shop, itemDetails, permitDialog, tray, celebration, landingBeat, announcement);

function preventNativePlayfieldDrag(event) {
  if (!document.body.classList.contains('fishing')) return;
  if (event.currentTarget === tray && !event.target.closest('button')) return;
  event.preventDefault();
}
for (const surface of [campaignViewport, tray]) {
  surface.addEventListener('dragstart', preventNativePlayfieldDrag);
}

let celebrationTimer;

function dismissCelebration() {
  outingTime.cancel(celebrationTimer);
  celebration.hidden = true;
  announcement.textContent = '';
}

function celebrateCatch(level) {
  dismissCelebration();
  celebration.querySelector('[data-level]').textContent = `Level ${level}`;
  celebration.hidden = false;
  announcement.textContent = `Level ${level}. You earned one skill point.`;
  celebrationTimer = outingTime.timeout(dismissCelebration, 3600);
}

const action = tray.querySelector('.fishing-action');
const loosen = tray.querySelector('[data-loosen]');
const pressure = tray.querySelector('.fishing-pressure');
const meter = pressure.querySelector('meter');
const pullsText = pressure.querySelector('[data-pulls]');
const timing = tray.querySelector('.fishing-timing');
const status = tray.querySelector('.fishing-status');
const lineStatusButton = tray.querySelector('[data-audio-line]');
const spokenLine = document.createElement('span');
spokenLine.setAttribute('role', 'status');
lineStatusButton.after(spokenLine);
lineStatusButton.addEventListener('click', () => {
  if (!state?.fight) return;
  const advice = tensionText[tensionState(state.fight)];
  spokenLine.replaceChildren(document.createTextNode(advice));
});
const words = status.querySelector('.fishing-words');
const speechMore = tray.querySelector('.fishing-speech-more');
const outcomeActions = tray.querySelector('.fishing-outcome-actions');
const gearButton = tray.querySelector('[data-open-gear]');
const skillStats = tray.querySelector('[data-skill-stats]');
const skillRanks = [...skillStats.querySelectorAll('[data-rank]')];
const portrait = tray.querySelector('.fishing-portrait');
const speaker = tray.querySelector('.fishing-speaker');
const actionRack = tray.querySelector('.fishing-actions');
const tackleRack = tray.querySelector('.fishing-rack');
const exit = tray.querySelector('[data-exit]');
const form = tray.querySelector('form');
const log = tray.querySelector('#catch-log');
const logButton = tray.querySelector('[data-log-open]');
bindInfoCard(logButton, log);
const board = tray.querySelector('[data-board]');
const skillRow = tray.querySelector('.fishing-skills');
const wallet = tray.querySelector('[data-wallet]');
const walletAmount = wallet.querySelector('span');
const devBadge = tray.querySelector('[data-dev-badge]');
const waterName = tray.querySelector('[data-water]');
const scoreProgress = tray.querySelector('.fishing-score-progress');
const runProgress = tray.querySelector('[data-run-progress]');
const goalLabel = tray.querySelector('[data-fishing-goal]');
const holeReport = tray.querySelector('[data-hole-report]');
holeReport.after(depthHint);
const phaseLabel = tray.querySelector('[data-phase]');
const countdown = tray.querySelector('.fishing-countdown');
const outingTimeLabel = tray.querySelector('[data-outing-time]');
const fishOccluders = [...tray.querySelectorAll('.fishing-dialogue, .fishing-location, .fishing-utilities')];
const slots = [...tray.querySelectorAll('[data-lure]')];
const reelUp = tray.querySelector('[data-reel-up]');
let launch, previousScroll, run, state, token, target, busy, failed, biteAt, frame;
let mode, rigFrame, fightFrame, jigAt = -Infinity;
let tutorial = false;
let lineTouch, wheelBurst, lurePress;
let depthFrame, depthGoal, depthPosition, depthAt;
let cameraLag = 0, cameraPanAt;
let reelMotion, lineKick;
let profile, outingSaveEpoch, outingId, catchSaveFailed, settledCatch, catchSaveState;
const catchActions = tray.querySelector('.fishing-catch-actions');
const catchLake = tray.querySelector('[data-catch-lake]');
const catchVideo = tray.querySelector('[data-catch-video]');
let biteDepth;
let encounterTip;
const studiedCue = document.createElement('p');
studiedCue.className = 'fishing-studied-cue';
studiedCue.hidden = true;
status.after(studiedCue);
// Learning affects the next encounter, never the fish already on screen.
document.addEventListener('fishing:profile-changed', event => {
  if (usesLinePhysics() && !tutorial) {
    profile = event.detail.profile;
    if (anglerOuting() && !tray.hidden) {
      walletAmount.textContent = coinBalance(profile);
      refreshSavedCatchReward();
    }
  }
});
let permitReturn;
let selectedHole = firstShoreHole;
let mapRelease;
let mapOpening = false;
let campaignDayId, dayEnd;
let leavingOuting = false;
let permitGeneration = 0;
let campaignMilestoneNotice = false;
let pickerGeneration = 0;
let clock, clockWrite, suspendedClock;
let shopBusy = false;
let shopResumeRequested = false;
let shopGeneration = 0;
let shopReturn, shopRelease, pauseRelease, pauseOpener, detailsOpener;
let outingEquipment;
let pausePanel = 'menu';
let pauseGeneration = 0;
let detailsPress;
let pausedAnimations = [];

export function acquireSuspension() {
  if (tray.hidden || !usesLinePhysics()) return () => {};
  const first = !outingTime.suspended;
  const releaseTime = outingTime.acquire();
  if (first) {
    if (audioTutorial()) tutorialAudio.stop();
    lineTouch = lurePress = campaignPointer = undefined;
    if (wheelBurst) {
      wheelBurst.phase = undefined;
      wheelBurst.browsing = false;
    }
    stopDepthMotion();
    clearLineGestureMarker();
    pausedAnimations = [...lake.getAnimations({ subtree: true }), ...celebration.getAnimations({ subtree: true })]
      .filter(animation => animation.playState === 'running');
    pausedAnimations.forEach(animation => animation.pause());
    document.body.setAttribute('data-fishing-paused', '');
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseTime();
    if (!outingTime.suspended) {
      document.body.removeAttribute('data-fishing-paused');
      pausedAnimations.forEach(animation => { if (animation.playState === 'paused') animation.play(); });
      pausedAnimations = [];
      if (audioTutorial() && state?.stage !== 'landed') resumeTutorialAudio();
      if (mode === 'campaign' && cameraLag) nudgeDepth(0);
    }
  };
}

const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));
const gameBlocked = () => tray.hidden || busy || outingTime.suspended || dialogOpen();
const tipOccupiesHole = () => mode === 'campaign' && Boolean(profile?.day?.tipUp && state?.hole && profile.day.tipUp.cellId === state.hole.id);
const gameViewOpen = () => document.body.hasAttribute('data-game-session');

// Safari exposes pinch as a gesture event. Cancel it only while playing or in a game menu.
for (const name of ['gesturestart', 'gesturechange']) {
  document.addEventListener(name, event => {
    if (gameViewOpen()) event.preventDefault();
  }, { capture: true, passive: false });
}
window.addEventListener('wheel', event => {
  if (event.ctrlKey && gameViewOpen()) event.preventDefault();
}, { capture: true, passive: false });

let countdownTimer, rankedSeekUntil, rankedServerSeekUntil, escapeTimer;
let jigActivation = false;
let fightActivation = false;
let lure = 'jig';
let practiceError;
let generation = 0;
const reduceFishingMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const shortLandscape = window.matchMedia('(min-width: 480px) and (max-height: 420px) and (orientation: landscape)');
const scrollKeys = { ArrowUp: -1, ArrowDown: 1, PageUp: -1, PageDown: 1, Home: -1, End: 1 };

const usesLinePhysics = () => mode === 'campaign' || mode === 'practice';
const expiredCampaignCatch = () => mode === 'campaign' && !tutorial && state?.stage === 'landed'
  && !catchSaveFailed && outingTime.dateNow() >= run.expires;
const catchNeedsReview = () => catchSaveState === 'closed-day' || catchSaveState === 'conflict';

const phaseNames = { day: 'Day', dusk: 'Dusk', night: 'Night' };

function outingElapsed() {
  if (!clock) return mode === 'campaign' ? profile?.elapsedMs ?? 0 : 0;
  return Math.floor(Math.min(outingTime.now(), clock.until) - clock.origin);
}

function showPhase(phase) {
  if (phaseLabel.dataset.phase === phase) return;
  phaseLabel.dataset.phase = phase;
  phaseLabel.textContent = phaseNames[phase];
  lake.dataset.fishingLight = phase;
  scenery.dataset.light = phase;
}

function saveCampaignClock(elapsedMs, dayId = campaignDayId) {
  clockWrite = applyProfile({ type: 'clock', elapsedMs, dayId }).catch(() => undefined);
  return clockWrite;
}

function tickOutingClock() {
  const current = clock;
  updateOutingTime();
  if (outingTime.now() >= current.until) {
    // An expired clock must not discard a landed catch whose payout is still pending.
    if (state?.stage === 'landed' && (busy || catchSaveFailed)) {
      stopOutingClock();
      return;
    }
    state = { ...state, stage: 'done', fish: null, fight: null, snap: null, cue: 'This outing expired.' };
    clearBite();
    stopCountdown();
    removeTarget();
    removeCampaignSwimmers();
    render();
    return;
  }
  const elapsedMs = outingElapsed();
  refreshTipUp(elapsedMs);
  const phase = campaignPhase(elapsedMs);
  if (phase === current.phase && elapsedMs - current.checkpoint < 5000) return;
  current.phase = phase;
  current.checkpoint = elapsedMs;
  if (!current.save) {
    showPhase(phase);
    return;
  }
  // Persist each phase before showing it so reloading resumes the light the angler saw.
  void saveCampaignClock(elapsedMs).then(() => {
    if (clock === current && current.phase === phase) showPhase(phase);
  });
}

function startOutingClock(elapsedMs) {
  const phase = campaignPhase(elapsedMs);
  const now = outingTime.now();
  clock = {
    origin: now - elapsedMs, until: now + Math.max(0, run.expires - outingTime.dateNow()), phase, checkpoint: elapsedMs,
    save: mode === 'campaign' && !tutorial, timer: outingTime.interval(tickOutingClock, 250),
  };
  updateOutingTime();
  showPhase(phase);
}

function updateOutingTime() {
  const visible = mode === 'campaign' && !tutorial && clock && !tray.hidden;
  outingTimeLabel.hidden = !visible;
  if (!visible) return;
  const seconds = Math.max(0, Math.ceil((clock.until - outingTime.now()) / 1000));
  const text = `Outing ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (outingTimeLabel.textContent !== text) outingTimeLabel.textContent = text;
}

function stopOutingClock() {
  if (!clock) return clockWrite;
  const elapsedMs = outingElapsed();
  const { save, timer } = clock;
  outingTime.clearInterval(timer);
  clock = undefined;
  outingTimeLabel.hidden = true;
  return save ? saveCampaignClock(elapsedMs) : clockWrite;
}

async function endSavedDay(dayId) {
  if (dayId === campaignDayId) {
    if (clock) await saveCampaignClock(outingElapsed(), dayId);
    else await clockWrite;
  }
  return applyProfile({ type: 'end-day', dayId });
}

function finishCampaignDay() {
  if (!campaignDayId) return Promise.resolve(true);
  const dayId = campaignDayId;
  dayEnd ??= endSavedDay(dayId).then(result => {
    if (!['day-ended', 'stale-day'].includes(result.status)) return false;
    if (campaignDayId === dayId) {
      profile = result.profile;
      campaignDayId = undefined;
    }
    return true;
  }).catch(() => false).finally(() => { dayEnd = undefined; });
  return dayEnd;
}

const coins = amount => `${amount} ${amount === 1 ? 'coin' : 'coins'}`;
const coinBalance = saved => saved.cheats?.unlimited ? '∞ coins' : coins(saved.coins);
const shopLabels = { sonar: 'Fish finder', camera: 'Camera', bait: 'Bait', line: 'Fishing line', hook: 'Hooks', auger: 'Augers', training: 'Training', license: 'Licenses', ride: 'Rides', decor: 'Decorations' };
const shopCatalog = [
  ...shopItems,
  ...travelVehicles.map(ride => ({ ...ride, category: 'ride', name: ride.label,
    effect: ride.id === 'walk' ? 'Cross the ice on foot.' : 'Use this ride for crossings that start at the ramp.' })),
  ...campDecor.map(decor => ({ ...decor, category: 'decor', name: decor.label,
    effect: `Place it in your shelter at the fishing hole. Slots: ${decor.slots.join(', ')}.` })),
];
const shopBalance = shop.querySelector('[data-shop-balance]');
const shopPractice = shop.querySelector('[data-shop-practice]');
const shopMessage = shop.querySelector('[data-shop-message]');
const shopList = shop.querySelector('[data-shop-items]');
const compactTackle = matchMedia('(max-width: 599px)');

function showPickerPage(name, focus) {
  for (const page of picker.querySelectorAll('[data-picker-page]')) {
    page.hidden = page.dataset.pickerPage !== name;
  }
  const heading = { outings: 'fishing-picker-title', tutorial: 'fishing-tutorial-title',
    practice: 'fishing-practice-picker-title', 'first-fish': 'fishing-first-fish-title' }[name];
  if (name === 'practice') {
    picker.querySelector('[data-back-practice]').textContent = practiceEntry?.backLabel ?? 'Back to Tutorial';
    setPracticeMessage('');
  }
  picker.setAttribute('aria-labelledby', heading);
  if (!picker.open) picker.showModal();
  picker.scrollTop = 0;
  const target = (focus && picker.querySelector(focus)) || picker.querySelector(`#${heading}`);
  target.focus({ preventScroll: true });
}

function showOutingPicker(focusArea, message = '') {
  const current = ++pickerGeneration;
  picker.querySelector('[data-outing-message]').textContent = message;
  showPickerPage('outings', focusArea ? `[data-area="${focusArea}"]` : undefined);
  void loadProfile().then(savedProfile => {
    if (current !== pickerGeneration || !picker.open) return;
    for (const entry of picker.querySelectorAll('[data-area]')) {
      const owned = hasAreaAccess(savedProfile);
      // Locked areas remain actionable so keyboard and touch can reach the guide.
      entry.toggleAttribute('data-permit-required', !owned);
      entry.removeAttribute('aria-disabled');
    }
    picker.querySelector('#campaign-description').textContent = hasAreaAccess(savedProfile)
      ? 'Pick a hole and fish with your own tackle.'
      : 'Claim your free permit and pick a hole.';
  }).catch(() => {});
}

const permitMessage = permitDialog.querySelector('[data-permit-message]');
const permitShop = permitDialog.querySelector('[data-permit-shop]');

async function showPermit() {
  const permit = areaPermit();
  const current = ++permitGeneration;
  picker.close();
  if (!permitDialog.open) permitDialog.showModal();
  permitDialog.querySelector('h2').textContent = permit.name;
  permitMessage.textContent = 'Checking your saved permit…';
  permitShop.disabled = true;
  permitDialog.querySelector('h2').focus();
  try {
    const saved = await loadProfile();
    if (current !== permitGeneration || !permitDialog.open) return;
    permitMessage.textContent = hasAreaAccess(saved)
      ? `You own the ${permit.name}. Return to the map to choose a fishing spot.`
      : 'Claim your free Mille Lacs permit to fish any spot on the map.';
    permitShop.textContent = hasAreaAccess(saved) ? 'View this permit' : 'Get this permit';
    permitShop.disabled = false;
  } catch {
    if (current !== permitGeneration || !permitDialog.open) return;
    permitMessage.textContent = 'Couldn’t read your saved permit. Open the shop to try again, or return to the map.';
    permitShop.disabled = false;
  }
}

function returnToMap() {
  permitGeneration++;
  permitDialog.close();
  if (permitReturn) { const back = permitReturn; permitReturn = undefined; void back(); }
  else showOutingPicker(starterArea);
}

permitDialog.addEventListener('cancel', event => {
  event.preventDefault();
  returnToMap();
});
permitDialog.querySelector('[data-permit-back]').addEventListener('click', returnToMap);
permitShop.addEventListener('click', () => {
  const permit = areaPermit();
  permitGeneration++;
  permitDialog.close();
  void openShop({ itemId: permit.id, onClose: () => { if (permitReturn) { const back = permitReturn; permitReturn = undefined; void back(); } else showOutingPicker(starterArea); } });
});


function shopItemState(item) {
  if (item.category === 'ride' || item.category === 'decor') {
    const ride = item.category === 'ride';
    const owned = ride ? travelOptions(profile).some(option => option.id === item.id) : campState(profile).ownedDecor.includes(item.id);
    const equipped = ride && (profile.travel?.equipped ?? 'walk') === item.id;
    const locked = ride && !owned && item.id !== 'snowdog' && !profile.travel?.owned?.includes('snowdog');
    const shortfall = profile.cheats?.unlimited ? 0 : Math.max(0, item.cost - profile.coins);
    const status = equipped ? 'Default ride' : owned ? 'Owned' : locked ? 'Snowdog required'
      : shortfall ? `Need ${coins(shortfall)}` : 'Available';
    return { owned, equipped, canEquip: ride, locked, shortfall, status };
  }
  const availability = shopAvailability(profile, item);
  const { owned, equipped, shortfall, locked, level } = availability;
  const canEquip = item.category === 'bait' ? item.id === 'live-minnow' : Object.hasOwn(profile.equipped, item.category);
  const active = mode === 'campaign' && !tray.hidden && outingEquipment?.[item.category] === item.id;
  const statuses = {
    equipped: item.id === 'live-minnow' ? 'Equipped' : ['auger', 'sonar', 'camera'].includes(item.category) ? 'Equipped for your next hole' : active ? 'Equipped this outing and next' : 'Equipped for next outing',
    owned: active ? 'Equipped this outing' : 'Owned',
    locked: `Level ${level} required`,
    unaffordable: `Need ${coins(shortfall)}`,
    available: 'Available',
  };
  return { owned, equipped, canEquip, shortfall, locked, level, status: statuses[availability.status] };
}
let shopSelection = 'stronger-line';
let shopPane = 'grid';
let shopGridScroll = 0;
function renderShop() {
  const selected = shopCatalog.find(item => item.id === shopSelection) ?? shopCatalog[0];
  const selectedState = shopItemState(selected);
  shopSelection = selected.id;
  const previousGrid = shopList.querySelector('[data-shop-grid]');
  if (previousGrid?.offsetHeight) shopGridScroll = previousGrid.scrollTop;
  shopBalance.textContent = coinBalance(profile);
  shop.dataset.pane = shopPane;
  shop.querySelector('[data-shop-categories]').innerHTML = Object.entries(shopLabels).map(([id, label]) =>
    `<button type="button" data-shop-category="${id}">${categoryArt[id] ? tackleArt(categoryArt[id]) : ''} ${label}</button>`).join('');
  shopList.innerHTML = `<section class="fishing-shop-inspector" data-shop-inspector data-item="${selected.id}" data-face="${itemFace(selected)}" tabindex="-1" aria-label="Selected item">
      <div class="fishing-inspector-content"><div class="fishing-item-hero">${itemArt(selected)}<div><h3 tabindex="-1" data-selected-title>${selected.name}</h3>${selectedState.owned ? '' : `<p>${selectedState.status}</p>`}</div></div>
      <p>${selected.effect}</p></div>
      <div class="fishing-shop-grid" data-shop-grid>` +
    Object.entries(shopLabels).map(([category, label]) => {
      const items = shopCatalog.filter(item => item.category === category);
      if (!items.length) return '';
      return `<section aria-labelledby="shop-${category}" data-category="${category}"><h3 id="shop-${category}" tabindex="-1">${label}</h3>
        <div class="fishing-item-grid">${items.map(item => {
          const state = shopItemState(item);
          return `<button type="button" data-shop-select="${item.id}" data-face="${itemFace(item)}" ${categoryArt[item.category] ? `data-menu-help="${item.id}"` : ''} aria-pressed="${item.id === shopSelection}">
            ${itemArt(item)}<span class="fishing-item-copy"><strong>${item.name}</strong><small>${state.owned ? (state.equipped ? 'Equipped' : 'In your inventory') : `${coins(item.cost)} · ${state.status}`}</small></span></button>`;
        }).join('')}</div></section>`;
    }).join('') + `</div>
      <div class="fishing-inspector-action">${shopPurchase(selected)}</div>
      <button type="button" data-shop-grid-back>Browse items</button></section>`;
  shopList.querySelector('[data-shop-grid]').scrollTop = shopGridScroll;
}
function shopPurchase(item) {
  const { owned, equipped, canEquip, shortfall, locked } = shopItemState(item);
  if (owned && item.id === 'live-minnow') return equipped
    ? '<strong>Equipped</strong><button type="button" data-shop-action="unequip">Use Minnow</button>'
    : '<strong>Owned</strong><button type="button" data-shop-action="equip">Equip Hot dog</button>';
  if (owned) return equipped ? `<strong>${item.category === 'ride' ? 'Default ride' : ['auger', 'sonar', 'camera'].includes(item.category) ? 'Equipped for your next hole' : 'Equipped for next outing'}</strong>` : canEquip
    ? `<span>Owned</span><button type="button" data-shop-action="equip" aria-label="Equip ${item.name}">Equip</button>` : '<strong>Owned</strong>';
  const freePermit = item.category === 'license' && item.cost === 0;
  return `<button type="button" data-shop-action="buy" aria-label="${freePermit ? `Claim ${item.name}` : `Buy ${item.name}`}" ${shortfall || locked ? 'disabled' : ''}>${freePermit ? `Claim ${item.name}` : `Buy · ${coins(item.cost)}`}</button>`;
}
function selectShopItem(id) {
  if (shopBusy) return;
  shopSelection = id;
  shopPane = 'details';
  renderShop();
  shopList.querySelector('[data-selected-title]').focus();
}
shop.addEventListener('click', event => {
  const tile = event.target.closest('[data-shop-select]');
  if (tile) selectShopItem(tile.dataset.shopSelect);
  if (event.target.closest('[data-shop-grid-back]') && !shopBusy) {
    shopPane = 'grid';
    shop.dataset.pane = shopPane;
    shopList.querySelector(`[data-shop-select="${shopSelection}"]`)?.focus();
  }
});

function equipmentName(id) { return shopItems.find(item => item.id === id)?.name ?? 'Starter tackle'; }
let gearSelection = 'starter-line';
let gearPane = 'grid';
let gearGridScroll = 0;
function gearItemStatus(item) {
  if (item.id === 'live-minnow') return shopItemState(item).status;
  if (item.category !== 'bait') {
    const state = shopItemState(item);
    return state.equipped && item.category !== 'auger' ? 'Equipped next outing' : state.status;
  }
  const carried = !tray.hidden && mode === 'campaign' && run?.campaign?.baits?.some(bait => bait.id === item.id);
  const owned = profile.owned.includes(item.id);
  return carried ? 'Carried this outing and next' : owned ? 'Carried next outing' : shopItemState(item).status;
}
function readPracticeLoadout(savedProfile) {
  const owned = new Set([...Object.values(starterPracticeGear), ...(savedProfile?.owned ?? [])]);
  const inventory = shopItems.filter(item => owned.has(item.id) && Object.hasOwn(practiceGearCategories, item.category));
  const equipped = { ...starterPracticeGear };
  for (const category of ['line', 'hook']) {
    const id = savedProfile?.equipped?.[category];
    if (inventory.some(item => item.category === category && item.id === id)) equipped[category] = id;
  }
  return { inventory, equipped, baits: inventory.filter(item => carriedBait(item, savedProfile)) };
}

function practiceTackle() {
  const { inventory, equipped, baits } = practiceLoadout;
  const line = inventory.find(item => item.id === equipped.line);
  const hook = inventory.find(item => item.id === equipped.hook);
  return { line, lineStrength: line.strength, hook, baits };
}

function renderPracticeGear(content) {
  const { inventory, equipped, baits } = practiceLoadout;
  const canChange = !['bite', 'fight'].includes(state.stage);
  delete content.dataset.pane;
  content.innerHTML = `<p class="fishing-practice-gear-note">${canChange ? 'Changes apply to this practice session.' : 'Change tackle after this fish.'}</p>
    <div class="fishing-practice-gear">${Object.entries(practiceGearCategories).map(([category, label]) => {
      const items = inventory.filter(item => item.category === category);
      return `<section><h3>${label}</h3>${items.length ? `<div class="fishing-item-grid">${items.map(item => {
        const active = category === 'bait' ? baits.includes(item) : equipped[category] === item.id;
        return `<button type="button" data-practice-gear="${item.id}" data-face="${itemFace(item)}" aria-pressed="${active}" ${canChange ? '' : 'disabled'}>
          ${itemArt(item)}<span class="fishing-item-copy"><strong>${item.name}</strong>${active ? `<small aria-hidden="true">${category === 'bait' ? 'On lure' : 'Equipped'}</small>` : ''}</span>
        </button>`;
      }).join('')}</div>` : '<p>No bait in your tackle box.</p>'}</section>`;
    }).join('')}</div>`;
}

function renderGear() {
  const content = pause.querySelector('[data-gear-content]');
  if (mode === 'practice' && practiceLoadout) return renderPracticeGear(content);
  if (!profile) { content.textContent = 'Couldn’t read your gear. Return to Pause and try Gear again.'; return; }
  const planning = Boolean(mapGearReturn && tray.hidden);
  const active = planning ? profile.equipped : outingEquipment ?? { line: 'starter-line', hook: 'starter-hook' };
  const activeBaits = planning ? shopItems.filter(item => carriedBait(item, profile)) : mode === 'campaign' ? run?.campaign?.baits ?? [] : [];
  const attachedBait = activeBaits.find(item => item.lure === lure || (lure === 'hotdog' && item.lure === 'minnow'));
  const hook = shopItems.find(item => item.id === active.hook);
  const activeHook = lure === 'spoon' ? ['spoon', 'Stock treble']
    : hook?.lure === lure || (lure === 'hotdog' && hook?.lure === 'minnow') ? [hook.id, hook.name] : ['starter-hook', 'Standard hook'];
  const rigEntries = planning ? [
    ['Line', active.line, equipmentName(active.line)],
    ['Hook', active.hook, equipmentName(active.hook)],
    ['Bait', hotDogEquipped(profile) ? 'hotdog' : 'minnow', hotDogEquipped(profile) ? 'Hot dog' : 'Minnow'],
    ['Auger', active.auger ?? 'hand-auger', equipmentName(active.auger ?? 'hand-auger')],
  ] : [
    ['Line', active.line, equipmentName(active.line)],
    ['Hook', ...activeHook],
    ['Lure', lure, lures[lure]],
    ['Bait', attachedBait?.id === 'live-minnow' ? 'hotdog' : attachedBait?.id, attachedBait ? baitName(attachedBait) : 'No added bait'],
  ];
  const nextBaits = shopItems.filter(item => carriedBait(item, profile));
  const baitNames = items => items.length ? items.map(baitName).join(', ') : 'Basic lures · no added bait';
  const selected = shopItems.find(item => item.id === gearSelection) ?? shopItems[0];
  gearSelection = selected.id;
  content.dataset.pane = gearPane;
  content.innerHTML = `<section class="fishing-active-tackle" aria-labelledby="fishing-active-tackle-title">
    <h3 id="fishing-active-tackle-title">${planning ? 'Next outing' : 'On your line'}</h3>
    <dl>${rigEntries.map(([label, art, name]) => `<div class="fishing-rig-slot">${art ? tackleArt(art) : icon('hook')}<dt>${label}</dt><dd>${name}</dd></div>`).join('')}</dl>
  </section><div class="fishing-gear-loadouts" ${planning ? 'hidden' : ''}><button type="button" data-compare-gear>Compare gear</button>
    <dialog id="gear-loadouts" aria-label="Gear by outing" data-gear-loadouts>
    <dl class="fishing-loadout"><dt>This outing</dt><dd>${itemArt(shopItems.find(item => item.id === active.line) ?? shopItems[0])} ${equipmentName(active.line)} · ${equipmentName(active.hook)}<br><span data-gear-active-bait><b>Bait:</b> ${baitNames(activeBaits)}</span></dd>
      <dt>Next Campaign outing</dt><dd>${itemArt(shopItems.find(item => item.id === profile.equipped.line) ?? shopItems[0])} ${equipmentName(profile.equipped.line)} · ${equipmentName(profile.equipped.hook)}<br><span data-gear-next-bait><b>Bait:</b> ${baitNames(nextBaits)}</span></dd></dl>
    <p>Hot dog replaces Minnow when equipped. Other gear changes apply next outing.</p></dialog></div>
    <div class="fishing-gear-layout"><div class="fishing-gear-grid" data-gear-grid aria-label="Gear inventory">
    ${Object.entries(shopLabels).filter(([category]) => category !== 'ride' && category !== 'decor').map(([category,label]) => `<section><h3>${label}</h3><div class="fishing-item-grid">${shopItems.filter(item => item.category === category).map(item => `<button type="button" data-gear-select="${item.id}" data-face="${itemFace(item)}" data-menu-help="${item.id}" aria-pressed="${item.id === gearSelection}">${itemArt(item)}<span class="fishing-item-copy"><strong>${item.name}</strong><small>${gearItemStatus(item)}</small></span></button>`).join('')}</div></section>`).join('')}
    ${['ride', 'decor'].map(category => {
      const owned = shopCatalog.filter(item => item.category === category && shopItemState(item).owned);
      return `<section><h3>${shopLabels[category]}</h3>${owned.length
        ? `<ul>${owned.map(item => `<li>${item.name} · ${shopItemState(item).status}</li>`).join('')}</ul>`
        : '<p>None owned yet.</p>'}</section>`;
    }).join('')}
    <div data-gear-milestone></div>
    </div><section class="fishing-gear-inspector" data-gear-inspector data-item="${selected.id}" data-face="${itemFace(selected)}" tabindex="-1" aria-label="Selected gear">
      <button type="button" data-gear-grid-back>Back to inventory</button>
      <div class="fishing-inspector-content"><div class="fishing-item-hero">${itemArt(selected)}<div><h3 data-gear-title tabindex="-1">${selected.name}</h3><p>${gearItemStatus(selected)}</p></div></div><p>${selected.effect}</p></div>
      <div class="fishing-gear-actions"><button type="button" data-item-details="${selected.id}">Details<span class="fishing-announcement"> for ${selected.name}</span></button>
      ${!profile.owned.includes(selected.id) ? `<button type="button" data-view-shop="${selected.id}">View in shop</button>` : selected.id === 'live-minnow' && hotDogEquipped(profile) ? '<button type="button" data-shop-action="unequip">Use Minnow</button>' : shopItemState(selected).canEquip && !shopItemState(selected).equipped ? `<button type="button" data-shop-action="equip" aria-label="Equip ${selected.name}">Equip</button>` : ''}</div>
    </section></div><p data-gear-message role="status"></p>`;
  bindInfoCard(content.querySelector('[data-compare-gear]'), content.querySelector('[data-gear-loadouts]'));
  const milestone = campaignMilestone(profile);
  content.querySelector('[data-gear-milestone]').textContent = `${milestone.name}: ${milestone.earned ? 'earned' : `${milestone.catches} / ${milestone.goal} Campaign catches saved`}. ${milestone.description}`;
}
function returnToGearGrid() {
  if (shopBusy) return;
  gearPane = 'grid'; renderGear();
  pause.querySelector('[data-gear-content]').scrollTop = gearGridScroll;
  pause.querySelector(`[data-gear-select="${gearSelection}"]`)?.focus({ preventScroll: true });
}
pause.addEventListener('click', event => {
  if (shopBusy) return;
  const practiceControl = event.target.closest('[data-practice-gear]');
  if (practiceControl && mode === 'practice' && !['bite', 'fight'].includes(state.stage)) {
    const { inventory, equipped, baits } = practiceLoadout;
    const item = inventory.find(item => item.id === practiceControl.dataset.practiceGear);
    if (!item) return;
    if (item.category === 'bait') {
      practiceLoadout.baits = baits.includes(item) ? baits.filter(bait => bait !== item) : [...baits, item];
    } else equipped[item.category] = item.id;
    Object.assign(run.campaign, practiceTackle());
    state = publicRun(run);
    const content = pause.querySelector('[data-gear-content]');
    const scroll = content.scrollTop;
    renderPracticeGear(content);
    content.scrollTop = scroll;
    content.querySelector(`[data-practice-gear="${item.id}"]`).focus({ preventScroll: true });
    return;
  }
  const tile = event.target.closest('[data-gear-select]');
  if (tile) {
    gearGridScroll = pause.querySelector('[data-gear-content]').scrollTop;
    gearSelection = tile.dataset.gearSelect;
    gearPane = 'details';
    renderGear();
    const focus = compactTackle.matches ? '[data-gear-title]' : `[data-gear-select="${gearSelection}"]`;
    pause.querySelector(focus)?.focus({ preventScroll: !compactTackle.matches });
  }
  if (event.target.closest('[data-gear-grid-back]')) returnToGearGrid();
});
pause.addEventListener('keydown', event => {
  const tile = event.target.closest('[data-gear-select]');
  if (!tile || shopBusy || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const tiles = [...pause.querySelectorAll('[data-gear-select]')];
  const index = tiles.indexOf(tile);
  const columns = getComputedStyle(tile.parentElement).gridTemplateColumns.split(' ').length;
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  tiles[event.key === 'Home' ? 0 : event.key === 'End' ? tiles.length - 1 : Math.max(0,Math.min(tiles.length - 1,index + delta))]?.focus();
});

function showPausePanel(panel) {
  pausePanel = panel;
  pause.querySelectorAll('[data-pause-panel]').forEach(section => { section.hidden = section.dataset.pausePanel !== panel; });
  const title = pause.querySelector('h2');
  title.textContent = { menu: 'Paused', gear: 'Gear', controls: 'Controls' }[panel];
  pause.scrollTop = 0;
  if (panel === 'gear') {
    renderGear();
    pause.querySelector('[data-gear-content]').scrollTop = 0;
  }
  pause.querySelector('[data-action="back"]').hidden = panel === 'menu' || pauseFromGear;
  pause.querySelector('[data-action="resume"]').hidden = panel !== 'menu' && !pauseFromGear;
  pause.querySelector('[data-action="restore-lake"]').hidden = panel !== 'menu' || !campaignScene;
  const angler = anglerOuting();
  pause.querySelector('[data-campaign-gestures]').hidden = !angler;
  for (const instruction of pause.querySelectorAll('[data-legacy-gestures]')) instruction.hidden = angler;
  pause.querySelector('[data-reel-help]').textContent = angler
    ? 'Set the hook or reel' : 'Set the hook at the bite, reel in a fight, or pull up at the hole';
  title.focus({ preventScroll: true });
}

let pauseFromGear = false;
let mapGearReturn;
function openMapGear(onClose) {
  mapGearReturn = onClose;
  gearPane = 'grid';
  pauseFromGear = true;
  pause.setAttribute('data-quick-gear', '');
  pause.querySelector('[data-action="resume"]').textContent = 'Return to map';
  showPausePanel('gear');
  pause.showModal();
  pause.querySelector('h2').focus({ preventScroll: true });
}
export function openPause(panel = 'menu') {
  if (tray.hidden || !usesLinePhysics() || busy || catchSaveFailed || !state) return;
  if (pause.open) return;
  endReelHold();
  pauseOpener = panel === 'gear' ? gearButton : document.activeElement;
  pauseRelease = acquireSuspension();
  pause.querySelector('#pause-day-consequence').textContent = mode === 'campaign' && campaignDayId
    ? `End day takes you to gear packing, then Day Recap. Leave outing ends this day and returns to the game title.${run?.committed ? ' Both release the fish and end the spent attempt.' : ''} End game keeps your saved day.`
    : 'Leave outing closes this run.';
  pause.querySelector('[data-pause-end]').hidden = mode !== 'campaign' || (!campaignDayId && state?.stage !== 'done');
  pause.querySelectorAll('[data-tutorial-hide]').forEach(button => {
    button.hidden = tutorial || (mode === 'practice' && button.dataset.action !== 'gear');
  });
  pause.querySelector('[data-action="change-fish"]').hidden = mode !== 'practice';
  pauseFromGear = panel === 'gear';
  pause.toggleAttribute('data-quick-gear', pauseFromGear);
  pause.querySelector('[data-pause-error]').textContent = '';
  showPausePanel(panel);
  pause.showModal();
  pause.querySelector('h2').focus({ preventScroll: true });
}

pause.addEventListener('close', () => {
  pauseGeneration++;
  pauseRelease?.();
  pauseRelease = undefined;
  if (mapGearReturn) {
    const reopen = mapGearReturn;
    mapGearReturn = undefined;
    pause.querySelector('[data-action="resume"]').textContent = 'Resume fishing';
    return reopen();
  }
  if (!tray.hidden) {
    render();
    (pauseOpener?.isConnected ? pauseOpener : exit).focus({ preventScroll: true });
  }
});
function returnToPauseMenu() {
  const parent = pausePanel;
  showPausePanel('menu');
  pause.querySelector(`[data-action="${parent}"]`)?.focus();
}
pause.addEventListener('cancel', event => {
  if (shopBusy || leavingOuting) { event.preventDefault(); return; }
  if (pausePanel === 'gear' && gearPane === 'details' && compactTackle.matches) { event.preventDefault(); returnToGearGrid(); return; }
  if (pausePanel !== 'menu' && !pauseFromGear) { event.preventDefault(); returnToPauseMenu(); }
});
let confirmedOutingAction = false;
pause.addEventListener('click', async event => {
  const confirmed = confirmedOutingAction;
  confirmedOutingAction = false;
  const control = event.target.closest('[data-action]');
  if (!control || shopBusy || leavingOuting) return;
  const current = ++pauseGeneration;
  const destination = control.dataset.action;
  if (!confirmed && mode === 'campaign' && campaignDayId && Object.hasOwn(outingConfirmations, destination)) {
    confirmOutingAction(destination);
    return;
  }
  if (destination === 'settings') void showSettings(control);
  if (destination === 'restore-lake') {
    // The SVG rig is already tracking this same outing beneath the canvas.
    campaignScene?.destroy();
    campaignScene = undefined;
    pause.close();
    return;
  }
  if (destination === 'resume') pause.close();
  if (destination === 'back') returnToPauseMenu();
  if (destination === 'change-fish' && mode === 'practice') {
    pause.close();
    return leave({ next: 'practice' });
  }
  if (destination === 'end-game') {
    const currentClock = clock;
    if (currentClock?.save) {
      leavingOuting = true;
      const written = await saveCampaignClock(outingElapsed());
      leavingOuting = false;
      if (!written) {
        pause.querySelector('[data-pause-error]').textContent = 'Couldn’t save the outing clock. Try End game again.';
        return;
      }
      currentClock.save = false;
    }
    pause.close();
    leave({ next: 'exit' });
    endGame();
    return;
  }
  if (destination === 'end-day' || destination === 'leave') {
    if (mode === 'practice' && practiceEntry) {
      pause.close();
      leave({ next: null });
      return returnFromPractice();
    }
    leavingOuting = true;
    const ended = mode !== 'campaign' || await finishCampaignDay();
    leavingOuting = false;
    if (ended) {
      pause.close();
      if (destination === 'end-day') {
        leave({ next: 'recap' });
        showCampaignRecap(profile);
      } else {
        leave({ next: tutorial || mode === 'practice' ? 'tutorial' : 'title' });
      }
    }
    else pause.querySelector('[data-pause-error]').textContent = 'A catch may be pending recovery. Reload to retry it before ending the day.';
  }
  if (destination === 'skills') void openCampaignSkills();
  if (destination === 'controls') showPausePanel('controls');
  if (destination === 'shop') void openShop();
  if (destination === 'your-lake') openOutingLake();
  if (destination === 'gear') {
    if (mode === 'practice') return showPausePanel('gear');
    let loaded;
    try { loaded = await loadProfile(); } catch { /* Gear offers a retry through Pause. */ }
    if (pause.open && current === pauseGeneration) {
      if (loaded) profile = loaded;
      gearPane = 'grid';
      showPausePanel('gear');
      if (!loaded) pause.querySelector('[data-gear-content]').textContent = 'Couldn’t read your gear. Return to Pause and try Gear again.';
    }
  }
});

function setShopBusy(value) {
  shopBusy = value;
  shop.querySelector('[data-shop-back]').disabled = value;
  shop.querySelector('[data-shop-resume]').disabled = value;
  shopPractice.disabled = value;
}

export async function openShop({ itemId, onClose, backLabel = 'Back', view, focusPractice = false } = {}) {
  // A pending catch must settle before a purchase can use its balance.
  if (!tray.hidden && (busy || catchSaveFailed || !usesLinePhysics())) return;
  if (shopBusy || shop.open) return;
  const current = ++shopGeneration;
  const returnToPause = Boolean(mapGearReturn) || (!tray.hidden && usesLinePhysics());
  shopPractice.hidden = Boolean(mapGearReturn);
  shopResumeRequested = false;
  shop.querySelector('[data-shop-resume]').hidden = !returnToPause || Boolean(onClose || mapGearReturn);
  const opener = document.activeElement;
  const parentScroll = pause.querySelector('[data-gear-content]').scrollTop;
  const parentItem = opener?.closest('[data-item]')?.dataset.item;
  shopReturn = onClose ?? (() => {
    if (returnToPause) {
      if (!pause.open) openPause();
      else if (pausePanel === 'gear') {
        renderGear();
        pause.querySelector('[data-gear-content]').scrollTop = parentScroll;
        const row = [...pause.querySelectorAll('[data-item]')].find(row => row.dataset.item === parentItem);
        (row?.querySelector('[data-view-shop], [data-shop-action]') ?? row)?.focus({ preventScroll: true });
      }
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    } else {
      showOutingPicker();
      picker.querySelector('[data-open-shop]').focus();
    }
  });
  shopRelease = acquireSuspension();
  if (picker.open) picker.close();
  shop.querySelector('[data-shop-back]').textContent = onClose ? backLabel : mapGearReturn ? 'Return to Gear' : returnToPause ? 'Back to Pause' : 'Back to outings';
  setShopBusy(true);
  shopBalance.textContent = '';
  shopList.replaceChildren();
  shopMessage.textContent = 'Opening the tackle shop…';
  shop.showModal();
  shop.scrollTop = 0;
  try {
    await clockWrite;
    const loaded = await loadProfile();
    if (current !== shopGeneration || !shop.open) return;
    profile = loaded;
    const targeted = shopCatalog.find(item => item.id === itemId);
    shopSelection = targeted?.id ?? 'stronger-line';
    shopPane = view?.pane ?? (targeted ? 'details' : 'grid');
    shopGridScroll = view?.scroll ?? 0;
    renderShop();
    shopMessage.textContent = returnToPause ? 'Hot dog can be equipped now. Other gear changes apply next outing.' : '';
    if (targeted && !focusPractice && shopPane === 'details') {
      shopList.querySelector('[data-item]')?.focus({ preventScroll: true });
    }
  } catch {
    if (current === shopGeneration) shopMessage.textContent = 'Couldn’t open your saved tackle. Close the shop and try again.';
  } finally {
    if (current === shopGeneration) {
      setShopBusy(false);
      if (focusPractice && shop.open) shopPractice.focus({ preventScroll: true });
    }
  }
}

shopPractice.addEventListener('click', () => {
  if (shopBusy) return;
  const dayId = !tray.hidden ? campaignDayId : undefined;
  const onClose = dayId ? () => showLakeMap(false, dayId, undefined, { focusShortcut: 'shop' }) : shopReturn;
  const backLabel = dayId ? 'Back to map' : shop.querySelector('[data-shop-back]').textContent;
  const itemId = shopSelection;
  const grid = shopList.querySelector('[data-shop-grid]');
  const view = { pane: shopPane, scroll: grid?.offsetHeight ? grid.scrollTop : shopGridScroll };
  practiceEntry = {
    backLabel: 'Back to shop',
    focus: () => shopPractice.focus({ preventScroll: true }),
    reopen: () => openShop({ itemId, onClose, backLabel, view, focusPractice: true }),
    close: () => {
      shopReturn = undefined;
      shop.close();
      if (pause.open) pause.close();
    },
  };
  showPickerPage('practice');
});

shop.addEventListener('close', () => {
  shopGeneration++;
  const returnTo = shopReturn;
  shopReturn = undefined;
  // Establish the parent hold before releasing this child.
  try { returnTo?.(); if (shopResumeRequested && pause.open) pause.close(); } finally {
    shopRelease?.();
    shopRelease = undefined;
  }
});
shop.addEventListener('cancel', event => {
  if (shopBusy) event.preventDefault();
});
shop.addEventListener('submit', event => { if (shopBusy) event.preventDefault(); });
shop.querySelector('[data-shop-resume]').addEventListener('click', () => { if (!shopBusy) { shopResumeRequested = true; shop.close(); } });

function offerHotDog() {
  const prompt = document.createElement('dialog');
  prompt.className = 'fishing-frame bait-offer';
  prompt.setAttribute('aria-labelledby', 'bait-question');
  prompt.setAttribute('aria-describedby', 'bait-swap');
  prompt.innerHTML = `<div>${tackleArt('hotdog')}<h2 id="bait-question">Equip Hot dog now?</h2>
    <p id="bait-swap">Hot dog replaces Minnow on your rod and tip-up. You can switch back for free.</p></div>
    <form method="dialog"><button value="equip" autofocus>Equip now</button><button value="later">Later</button></form>`;
  document.body.append(prompt);
  prompt.addEventListener('close', () => {
    prompt.remove();
    if (!shop.open || shopSelection !== 'live-minnow') return;
    const equip = shopList.querySelector('[data-shop-action="equip"]');
    if (prompt.returnValue === 'equip') equip?.click();
    else {
      shopMessage.textContent = 'Hot dog saved. Equip it anytime in Gear or the shop.';
      equip?.focus();
    }
  }, { once: true });
  prompt.showModal();
}

function syncRodBait() {
  if (!run?.campaign || tutorial || tray.hidden) return;
  const baits = (run.campaign.baits ?? []).filter(item => item.id !== 'live-minnow');
  if (hotDogEquipped(profile)) baits.push(shopItems.find(item => item.id === 'live-minnow'));
  run.campaign.baits = baits;
  if (mode === 'practice' && practiceLoadout) practiceLoadout = readPracticeLoadout(profile);
  render();
  positionLine();
}

async function changeShopItem(event) {
  const control = event.target.closest('[data-shop-action]');
  if (!control || shopBusy) return;
  const source = event.currentTarget;
  const current = shopGeneration;
  const id = control.closest('[data-item]').dataset.item;
  const type = control.dataset.shopAction;
  const item = shopCatalog.find(item => item.id === id);
  const saveEpoch = profile.saveEpoch ?? null;
  const command = item.category === 'ride' ? { type: `${type}-vehicle`, vehicleId: id, saveEpoch }
    : item.category === 'decor' ? { type: 'buy-decor', itemId: id, saveEpoch }
      : { type, id, revision: profile.revision };
  const message = source === shop ? shopMessage : pause.querySelector('[data-gear-message]');
  setShopBusy(true);
  message.textContent = 'Saving tackle…';
  source.querySelectorAll('[data-shop-action], [data-item-details], [data-view-shop], [data-shop-category], [data-shop-select], [data-shop-grid-back]')
    .forEach(button => { button.disabled = true; });
  try {
    const result = await applyProfile(command);
    if (source === shop && (current !== shopGeneration || !shop.open)) return;
    profile = result.profile;
    if (id === 'live-minnow' && ['equipped', 'unequipped'].includes(result.status)) syncRodBait();
    if (source === shop) renderShop(); else renderGear();
    const notices = {
      bought: `${item.name} ${item.category === 'license' && item.cost === 0 ? 'claimed' : 'purchased'}.`, unequipped: 'Minnow equipped.', equipped: id === 'live-minnow' ? 'Hot dog equipped.' : `${item.name} equipped for ${item.category === 'auger' ? 'your next new hole' : 'the next Campaign outing'}.`,
      'vehicle-bought': `${item.name} purchased.`, 'vehicle-equipped': `${item.name} is your default ride.`,
      'decor-bought': `${item.name} purchased. Place it in Fishing camp.`,
      stale: 'Your tackle changed in another tab. Check your updated gear and balance.',
      unaffordable: 'You need more coins for that purchase.', 'already-owned': 'You already own that item.',
      'already-equipped': 'That item is already equipped.',
    };
    (source === shop ? message : pause.querySelector('[data-gear-message]')).textContent = notices[result.status] ?? 'That change is unavailable.';
    const updated = [...source.querySelectorAll('[data-item]')].find(row => row.dataset.item === id);
    (updated?.querySelector('[data-shop-action]:not(:disabled)') ?? updated)?.focus({ preventScroll: true });
    if (source === shop && id === 'live-minnow' && result.status === 'bought') offerHotDog();
  } catch {
    if (source === shop) renderShop(); else renderGear();
    (source === shop ? shopMessage : pause.querySelector('[data-gear-message]')).textContent = 'Couldn’t save that change. Try again.';
    const row = [...source.querySelectorAll('[data-item]')].find(row => row.dataset.item === id);
    row?.querySelector('[data-shop-action]')?.focus({ preventScroll: true });
  } finally {
    setShopBusy(false);
  }
}
shop.addEventListener('click', changeShopItem);
pause.addEventListener('click', changeShopItem);
// Switching to the single-pane view can hide the tile that had keyboard focus.
for (const [dialog, grid, title] of [
  [shop, '[data-shop-grid]', '[data-selected-title]'],
  [pause, '[data-gear-grid]', '[data-gear-title]'],
]) {
  let previousFocus;
  dialog.addEventListener('focusin', event => { previousFocus = event.target; });
  compactTackle.addEventListener('change', () => {
    if (!dialog.open || !compactTackle.matches) return;
    const focused = dialog.contains(document.activeElement) ? document.activeElement
      : document.activeElement === document.body ? previousFocus : undefined;
    const panel = focused?.closest(grid);
    const nextTitle = dialog.querySelector(title);
    if (panel && !panel.getClientRects().length && nextTitle?.getClientRects().length) nextTitle.focus();
  });
}


function openDetails(id, opener) {
  if (shopBusy || itemDetails.open) return;
  const item = shopItems.find(item => item.id === id);
  if (!item) return;
  detailsOpener = opener;
  itemDetails.querySelector('h2').textContent = item.name;
  itemDetails.querySelector('[data-item-description]').innerHTML = `${itemArt(item)}<p>${item.effect}</p><p>${profile.owned.includes(id) ? id === 'live-minnow' ? (hotDogEquipped(profile) ? 'Equipped.' : 'Owned.') : profile.equipped[item.category] === id ? item.category === 'auger' ? 'Equipped for your next new hole.' : 'Equipped for the next Campaign outing.' : 'Owned.' : `Price: ${coins(item.cost)}.`}</p>`;
  itemDetails.showModal();
}
itemDetails.addEventListener('close', () => detailsOpener?.focus({ preventScroll: true }));
for (const surface of [shop, pause]) {
  surface.addEventListener('click', event => {
    const detail = event.target.closest('[data-item-details]');
    if (detail) openDetails(detail.dataset.itemDetails, detail);
    const view = event.target.closest('[data-view-shop]');
    if (view) void openShop({ itemId: view.dataset.viewShop });
    const category = event.target.closest('[data-shop-category]');
    if (category) {
      shopPane = 'grid'; shop.dataset.pane = 'grid';
      const heading = shopList.querySelector(`#shop-${category.dataset.shopCategory}`);
      heading.scrollIntoView({ block: 'start' }); heading.focus({ preventScroll: true });
    }
  });
  let gesture;
  let suppressClick = false;
  surface.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  const cancelPress = () => { clearTimeout(detailsPress); detailsPress = undefined; };
  surface.addEventListener('pointerdown', event => {
    cancelPress();
    suppressClick = false;
    const row = event.target.closest('[data-item]');
    gesture = { x: event.clientX, y: event.clientY };
    if (row && event.pointerType !== 'mouse' && !event.target.closest('button')) {
      detailsPress = setTimeout(() => { openDetails(row.dataset.item, row); gesture = undefined; }, 500);
    }
  });
  surface.addEventListener('pointermove', event => {
    if (gesture && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) { cancelPress(); suppressClick = true; }
  });
  surface.addEventListener('pointerup', () => { cancelPress(); gesture = undefined; });
  surface.addEventListener('pointercancel', () => { cancelPress(); gesture = undefined; });
  surface.addEventListener('pointerleave', cancelPress);
}

async function api(action, data = {}, auth = token) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: JSON.stringify({ action, ...data }), signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw Error('Ranking connection interrupted.');
  return response.json();
}

function positionLine() {
  const scene = scenes[state?.fish?.depth ?? state?.index];
  if (!scene || !state.fish) {
    bobber.hidden = true;
    return;
  }
  const water = lake.getBoundingClientRect();
  const encounter = scene.getBoundingClientRect();
  const hole = iceCeiling.getBoundingClientRect();
  bobber.style.setProperty('--line-start', `${hole.top - water.top + hole.height * 20 / 110}px`);
  bobber.style.setProperty('--line-depth', `${encounter.top - water.top + encounter.height * .44}px`);
}

function searchEye(hole) {
  const water = lake.getBoundingClientRect();
  const top = Math.max(window.visualViewport?.offsetTop ?? 0, water.top);
  const bottom = Math.min(tray.getBoundingClientRect().top, water.bottom);
  return { x: hole.left + hole.width * .62, y: Math.max(water.top + 35, top + (bottom - top) * .52) };
}

const minimumHookDepth = 11;

function cameraCenter() {
  const { offsetLeft = 0, offsetTop = 0, width = innerWidth } = window.visualViewport ?? {};
  const x = offsetLeft + width / 2;
  let top = offsetTop;
  let bottom = tray.getBoundingClientRect().top;
  const location = tray.querySelector('.fishing-location');
  if (getComputedStyle(location).getPropertyValue('--large-text-reflow').trim() === '1') {
    for (const element of tray.querySelectorAll('.fishing-hud > :not([hidden])')) {
      const rect = element.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right) top = Math.max(top, rect.bottom);
    }
    const dialogue = tray.querySelector('.fishing-dialogue').getBoundingClientRect();
    if (x >= dialogue.left && x <= dialogue.right) bottom = Math.min(bottom, dialogue.top);
  }
  return { x, y: (top + Math.max(top, bottom)) / 2 };
}

// Mouth coordinates in each fish's SVG viewBox, relative to the drawn image.
const fishMouths = {
  perch: [16 / 172, 37 / 66], 'rock-bass': [8 / 160, 53 / 92], walleye: [14 / 172, 39 / 66],
  pike: [7 / 230, 42 / 72], smallmouth: [8 / 172, 48 / 80], muskie: [7 / 245, 42 / 72],
};
function mouthOffset(id, right) {
  const [x, y] = fishMouths[id];
  return [right ? 1 - x : x, y];
}

function iceHole(hole = iceCeiling.getBoundingClientRect()) {
  return { x: hole.left + hole.width * .62, y: hole.top + hole.height * 20 / 110 };
}

const hookedGesture = phase => phase === 'reel' || phase === 'lift';

function lineGesturePhase() {
  if (mode !== 'campaign' || tray.hidden || outingTime.suspended || dialogOpen() || failed || tipOccupiesHole()) return;
  if (state?.stage === 'seek' && (state.hole ? !quietHole() : fishInView())) return 'jig';
  if (state?.stage === 'bite') return 'hook';
  if (state?.stage === 'fight') return state.fight?.pullUp ? 'lift' : 'reel';
}

function clearLineGestureMarker() {
  if (!lineGestureMarker.hidden) lineGestureMarker.hidden = true;
  if (lake.dataset.lineGesture) delete lake.dataset.lineGesture;
}

function positionFightGuide(water, phase, viewportLeft, viewportTop, bottom) {
  const fish = target?.getBoundingClientRect();
  if (!fish) return clearLineGestureMarker();
  const fishGap = 12;
  const right = fish.left - fishGap;
  const width = Math.min(110, right - viewportLeft - 6);
  if (width < 48) return clearLineGestureMarker();

  const { tension, lineStrength, tight } = state.fight;
  const { low, high } = lineBalanceLimits;
  const readout = tight ? 'Tight' : tension < low ? 'Slack' : 'Balanced';
  fightGuide.dataset.balance = readout.toLowerCase();
  if (fightBalanceState.textContent !== readout) fightBalanceState.textContent = readout;
  fightBalance.style.setProperty('--balance-low', `${low / lineStrength * 100}%`);
  fightBalance.style.setProperty('--balance-high', `${high / lineStrength * 100}%`);
  fightBalance.style.setProperty('--balance-load', `${Math.min(1, tension / lineStrength) * 100}%`);
  fightBalance.setAttribute('aria-valuemax', lineStrength);
  fightBalance.setAttribute('aria-valuenow', tension);
  fightBalance.setAttribute('aria-valuetext', `${tension} of ${lineStrength} pounds. ${readout}.`);
  const input = touchInput ? 'Swipe' : 'Scroll';
  lineGestureUp.hidden = tight;
  lineGestureDown.hidden = !tight;
  const direction = tight ? lineGestureDown : lineGestureUp;
  const label = tight ? `↓ ${input} down` : `↑ ${input} up`;
  const caption = phase === 'lift' ? 'Pull up' : 'Reel in';
  if (direction.firstElementChild.textContent !== label) direction.firstElementChild.textContent = label;
  if (!tight && direction.lastElementChild.textContent !== caption) direction.lastElementChild.textContent = caption;

  lineGestureMarker.style.setProperty('--fight-guide-width', `${width}px`);
  const halfHeight = lineGestureMarker.offsetHeight / 2;
  const center = fish.top + fish.height / 2;
  const y = Math.max(viewportTop + halfHeight + 4, Math.min(center, bottom - halfHeight - 4));
  lineGestureMarker.style.left = `${right - water.left}px`;
  lineGestureMarker.style.top = `${y - water.top}px`;
}

function hookTargetDiameter() {
  if (tutorial) return 68;
  if (lure !== 'jig') return 44;
  return (run.campaign.hook?.targetDiameter ?? 44) + (run.campaign.aimBonus ?? 0);
}

function biteDrift(elapsed) {
  if (reducedMotion()) return 0;
  const amplitude = Math.min(tutorial ? 38 : 90, campaignViewport.clientWidth * (tutorial ? .13 : .24));
  return amplitude * Math.sin(elapsed / (tutorial ? 380 : 245));
}

function positionLineGestureMarker(water, x, y) {
  if (anglerOuting()) return clearLineGestureMarker();
  const phase = lineGesturePhase();
  if (!phase) return clearLineGestureMarker();
  if (lake.dataset.lineGesture !== phase) lake.dataset.lineGesture = phase;
  const elapsed = phase === 'hook' ? outingTime.dateNow() - biteAt : 0;
  const waiting = phase === 'hook' && elapsed < state.window.from;
  const missedWindow = phase === 'hook' && elapsed > state.window.until;
  const fighting = hookedGesture(phase);
  const diameter = phase === 'hook' ? hookTargetDiameter() : 52;
  lineGestureMarker.style.setProperty('--lure-target-size', `${diameter}px`);
  lureAction.classList.toggle('is-gold', phase === 'hook' && !waiting && !missedWindow);
  const label = phase === 'jig' ? 'Jig lure' : missedWindow ? 'Try again' : 'Set hook';
  if (lureAction.getAttribute('aria-label') !== label) lureAction.setAttribute('aria-label', label);
  if (lureAction.getAttribute('aria-disabled') !== String(waiting)) lureAction.setAttribute('aria-disabled', String(waiting));
  lureAction.hidden = audioTutorial() || fighting;
  fightGuide.hidden = !fighting;
  lineGestureMarker.hidden = false;
  const { offsetLeft = 0, offsetTop = 0, width = innerWidth } = window.visualViewport ?? {};
  const bottom = Math.min(water.bottom, tray.getBoundingClientRect().top);
  if (fighting) return positionFightGuide(water, phase, offsetLeft, offsetTop, bottom);
  const left = Math.max(water.left, offsetLeft);
  const right = Math.min(water.right, offsetLeft + width);
  const top = Math.max(water.top, offsetTop);
  // Keep the whole target reachable even when the rig is at the ice hole or the screen edge.
  const radius = diameter / 2;
  const markerX = Math.max(left + radius, Math.min(water.left + x, right - radius));
  const markerY = Math.max(top + radius, Math.min(water.top + y, bottom - radius));
  lineGestureMarker.style.left = `${markerX - water.left}px`;
  lineGestureMarker.style.top = `${markerY - water.top}px`;
}

// The line and swimmers use the same unscaled coordinates inside the lake.
function searchRig(water, hole, start = iceHole(hole)) {
  const elapsed = (outingTime.now() - jigAt) / (anglerOuting() ? 280 : 340);
  const bounce = elapsed < 1 ? anglerOuting()
    ? (reducedMotion() ? 12 : 23) * Math.sin(Math.PI * elapsed ** .56)
    : 12 * Math.sin(Math.PI * elapsed) : 0;
  if (usesLinePhysics()) {
    const iceDepth = start.y - water.top;
    depthPosition ??= anglerOuting() ? minimumHookDepth : Math.max(minimumHookDepth, cameraCenter().y - iceDepth);
    return { x: start.x - water.left, y: iceDepth + Math.max(7, depthPosition - bounce) };
  }
  const end = searchEye(hole);
  return { x: end.x - water.left, y: Math.max(start.y + 7, end.y - bounce) - water.top };
}

function campaignLineCue() {
  const tug = state?.stage === 'fight';
  const at = tug ? state.fight?.hookedAt : state?.stage === 'bite' ? biteAt : undefined;
  if (!state?.hole || at === undefined) return {};
  const age = outingTime.dateNow() - at;
  const reduced = reducedMotion();
  const duration = tug ? 310 : 470;
  const progress = Math.max(0, Math.min(1, age / duration));
  const kind = age < (reduced && !tug ? state.window.from : duration) ? tug ? 'hook' : 'bite' : undefined;
  return { kind, progress, reduced, offset: reduced || !kind ? 0 : Math.sin(Math.PI * progress) * (tug ? 15 : 6) };
}

function paintLineCue({ kind, progress, reduced }) {
  if (kind) line.dataset.lineCue = kind;
  else if (line.dataset.lineCue) delete line.dataset.lineCue;
  biteRipple.toggleAttribute('hidden', !kind);
  biteFlash.toggleAttribute('hidden', !kind);
  if (!kind) return;
  biteRipple.setAttribute('r', reduced ? 15 : 7 + progress * (kind === 'hook' ? 26 : 21));
  biteRipple.style.opacity = reduced ? 1 : 1 - progress * .95;
  biteFlash.setAttribute('r', kind === 'hook' ? 6 : 4.8);
}

function kickLine(kind, effort) {
  if (reducedMotion()) return;
  const now = outingTime.now();
  const strength = lineEffort(effort);
  if (lineKick?.kind === kind && now - lineKick.at < 100) {
    lineKick.strength = Math.max(lineKick.strength, strength);
    return;
  }
  lineKick = { kind, strength, at: now };
}

function lineShape(x0, y0, x, y, slack, fight) {
  const controlX = x0 + slack;
  const controlY = y0 + (y - y0) * .72;
  line.toggleAttribute('data-line-tight', mode === 'campaign' && fight?.tight === true);
  const age = lineKick ? outingTime.now() - lineKick.at : 240;
  if (age >= 240 || reducedMotion() || !['seek', 'fight'].includes(state.stage)) {
    lineKick = undefined;
    delete line.dataset.linePull;
    return `M${x0} ${y0} Q${controlX} ${controlY} ${x} ${y}`;
  }
  const { kind, strength } = lineKick;
  line.dataset.linePull = kind;
  const bend = { reel: -32, loosen: 55, surge: -46 }[kind] * strength * (1 - age / 240) ** 2;
  // Split the line near the hook so the flick stays visible at any depth.
  const t = Math.max(.5, 1 - 115 / Math.max(115, y - y0));
  const ax = x0 + (controlX - x0) * t;
  const ay = y0 + (controlY - y0) * t;
  const bx = controlX + (x - controlX) * t;
  const by = controlY + (y - controlY) * t;
  const joinX = ax + (bx - ax) * t;
  const joinY = ay + (by - ay) * t;
  return `M${x0} ${y0} Q${ax} ${ay} ${joinX} ${joinY} Q${bx + bend} ${by} ${x} ${y}`;
}

function drawFishingLine(eye, slack = 0, fight, search, water = lake.getBoundingClientRect(), cue = {}) {
  const visible = !tray.hidden && usesLinePhysics() && state && !failed && !state.snap
    && !['landed', 'done'].includes(state.stage);
  line.toggleAttribute('hidden', !visible);
  if (!visible) {
    iceCampView.rig(null);
    lineKick = undefined;
    delete line.dataset.linePull;
    paintLineCue({});
    campaignScene?.draw(null);
    return clearLineGestureMarker();
  }

  const hole = iceCeiling.getBoundingClientRect();
  const start = iceHole(hole);
  const x0 = start.x - water.left;
  const y0 = start.y - water.top;
  const { x, y } = eye ? { x: eye.x - water.left, y: eye.y - water.top } : search ?? searchRig(water, hole, start);
  if (usesLinePhysics()) {
    if (eye) depthPosition = Math.max(minimumHookDepth, y - y0);
    const center = cameraCenter();
    const lead = state.stage === 'seek' && !anglerOuting() ? cameraLag : 0;
    lake.style.setProperty('--camera-x', `${center.x - campaignViewport.offsetLeft - x + (!anglerOuting() && state.stage === 'bite' && campaignBiteAnchor ? biteDrift(outingTime.dateNow() - biteAt) : 0)}px`);
    lake.style.setProperty('--camera-y', `${center.y + lead - campaignViewport.offsetTop - y}px`);
    water = lake.getBoundingClientRect();
  }
  // Register the painted opening with the rig after the camera has moved.
  scenery.style.setProperty('--rim-x', `${water.left + x0}px`);
  scenery.style.setProperty('--rim-y', `${water.top + y0}px`);
  scenery.style.setProperty('--tray-height', `${tray.offsetHeight}px`);
  const facingRight = Boolean(fight && (anglerOuting()
    ? Number(target.style.getPropertyValue('--fight-facing')) < 0
    : target.hasAttribute('data-facing-right')));
  const rig = paintRig(lure, tutorial ? undefined : run?.campaign, Boolean(fight), facingRight);
  iceCampView.rig(rig.style, Boolean(fight?.tight));
  const lineEye = { x: x + rig.x, y: y + rig.y };
  linePath.setAttribute('d', lineShape(x0, y0, lineEye.x, lineEye.y, slack, fight));
  if (campaignScene) {
    const viewport = campaignViewport.getBoundingClientRect();
    campaignScene.draw({
      start: { x: x0, y: y0 }, eye: lineEye, style: rig.style,
      scrollX: viewport.left - water.left, scrollY: viewport.top - water.top,
      bend: fight ? 0 : slack, linePull: Boolean(fight?.tight || line.dataset.linePull),
      ready: state.stage === 'bite' && outingTime.dateNow() - biteAt >= state.window.from,
    });
  }
  lineRig.setAttribute('transform', `translate(${x} ${y})`);
  paintLineCue(cue);
  positionLineGestureMarker(water, x, y);
  const showHint = !usesLinePhysics() && fight && !fight.pullUp && eye.y >= 25 && eye.y < tray.getBoundingClientRect().top;
  lineCallout.toggleAttribute('hidden', !showHint);
  if (showHint) {
    lineCallout.setAttribute('transform', `translate(${x} ${y})`);
    const hint = fight.tight ? 'Loosen' : 'Reel up';
    const label = lineCallout.querySelector('text');
    if (label.textContent !== hint) label.textContent = hint;
  }
}

function positionFishingLine(search, water = lake.getBoundingClientRect()) {
  const stage = state?.stage;
  const attached = usesLinePhysics() && target && ['bite', 'fight', 'landed'].includes(stage);
  const fight = attached && state.fight;
  const cue = anglerOuting() && stage === 'fight' ? {} : campaignLineCue();
  let eye, curve = 0;
  if (attached) {
    const hole = iceHole();
    const scene = target.parentElement.getBoundingClientRect();
    const fish = target.getBoundingClientRect();
    let [mouthX, mouthY] = mouthOffset(state.fish.id, target.hasAttribute('data-facing-right'));
    if (anglerOuting() && fight) {
      const facing = fight.facing ?? (fight.x < 0 ? 1 : -1);
      target.style.setProperty('--fight-facing', facing);
      mouthX = .5 + (fishMouths[state.fish.id][0] - .5) * facing;
    }
    const biteBand = campaignBiteAnchor ? scenes[state.fish.depth].getBoundingClientRect() : scene;
    const biteY = biteBand.top + biteBand.height * (campaignBiteAnchor?.depth ?? biteDepth);
    let { remaining = 0, x: pullX = 0, y: pullY = 0 } = fight || {};
    if (fight && reelMotion) {
      const progress = Math.min(1, (outingTime.now() - reelMotion.at) / 200);
      const weight = (1 - progress) ** 2;
      remaining += (reelMotion.from.remaining - remaining) * weight;
      pullX += (reelMotion.from.x - pullX) * weight;
      pullY += (reelMotion.from.y - pullY) * weight;
      if (!weight) reelMotion = undefined;
    }
    const depth = fight ? remaining / fight.startDepth : 1;
    const lineX = hole.x + pullX * Math.min(82, innerWidth * .10);
    const closing = fight ? Math.max(0, 1 - (outingTime.dateNow() - fight.hookedAt) / 380) : 1;
    const drift = !anglerOuting() && (stage === 'bite' || fight) ? biteDrift((fight?.hookedAt ?? outingTime.dateNow()) - biteAt) : 0;
    const x = campaignBiteAnchor ? lineX + (water.left + water.width * campaignBiteAnchor.x - hole.x + drift) * closing : lineX;
    const y = stage === 'landed'
      ? Math.max(hole.y + 12, water.top + fish.height * mouthY + 8)
      : hole.y + (biteY - hole.y) * depth + pullY * 16 - (anglerOuting() ? 0 : cue.offset ?? 0);
    target.style.setProperty('--bite-x', `${x - scene.left + fish.width * (.5 - mouthX)}px`);
    target.style.setProperty('--bite-y', `${y - scene.top + fish.height * (.5 - mouthY)}px`);
    if (fight) target.classList.add('is-hooked');
    const positioned = target.getBoundingClientRect();
    eye = { x: positioned.left + positioned.width * mouthX, y: positioned.top + positioned.height * mouthY };
    if (fight && !fight.pullUp) {
      const loadRatio = Math.min(1, fight.tension / fight.lineStrength);
      const slackScale = mode === 'campaign' ? 16 : 7;
      curve = Math.min(54, fight.slack * slackScale + (1 - loadRatio) * 14);
    }
  }
  drawFishingLine(eye, curve, fight || undefined, search, water, cue);
}

function fightCue(fight) {
  if (tutorial && !audioTutorial()) {
    if (fight.outcome === 'hold') return 'Hold. The perch resisted that pull. Reel again.';
    if (fight.outcome === 'slip') return 'Slip. The perch took line. Reel again.';
    return touchInput ? 'Keep tapping to reel. The perch dives when you stop.'
      : 'Keep clicking or pressing R to reel. The perch dives when you stop.';
  }
  if (anglerOuting()) {
    if (canHoldReel()) return touchInput ? 'Hold to reel.' : 'Hold the mouse or R to reel.';
    return touchInput ? 'Tap to reel. Pause and the fish dives.' : 'Click or press R repeatedly to reel. Pause and the fish dives.';
  }
  if (audioTutorial()) {
    const advice = tensionText[tensionState(fight)];
    return state.reaction === 'snapped' ? `Line snapped. Try again. ${advice}` : advice;
  }
  if (fight.tight) return 'Hey, the line’s tight, loosen it up a bit!';
  return fight.pullUp ? 'You’re at the hole. Pull it up!' : 'Reel it up toward the hole.';
}

function setAction(actionIcon, label) {
  if (action.lastElementChild?.textContent !== label) {
    action.innerHTML = `${icon(actionIcon)}<span>${label}</span>`;
  }
}

function renderLineLoad() {
  const anglerFight = anglerOuting() && state?.fight;
  anglerMeter.hidden = !anglerFight;
  if (anglerFight) {
    const { feedback, lineMotion, lastTap, remaining } = anglerFight;
    const lineOut = remaining / campaignMaxPayout(anglerFight);
    const percent = Math.round(lineOut * 100);
    const caption = feedback === 'slip' ? 'Slipped'
      : feedback === 'hold' ? 'Held'
      : lineMotion === 'out' ? 'Fish taking line'
      : lineMotion === 'in' ? 'Line coming in'
      : lastTap === null ? 'Fish hooked' : 'Line steady';
    anglerMeter.dataset.outcome = feedback;
    if (anglerMeterCaption.textContent !== caption) anglerMeterCaption.textContent = caption;
    anglerMeter.style.setProperty('--reel-meter', lineOut);
    anglerMeter.setAttribute('aria-valuenow', percent);
    anglerMeter.setAttribute('aria-valuetext', `${caption}. ${percent}% line out`);
  }
  const load = state?.fight?.tension ?? state?.snap?.tension ?? 0;
  meter.max = state?.lineStrength ?? 8;
  meter.high = lineBalanceLimits.high;
  meter.value = load;
  const reading = `${load} / ${meter.max} lb`;
  if (pullsText.textContent !== reading) pullsText.textContent = reading;
}

function animateLineFight() {
  if (tray.hidden || outingTime.suspended || !usesLinePhysics() || state?.stage !== 'fight') return;
  const previous = state.fight;
  const advanced = advanceLineFight(run, outingTime.dateNow());
  if (advanced) {
    state = publicRun(run);
    if (!state.fight) {
      if (anglerOuting() && state.stage === 'landed') {
        if (tutorial) {
          finishTutorialLanding();
          render();
          action.focus({ preventScroll: true });
        } else void persistLanding();
        return;
      }
      const focused = document.activeElement;
      swimAway();
      render();
      if (tutorial || focused === loosen) action.focus({ preventScroll: true });
      return;
    }
    const { fight } = state;
    hearFight(fight);
    const takingUpSlack = previous.tension < 1.5 && fight.tension >= 1.5;
    if (!anglerOuting() && mode === 'campaign' && takingUpSlack && fight.y > previous.y && !lineKick) {
      kickLine('surge', .7 + fight.pull / 4);
    }
    renderLineLoad();
    setStatus(fightCue(fight));
    const manualLift = !anglerOuting() && fight.pullUp;
    setAction(manualLift ? 'lift' : 'reel', manualLift ? 'Pull up' : 'Reel');
    action.classList.toggle('fishing-action-quiet', fight.tight);
    loosen.classList.toggle('fishing-recommended', fight.tight);
  }
  if (advanced || reelMotion || lineKick) positionFishingLine();
  fightFrame = outingTime.frame(animateLineFight);
}

function jigFishingLine() {
  outingTime.cancel(rigFrame);
  if (reducedMotion() && !anglerOuting()) return;
  jigAt = outingTime.now();
  if (state?.hole) return; // The swim frame also draws the jig in Campaign.
  const animate = () => {
    positionFishingLine();
    if (outingTime.now() - jigAt < 340) rigFrame = outingTime.frame(animate);
  };
  rigFrame = outingTime.frame(animate);
}

function fishToLure() {
  const eye = searchEye(iceCeiling.getBoundingClientRect());
  const scene = target.parentElement.getBoundingClientRect();
  biteDepth = (eye.y - scene.top) / scene.height;
}

function tensionState(fight) {
  return fight.tight ? 'tight' : fight.pullUp ? 'lift' :
    fight.tension < lineBalanceLimits.low ? 'slack' : 'balanced';
}

const tensionText = {
  tight: 'Line tight. Loosen.', lift: 'At the hole. Pull up.',
  slack: 'Line slack. Reel in.', balanced: 'Line balanced. Reel.',
};

function hearFight(fight) {
  if (!audioTutorial() || !fight) return;
  const tension = tensionState(fight);
  const snapped = state.reaction === 'snapped';
  if (snapped && !lastSnap) tutorialAudio.play('snap');
  else if (tension !== lastTension) tutorialAudio.play(tension);
  lastSnap = snapped;
  lastTension = tension;
}

function updateTutorialAnnouncements() {
  const sounding = audioTutorial() && audioSettings.sound && tutorialAudio.ready();
  const announcement = sounding && ['bite', 'fight'].includes(state?.stage) ? 'off' : 'polite';
  if (status.getAttribute('aria-live') !== announcement) status.setAttribute('aria-live', announcement);
}

let dialoguePages = [];
let dialoguePage = 0;
let dialogueMessage = '';
let dialogueWidth = 0;
const dialogueMeasure = document.createElement('canvas').getContext('2d');

function paginateDialogue() {
  const width = words.clientWidth;
  if (!width) return;
  dialogueWidth = width;
  const style = getComputedStyle(words);
  dialogueMeasure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  dialoguePages = [];
  let page = [], line = '', lines = 1;
  for (const word of dialogueMessage.trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    const wraps = dialogueMeasure.measureText(candidate).width > width - 2;
    if (page.length === 15 || (wraps && lines === 4)) {
      dialoguePages.push(page.join(' '));
      page = [];
      lines = 1;
      line = word;
    } else if (wraps) {
      lines++;
      line = word;
    } else line = candidate;
    page.push(word);
  }
  if (page.length) dialoguePages.push(page.join(' '));
  dialoguePage = Math.min(dialoguePage, Math.max(0, dialoguePages.length - 1));
  showDialoguePage();
}

function showDialoguePage() {
  words.textContent = dialoguePages[dialoguePage] ?? '';
  speechMore.hidden = dialoguePage >= dialoguePages.length - 1;
  if (speechMore.hidden && document.activeElement === speechMore) {
    status.tabIndex = -1;
    status.focus({ preventScroll: true });
  }
}

speechMore.addEventListener('click', () => { dialoguePage++; showDialoguePage(); });
new ResizeObserver(() => {
  if (words.clientWidth && words.clientWidth !== dialogueWidth) paginateDialogue();
}).observe(words);
document.fonts.ready.then(paginateDialogue);

function setStatus(message, detail = '') {
  const text = detail ? `${message} ${detail}` : message;
  if (dialogueMessage === text) return;
  dialogueMessage = text;
  dialoguePage = 0;
  paginateDialogue();
}

function renderDialogue(linePhysics) {
  portrait.hidden = speaker.hidden = !linePhysics;
  if (linePhysics) status.setAttribute('aria-label', 'Bryan');
  else status.removeAttribute('aria-label');
  if (linePhysics) {
    const name = state?.stage === 'landed' ? 'walleye-portrait'
      : state?.reaction === 'timer' ? 'headshot'
        : ['slipped-hook', 'wrong-lure', 'spooked', 'snapped', 'escaped'].includes(state?.reaction) ? 'leaning-in'
          : 'front-facing';
    const img = portrait.firstElementChild;
    if (img.dataset.portrait !== name) {
      img.dataset.portrait = name;
      img.src = `./assets/branding/bryan-${name}.webp`;
    }
  }
  const outcome = linePhysics && ['landed', 'missed', 'done'].includes(state?.stage);
  const dialogueAction = outcome;
  const host = dialogueAction ? outcomeActions : actionRack;
  const moving = action.parentElement !== host;
  const restoreFocus = moving && document.activeElement === action;
  if (moving) {
    if (dialogueAction) host.prepend(action);
    else host.prepend(action);
  }
  let shopTip = outcomeActions.querySelector('[data-snap-shop]');
  const recommendation = mode === 'campaign' && state?.snap && shopItems.filter(item => item.category === 'line' && item.strength >= state.snap.tension && item.strength > state.snap.lineStrength).sort((a, b) => a.strength - b.strength)[0];
  if (recommendation && !shopTip) {
    shopTip = document.createElement('button');
    shopTip.type = 'button';
    shopTip.dataset.snapShop = '';
    shopTip.addEventListener('click', () => void openShop({ itemId: shopTip.dataset.itemId }));
    outcomeActions.append(shopTip);
  }
  if (shopTip) {
    shopTip.hidden = !recommendation;
    if (recommendation) { shopTip.dataset.itemId = recommendation.id; shopTip.textContent = `See ${recommendation.name.toLowerCase()}`; }
  }
  tackleRack.hidden = outcome;
  actionRack.hidden = false;
  action.hidden = false;
  if (restoreFocus) focusPrimaryControl();
}

function focusPrimaryControl() {
  const control = action.hidden ? (reelUp.hidden ? slots.find(slot => slot.dataset.lure === lure) : reelUp) : action;
  control?.focus({ preventScroll: true });
}

function stopDepthMotion() {
  outingTime.cancel(depthFrame);
  depthFrame = depthVelocity = undefined;
}

function grabCampaignDepth(depth) {
  if (tipOccupiesHole()) return;
  const water = lake.getBoundingClientRect();
  const iceDepth = iceHole().y - water.top;
  const max = water.height - iceDepth - (campaignViewport.clientHeight - cameraCenter().y);
  depthPosition = Math.max(minimumHookDepth, Math.min(max, depth));
  cameraLag = 0;
  jigAt = -Infinity;
  updateSearch();
}

function coastCampaignDepth(now) {
  const elapsed = Math.min(32, Math.max(0, now - depthAt));
  depthAt = now;
  const friction = Math.exp(-elapsed / 160);
  const lastDepth = depthPosition;
  grabCampaignDepth(lastDepth + depthVelocity * .16 * (1 - friction));
  depthVelocity *= friction;
  if (Math.abs(depthVelocity) < 8 || (elapsed && depthPosition === lastDepth)) stopDepthMotion();
  else depthFrame = outingTime.frame(coastCampaignDepth);
}

function resetDepth() {
  stopDepthMotion();
  depthPosition = reelMotion = lineKick = undefined;
  cameraLag = 0;
  if (!usesLinePhysics()) window.scrollTo({ top: 0, behavior: 'instant' });
}

function rigSubmerged() {
  return anglerOuting() && depthPosition > minimumHookDepth;
}

function renderTackleControls() {
  const seeking = state?.stage === 'seek';
  const submerged = rigSubmerged();
  if (seeking && anglerOuting() && !quietHole()) setAction(...jigAction(submerged));
  const blocked = busy || !seeking || tipOccupiesHole();
  const returned = seeking && !submerged && document.activeElement === reelUp;
  for (const slot of slots) slot.disabled = blocked || (submerged && mode !== 'practice');
  reelUp.hidden = audioTutorial() || !seeking || !submerged;
  reelUp.disabled = blocked;
  if (returned) slots.find(slot => slot.dataset.lure === lure)?.focus({ preventScroll: true });
}

function advanceDepth(now) {
  const elapsed = Math.min(32, Math.max(0, now - depthAt));
  depthAt = now;
  const remaining = depthGoal - depthPosition;
  const step = remaining * (1 - Math.exp(-elapsed / 115));
  const travel = Math.abs(remaining) < 1 ? remaining : Math.max(-elapsed * .82, Math.min(elapsed * .82, step));
  depthPosition += travel;
  // Let the hook lead the descent briefly, then bring it back to center.
  const damping = now < cameraPanAt ? 1 : Math.exp(-elapsed / 90);
  const maxLead = Math.min(36, cameraCenter().y * .22);
  cameraLag = reducedMotion() ? 0 : Math.max(0, Math.min(maxLead, (cameraLag + travel) * damping));
  if (Math.abs(depthGoal - depthPosition) < 1 && cameraLag < .5) {
    depthPosition = depthGoal;
    cameraLag = 0;
    stopDepthMotion();
  } else {
    depthFrame = outingTime.frame(advanceDepth);
  }
  updateSearch();
}

function nudgeDepth(delta) {
  if (state?.stage !== 'seek' || depthPosition === undefined || tipOccupiesHole()) return;
  const water = lake.getBoundingClientRect();
  const iceDepth = iceHole().y - water.top;
  const max = water.height - iceDepth - (campaignViewport.clientHeight - cameraCenter().y);
  if (depthVelocity !== undefined) stopDepthMotion();
  const previous = depthFrame ? depthGoal : depthPosition;
  const top = previous + delta;
  depthGoal = Math.max(minimumHookDepth, Math.min(max, top));
  if (Math.abs(depthGoal - previous) >= 1 && delta) kickLine(delta > 0 ? 'loosen' : 'reel', Math.abs(delta) / 65);
  if (depthFrame) return;
  if (Math.abs(depthGoal - depthPosition) < 1 && !cameraLag) return;
  depthAt = outingTime.now();
  cameraPanAt = depthAt + (depthGoal > depthPosition && !cameraLag ? 40 : 0);
  depthFrame = outingTime.frame(advanceDepth);
}

function reducedMotion() {
  return document.body.hasAttribute('data-reduced') || reduceFishingMotion.matches;
}

function stopCountdown() {
  outingTime.cancel(countdownTimer);
  rankedSeekUntil = rankedServerSeekUntil = undefined;
  countdown.hidden = true;
}

function updateCountdown() {
  const deadline = token ? rankedSeekUntil : state?.seekUntil;
  if (tray.hidden || failed || state?.stage !== 'seek' || !Number.isFinite(deadline)) {
    countdown.hidden = true;
    return;
  }
  const remaining = deadline - (token ? outingTime.now() : outingTime.dateNow());
  const effective = mode === 'campaign' && !tutorial && Number.isFinite(run?.expires)
    ? Math.min(remaining, run.expires - outingTime.dateNow()) : remaining;
  countdown.hidden = false;
  countdown.textContent = `${outingTime.now() < attemptNoticeUntil ? '1 attempt used · ' : ''}Search ends in ${Math.max(0, Math.ceil(effective / 1000))}s`;
  if (remaining <= 0) {
    if (!busy) void perform('expire');
  } else {
    countdownTimer = outingTime.timeout(updateCountdown, remaining % 1000 || 1000);
  }
}

function syncCountdown(serverNow) {
  outingTime.cancel(countdownTimer);
  if (Number.isFinite(serverNow) && Number.isFinite(state?.seekUntil)) {
    const receivedDeadline = outingTime.now() + Math.max(0, state.seekUntil - serverNow);
    // A slow response can only tighten an existing countdown, never add time to it.
    rankedSeekUntil = state.seekUntil === rankedServerSeekUntil
      ? Math.min(rankedSeekUntil, receivedDeadline) : receivedDeadline;
    rankedServerSeekUntil = state.seekUntil;
  }
  updateCountdown();
  updateSearch();
}

function fishInView(fish = target) {
  if (!fish || fish.hidden) return false;
  const { left, top, width, height } = fish.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const {
    offsetLeft = 0, offsetTop = 0, width: viewWidth = innerWidth, height: viewHeight = innerHeight,
  } = window.visualViewport ?? {};
  return x >= offsetLeft && x < offsetLeft + viewWidth
    && y >= offsetTop && y < Math.min(offsetTop + viewHeight, tray.getBoundingClientRect().top);
}

function visibleDeparture(fish) {
  if (!fishInView(fish)) return false;
  const box = fish.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + box.height / 2;
  return !fishOccluders.some(element => {
    const r = element.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  });
}

function updateSearch() {
  if (tray.hidden || outingTime.suspended) return;
  renderStudiedCue();
  const searching = !failed && state?.stage === 'seek';
  if (!searching || !state?.hole) depthHint.hidden = true;
  if (state?.hole && searching) {
    action.removeAttribute('aria-disabled');
    bobber.hidden = true;
    positionFishingLine();
    renderTackleControls();
    if (anglerOuting() && !rigSubmerged()) run.waterJig = undefined;
    renderCampaignSearch();
    return;
  }
  const inView = searching && fishInView();
  if (searching && !inView) action.setAttribute('aria-disabled', 'true');
  else action.removeAttribute('aria-disabled');
  bobber.hidden = usesLinePhysics() || !state?.fish || (searching && !inView);
  positionFishingLine();
  if (searching) {
    const searchCue = 'Scroll up or down to find the fish.';
    const message = usesLinePhysics() && state.reaction === 'slipped-hook'
      ? 'It slipped the hook. Jig again.'
      : usesLinePhysics() && state.reaction === 'wrong-lure'
        ? 'It backed off. Try a different lure.'
        : inView && usesLinePhysics() ? 'There’s one! Pick a lure and jig.' : state.cue;
    setStatus(inView || state.reaction ? practiceError ?? message : searchCue);
  }
}

function showPracticeBite(elapsed) {
  const wait = elapsed < state.window.from;
  const passed = elapsed > state.window.until;
  const campaign = mode === 'campaign';
  if (anglerOuting()) {
    setAction('reel', wait ? 'Wait' : 'Set hook');
    if (tutorial) {
      const phase = wait ? 'bite' : passed ? 'miss' : 'hook';
      if (bitePhase !== phase && !outingTime.suspended) { bitePhase = phase; tutorialAudio.play(phase); }
      setStatus(wait ? (earlyHookFeedback ?? 'That’s a bite. Wait for the hook cue.') : passed ? 'Missed the hook. Jig again.' : touchInput ? 'Now! Tap Set hook.' : 'Now! Set hook or press R.');
      return;
    }
    const phase = wait ? 'bite' : passed ? 'miss' : 'hook';
    if (bitePhase !== phase && !outingTime.suspended) { bitePhase = phase; tutorialAudio.play(phase); }
    setStatus(wait ? (earlyHookFeedback ?? 'That’s a bite. Wait for the hook cue.') : passed ? 'It slipped the hook. Jig again.' : touchInput ? 'Hook now! Choose Set hook.' : 'Hook now! Set hook or press R.');
    return;
  }
  action.classList.toggle('fishing-action-quiet', wait);
  if (campaign && !wait && !passed && outingTime.dateNow() - missedJigAt < 700) {
    setStatus('Missed the jig. Aim at it while the window is gold.');
    return;
  }
  if (audioTutorial()) {
    const phase = wait ? 'bite' : passed ? 'miss' : 'hook';
    if (bitePhase !== phase && !outingTime.suspended) {
      bitePhase = phase;
      tutorialAudio.play(phase);
    }
    setStatus(wait ? 'Bite. Wait for the hook cue.' : passed ? 'Missed the hook. Try again.' : 'Set the hook now.');
    return;
  }
  setStatus(wait ? 'That’s a bite! Wait for gold.'
    : passed ? (campaign ? 'Missed the window. Click or tap to try again.' : 'Missed the window. Reel in and try again.')
      : campaign ? 'Yeah, reel it! Click or tap the jig.' : 'Yeah, reel it!');
}

function clearBite() {
  outingTime.cancel(frame);
  bitePhase = undefined;
  earlyHookFeedback = undefined;
  timing.style.removeProperty('--position');
  missedJigAt = -Infinity;
}

function animateBite() {
  if (tray.hidden || state?.stage !== 'bite') return;
  const elapsed = (token ? outingTime.now() : outingTime.dateNow()) - biteAt;
  if (audioTutorial() && advanceTutorialBite(run, outingTime.dateNow())) {
    tutorialAudio.play('miss');
    state = publicRun(run);
    clearBite();
    releaseCampaignSwimmer();
    render();
    return;
  }
  if (anglerOuting() && advanceCampaignBite(run, outingTime.dateNow(), { depthPx: anglerDepth() })) {
    const next = publicRun(run);
    if (next.stage === 'seek' && elapsed > state.window.until) hookWindowMissed = true;
    if (next.stage !== 'bite') {
      state = next;
      clearBite();
      if (state.stage === 'seek' && state.hole) releaseCampaignSwimmer();
      if (state.stage === 'fight') {
        if (run.campaign?.assists?.instant) void perform('reel');
        else fightFrame = outingTime.frame(animateLineFight);
      }
      render();
      syncCountdown();
      return;
    }
    state = next;
  }
  timing.style.setProperty('--position', `${Math.min(100, elapsed / state.window.until * 100)}%`);
  if (!token && !practiceError) showPracticeBite(elapsed);
  if (usesLinePhysics()) positionFishingLine();
  const checkNextFrame = Number.isFinite(state.window.until)
    ? elapsed < state.window.until || (!token && elapsed === state.window.until)
    : elapsed < state.window.from;
  if (anglerOuting() || checkNextFrame) {
    frame = outingTime.frame(animateBite);
  }
}

function removeTarget() {
  outingTime.cancel(escapeTimer);
  target?.remove();
  target = null;
}

function swimAway() {
  if (!target && campaignBiteAnchor) {
    // A slipped hook returns the committed fish to the free swimmers until retry or expiry.
    const { slot } = campaignBiteAnchor;
    target = campaignSwimmers.get(slot);
    campaignSwimmers.delete(slot);
  }
  if (!target || reducedMotion()) {
    removeTarget();
    return;
  }
  const fish = target.getBoundingClientRect();
  const scene = target.parentElement.getBoundingClientRect();
  const center = fish.left + fish.width / 2;
  const toRight = center >= iceHole().x;
  target.style.setProperty('--x', `${center - scene.left}px`);
  target.style.setProperty('--y', `${fish.top + fish.height / 2 - scene.top}px`);
  target.style.setProperty('--escape-x', `${toRight ? innerWidth - center + fish.width : -center - fish.width}px`);
  target.toggleAttribute('data-facing-right', toRight);
  target.classList.remove('fishing-swimmer', 'is-curious', 'is-biting', 'is-hooked');
  target.classList.add('fishing-target', 'is-escaping');
  escapeTimer = outingTime.timeout(removeTarget, 720);
}

function moveFishAway() {
  if (!target || !state.fish) return;
  const { x, y } = state.fish;
  const edge = x >= 62 ? 94 : 6;
  target.classList.remove('is-curious', 'is-biting', 'is-hooked');
  target.toggleAttribute('data-facing-right', edge > 62);
  target.style.setProperty('--x', `${x + (edge - x) * Math.min(.75, state.wrongLures * .32)}%`);
  target.style.setProperty('--y', `${y + state.wrongLures * 3}%`);
}

function setCampaignWater(hole) {
  const lastBand = hole ? campaignDepthBand(hole.depthFt) : water.length - 1;
  // The Deep Reef permit covers both hard reef edges and soft basin flats.
  // The 10-foot nearshore weed pocket and the 15-foot outside edge differ too.
  if (hole?.habitat === 'Deep basin') scenery.dataset.habitat = 'basin';
  else if (hole?.area === 'deep-reef') scenery.dataset.habitat = 'reef';
  else if (hole?.habitat === 'Weed edge' && hole.depthFt > 10) scenery.dataset.habitat = 'weed';
  else scenery.dataset.habitat = mode === 'practice' ? 'practice' : 'shore';
  lake.toggleAttribute('data-campaign-water', Boolean(hole));
  water.forEach((band, index) => band.toggleAttribute('data-below-hole', index > lastBand));
}

function placeFish() {
  removeTarget();
  setCampaignWater(state.hole);
  positionLine();
  if (state.hole && state.stage !== 'done') {
    startCampaignSwimmers();
    return;
  }
  removeCampaignSwimmers();
  if (!state.fish) return;
  const { id, x, y } = state.fish;
  target = document.createElement('div');
  target.className = 'fishing-target';
  target.classList.toggle('gilded', state.fish.gilded);
  target.setAttribute('aria-hidden', 'true');
  target.style.setProperty('--x', `${x}%`);
  target.style.setProperty('--y', `${y}%`);
  encounterTip = usesLinePhysics() && profile?.studiedSpecies?.includes(state.fish.id) ? lureTip(state.fish.id, usingHotDog()) : undefined;
  target.innerHTML = illustratedFish(id, 'swim');
  target.addEventListener('animationend', updateSearch);
  target.addEventListener('transitionend', updateSearch);
  scenes[state.fish.depth ?? state.index].append(target);
}

function openOutingLake(initialSpecies, onClose) {
  if (busy || !usesLinePhysics() || tray.hidden || document.querySelector('#your-lake')) return;
  const release = acquireSuspension();
  try { openYourLake({ initialSpecies, onClose: () => { release(); onClose?.(); } }); }
  catch (error) { release(); throw error; }
}

catchLake.addEventListener('click', () => {
  if (!catchActions.hidden && settledCatch) openOutingLake(settledCatch.speciesId);
});

function renderCatchActions() {
  const visible = usesLinePhysics() && state?.stage === 'landed' && settledCatch && !busy && !catchSaveFailed;
  catchActions.hidden = !visible;
  if (!visible) {
    catchActions.removeAttribute('data-key');
    catchVideo.replaceChildren();
  } else if (catchActions.dataset.key !== settledCatch.key) {
    catchActions.dataset.key = settledCatch.key;
    renderSpeciesVideo(settledCatch.speciesId, catchVideo);
  }
}

function renderStudiedCue() {
  let id = state?.fish && encounterTip && fishInView() ? state.fish.id : undefined;
  if (state?.hole && state.stage === 'seek') {
    id = swimPositions?.fish
      .filter(swimmer => swimmer.near)
      .map(swimmer => campaignSwimmers.get(swimmer.slot))
      .find(fish => fish?.hasAttribute('data-studied') && fishInView(fish))?.dataset.species;
  }
  const tip = id && lureTip(id, usingHotDog());
  const visible = usesLinePhysics() && tip && ['seek', 'bite', 'fight'].includes(state.stage);
  studiedCue.hidden = !visible;
  if (visible && (studiedCue.dataset.species !== id || studiedCue.dataset.lure !== tip.lure)) {
    studiedCue.dataset.species = id;
    studiedCue.dataset.lure = tip.lure;
    studiedCue.innerHTML = tip.lure === 'hotdog' ? tackleArt(tip.lure) : icon(tip.lure);
    studiedCue.append(document.createTextNode(tip.text));
  }
}

function bryanGoalClue(goal) {
  return goal ? `Bryan’s goal. ${goal.clue}` : 'Bryan’s goals complete.';
}

function quietHole() {
  return Boolean(state?.hole && state.candidates.length === 0);
}

function jigAction(submerged = rigSubmerged()) {
  if (anglerOuting() && !submerged) return ['next', 'Lower lure'];
  if (state?.reaction === 'slipped-hook') return ['jig', 'Try again'];
  if (!anglerOuting()) return ['jig', 'Jig'];
  return ['jig', mode === 'campaign' && !tutorial && !run?.committed ? 'Jig · 1 attempt' : 'Jig lure'];
}

function lastFishAtHole() {
  return Boolean(mode === 'campaign' && state?.hole && state.candidates.length === 1 && state.index + 1 < state.count);
}

function renderHoleReport() {
  const roster = state?.hole && profile?.day?.rosters?.[state.hole.id];
  holeReport.hidden = !roster || state.stage !== 'seek';
  if (holeReport.hidden) return;
  const recognized = lakes['mille-lacs'].fish.filter(fish =>
    profile.caughtSpecies.includes(fish.id) && roster.some(entry => entry.speciesId === fish.id));
  const rareHere = state.candidates?.some(fish => fish.key === run?.campaign?.rareFishKey);
  const text = rareHere ? 'The day’s rare fish is here. Look for the star.'
    : !roster.length ? 'This hole is quiet for today.'
    : recognized.length ? `Recognized here · ${recognized.map(fish => fish.name).join(', ')}`
      : 'No familiar fish spotted here yet.';
  if (holeReport.textContent !== text) holeReport.textContent = text;
}

function renderRunProgress() {
  const label = { campaign: 'Campaign', practice: 'Practice', ranked: 'Ranked' }[mode];
  runProgress.textContent = tutorial ? 'Tutorial' : mode === 'practice' ? 'Solo Practice' : state
    ? `${label}${mode === 'campaign' && profile ? ` · Level ${campaignProgress(profile).level}` : ''} · ${state.score} pts · ${Math.min(state.index + 1, state.count)}/${state.count}` : '';
}

function render() {
  const thirdLure = usingHotDog() ? 'hotdog' : 'minnow';
  if (state?.stage === 'seek' && (lure === 'minnow' || lure === 'hotdog')) lure = thirdLure;
  renderStudiedCue();
  renderCatchActions();
  renderSavedCatch();
  renderHoleReport();
  const campaign = mode === 'campaign';
  const practice = mode === 'practice';
  iceCampView.show(profile, campaign && !tutorial ? state?.hole : null);
  const baitOnly = anglerOuting() && !tutorial && !restoreCampaignLiveButtons && !(mode === 'practice' && quietHole());
  const linePhysics = usesLinePhysics();
  const areaName = state?.hole ? ` · ${state.hole.id} · ${state.hole.depthFt} ft · ${state.hole.habitat}` : state?.area ? ` · ${state.area}` : '';
  const tutorialLanded = tutorial && state?.stage === 'landed';
  const tutorialRetry = tutorial && ['missed', 'done'].includes(state?.stage);
  tutorialReplay.hidden = !tutorialLanded;
  mapButton.hidden = !campaign || tutorialLanded;
  mapButton.querySelector('span').textContent = tutorial ? 'Skip tutorial' : 'Move hole';
  mapButton.disabled = busy || !state || !['seek', 'bite', 'fight'].includes(state.stage);
  refreshTipUp(outingElapsed());
  if (state?.stage !== 'seek') tray.removeAttribute('data-opening-coach');
  tray.dataset.mode = mode;
  tray.toggleAttribute('data-tutorial', tutorial);
  tray.toggleAttribute('data-line-physics', linePhysics);
  tray.toggleAttribute('data-tutorial-audio', audioTutorial());
  tray.toggleAttribute('data-campaign-bait-only', baitOnly);
  actionRack.hidden = baitOnly;
  waterName.textContent = tutorial ? 'Bryan’s practice hole' : practice ? practiceSpecies.name : state ? `${state.lake}${areaName}` : 'Fishing beneath the ice';
  gearButton.hidden = !linePhysics || tutorial;
  gearButton.disabled = busy || !state || catchSaveFailed || (!practice && !profile);
  skillStats.hidden = mode !== 'campaign' || !anglerOuting() || !profile;
  devBadge.hidden = mode !== 'campaign' || !anglerOuting() || !profile?.cheats?.enabled;
  const ranks = run?.campaign?.anglerRanks;
  if (ranks) for (const rank of skillRanks) rank.textContent = ranks[rank.dataset.rank];
  scoreProgress.hidden = !state;
  renderRunProgress();
  const tight = linePhysics && state?.fight?.tight === true;
  const pullUp = linePhysics ? state?.fight?.pullUp : state?.fight?.pulls === 1;
  const practiceBite = !token && state?.stage === 'bite';
  let detail = '';
  let cue = state?.cue ?? 'Opening the lake…';
  if (tutorialLanded) {
    cue = 'You landed a yellow perch!';
    detail = 'Tutorial complete';
  } else if (tutorialRetry && state.reaction === 'escaped') {
    cue = touchInput ? 'The perch got away. Try again and keep tapping to reel.' : 'The perch got away. Try again and keep clicking or pressing R to reel.';
  } else if (failed) cue = 'Ranking disconnected. You can start a practice outing.';
  else if (cue === 'This outing expired.') {
    cue = campaign ? 'Outing time ran out. Open Day Recap.' : 'This outing expired. Choose Fish again.';
  }
  else if (linePhysics && state?.fight) cue = fightCue(state.fight);
  else if (practiceError) cue = practiceError;
  else if (practice && state?.stage === 'landed') {
    cue = `${state.catch.name} landed. Practice only.`;
  }
  else if (linePhysics && state?.reaction === 'spooked') cue = 'We spooked it. There it goes.';
  else if (linePhysics && state?.reaction === 'timer') {
    cue = 'Search time ran out.';
    detail = practice ? 'Fish again at another depth.' : state.stage === 'done' ? 'Open Day Recap.' : 'Try another depth on the next fish.';
  } else if (linePhysics && state?.reaction === 'escaped') {
    cue = 'The fish got off the line.';
    detail = touchInput ? 'Next time, tap Reel when the line is clear.' : 'Next time, press R when the line is clear.';
  } else if (linePhysics && state?.snap) {
    cue = 'Ah, the line snapped.';
    detail = `${state.snap.tension} lb exceeded your ${state.snap.lineStrength} lb line. Loosen when the line tightens.${state.snap.lineStrength < 12 && state.snap.tension <= 12 ? ' Stronger line holds up to 12 lb next outing.' : state.snap.lineStrength < 18 && state.snap.tension <= 18 ? ' Pro line holds up to 18 lb next outing.' : ' Ease the line before the next pull.'}`;
  } else if (state?.stage === 'landed' && cue.endsWith('points')) {
    if (campaign && campaignMilestoneNotice) cue += '. Lake Regular! Two Campaign catches saved.';
    if (linePhysics) {
      // The run score is local to the outing; it is not saved Campaign credit.
      detail = cue.replace(/\+(\d+) points\b/, '$1 outing points');
      cue = catchSaveFailed
        ? catchSaveState === 'unsaved' ? 'Unsaved in this session. Closing could lose this fish. Save catch to retry.'
          : catchSaveState === 'closed-day' ? 'Recovery pending. Day ended in another tab. Catch not saved.'
            : catchSaveState === 'conflict' ? 'Recovery pending. This fish is no longer available at this hole.'
            : 'Recovery pending. This fish is kept for retry. Save catch to try again.'
        : busy ? 'Saving your catch…' : tutorial ? 'Nice! You got one.'
          : expiredCampaignCatch() ? 'Catch saved. Outing time ran out. Open Day Recap.' : 'Saved! You got one.';
    } else {
      cue = `All right! ${cue}`;
    }
  }
  if ((state?.stage !== 'seek' || failed) && (!practiceBite || practiceError)) setStatus(cue, detail);
  wallet.hidden = !campaign || !profile;
  goalLabel.hidden = !campaign || !profile;
  if (campaign && profile) {
    const goal = campaignGoal(profile);
    const fish = goal && lakes['mille-lacs'].fish.find(fish => fish.id === goal.speciesId);
    const label = fish ? `Goal · ${fish.name}` : 'Goals complete';
    if (goalLabel.textContent !== label) goalLabel.textContent = label;
  }
  phaseLabel.hidden = tutorial || !linePhysics || !state;
  if (linePhysics && state?.stage === 'done') {
    stopOutingClock();
    if (campaign && !tutorial) void finishCampaignDay();
    if (state.hole) removeCampaignSwimmers();
  }
  if (campaign && profile) walletAmount.textContent = coinBalance(profile);
  lineStatusButton.hidden = !audioTutorial() || !state?.fight;
  spokenLine.hidden = lineStatusButton.hidden;
  if (spokenLine.hidden) spokenLine.textContent = '';
  reviewButton.hidden = !tutorial || tutorialLanded;
  const recoveryAction = catchNeedsReview() ? 'Return to Campaign' : 'Save catch';
  const [actionIcon, label] = tutorialLanded && audioTutorial() ? (tutorialAudioMode === 'untimed' ? ['next', 'Try timed catch'] : ['next', 'Start Campaign']) : tutorialLanded ? ['next', 'Open Campaign map'] : tutorialRetry ? ['next', 'Retry tutorial'] : failed ? ['next', 'Practice'] : ({
    seek: quietHole() ? ['next', mode === 'practice' ? 'Fish again' : 'Move hole'] : jigAction(), bite: ['reel', anglerOuting() ? (outingTime.dateNow() - biteAt < (state?.window?.from ?? 0) ? 'Wait' : 'Set hook') : audioTutorial() ? 'Set hook' : 'Reel'], fight: !anglerOuting() && pullUp ? ['lift', 'Pull up'] : ['reel', 'Reel'],
    landed: linePhysics && catchSaveFailed ? ['next', recoveryAction] : ['next', practice ? 'Fish again' : expiredCampaignCatch() ? 'Day Recap' : lastFishAtHole() ? 'Move hole' : 'Next fish'],
    missed: ['next', practice ? 'Fish again' : 'Next fish'], done: ['next', campaign ? 'Day Recap' : 'Fish again'],
  }[state?.stage] ?? ['next', 'Wait']);
  setAction(actionIcon, anglerOuting() && state?.stage === 'fight' && run?.campaign?.assists?.hold ? 'Hold to reel' : label);
  // The focused action stays available for switch control and screen readers through the cue.
  updateTutorialAnnouncements();
  renderDialogue(linePhysics);
  action.disabled = busy || !state || (state.stage === 'seek' && tipOccupiesHole());
  exit.disabled = usesLinePhysics() && (busy || !state || catchSaveFailed);
  exit.innerHTML = usesLinePhysics() ? `${icon('pause')}<span>${busy ? state ? 'Saving…' : 'Opening…' : 'Menu'}</span>` : 'Exit fishing';
  action.classList.toggle('fishing-action-quiet', tight);
  loosen.classList.toggle('fishing-recommended', tight);
  if (practiceBite && !practiceError) showPracticeBite(outingTime.dateNow() - biteAt);
  if (bobber.dataset.lure !== lure) {
    bobber.dataset.lure = lure;
    bobber.innerHTML = lure === 'hotdog' ? tackleArt(lure) : icon(lure);
  }
  pressure.hidden = anglerOuting() || !(state?.fight || state?.snap) || failed;
  loosen.hidden = anglerOuting() || baitOnly || (!linePhysics && pressure.hidden);
  loosen.disabled = anglerOuting() || busy || !state?.fight;
  if (linePhysics) {
    renderLineLoad();
  } else if (state?.fight) {
    const { tension, pulls } = state.fight;
    meter.max = 100;
    meter.high = 60;
    meter.value = tension;
    pullsText.textContent = `${tension >= 60 ? 'Tight line' : 'Line clear'} · ${pulls} to land`;
  }
  slots.forEach(slot => {
    const id = slot.dataset.lure;
    const worm = id === 'jig' && run?.campaign?.baits?.some(item => item.id === 'waxworm-bait');
    slot.title = worm ? 'Jig with Waxworm bait' : lures[id];
    slot.setAttribute('aria-label', slot.title);
    slot.dataset.face = worm ? 'waxworm-bait' : id;
    slot.querySelector('img').src = tacklePath(slot.dataset.face);
    slot.querySelector('span').textContent = worm ? 'Waxworm jig' : lures[id];
    slot.hidden = tutorial ? id !== 'jig'
      : (!linePhysics && !pressure.hidden) || ((id === 'hotdog' || id === 'minnow') && id !== thirdLure);
    slot.setAttribute('aria-pressed', String(slot.dataset.lure === lure));
  });
  renderTackleControls();
  const showCatch = linePhysics && state?.stage === 'landed';
  if (state?.stage === 'bite' && !state.hole) target?.removeAttribute('data-facing-right');
  target?.classList.toggle('is-biting', showCatch || ['bite', 'fight'].includes(state?.stage));
  if (target) target.hidden = !showCatch && state?.stage === 'landed';
  const canUpgrade = state?.stage === 'landed' && state.skillPoints && !failed && (!linePhysics || Boolean(settledCatch)) && !busy && !catchSaveFailed;
  skillRow.hidden = campaign || practice || !canUpgrade;
  for (const button of skillRow.children) {
    const skill = button.dataset.skill;
    const level = state?.skills[skill] ?? 0;
    button.querySelector('span').textContent = `${skills[skill]} ${level}/2`;
    button.disabled = busy || level === 2;
  }
  if (state) timing.style.setProperty('--window-start', `${state.window.from / state.window.until * 100}%`);
  timing.hidden = state?.stage !== 'bite' || failed || (audioTutorial() && tutorialAudioMode === 'untimed');
  form.hidden = !token || state?.stage !== 'done' || state.score <= 0 || state.submitted || failed;
  logButton.hidden = !token || !state?.discoveries.length;
  if (logButton.hidden && log.open) log.close();
  log.querySelector('ul').replaceChildren(...(state?.discoveries ?? []).map(entry => {
    const li = document.createElement('li');
    li.textContent = `${entry.fish} · ${lures[entry.lure]}`;
    return li;
  }));
  updateSearch();
}

async function begin(selectedMode = mode, hole, savedProfile) {
  audioRequest++;
  tutorialAudio.stop();
  lastTension = lastSnap = undefined;
  stopOutingClock();
  endReelHold();
  const fromAction = document.activeElement === action;
  dismissCelebration();
  clearBite();
  stopCountdown();
  outingTime.cancel(rigFrame);
  outingTime.cancel(fightFrame);
  jigAt = -Infinity;
  jigActivation = fightActivation = false;
  practiceError = undefined;
  const continuingPractice = selectedMode === 'practice' && mode === 'practice' && practiceLoadout;
  if (!continuingPractice) profile = savedProfile;
  outingId = encounterTip = undefined;
  campaignDayId = savedProfile?.day?.id;
  campaignMilestoneNotice = false;
  settledCatch = undefined;
  catchSaveFailed = false;
  catchSaveState = undefined;
  if (!continuingPractice) lure = 'jig';
  const current = ++generation;
  lineTouch = wheelBurst = lurePress = campaignPointer = undefined;
  busy = true;
  failed = false;
  tutorial = selectedMode === 'tutorial';
  tutorialAudioMode = tutorial ? (previewLesson ?? (audioPreview ? 'untimed' : undefined)) : undefined;
  mode = tutorial ? 'campaign' : selectedMode;
  document.body.toggleAttribute('data-campaign-camera', usesLinePhysics());
  document.body.toggleAttribute('data-campaign-angler', anglerOuting());
  campaignScene?.destroy();
  campaignScene = undefined;
  token = null;
  state = null;
  removeCampaignSwimmers();
  board.hidden = true;
  removeTarget();
  render();
  if (anglerOuting()) {
    try {
      const { mountCampaignScene } = await import('./campaign-scene.mjs?v=v104');
      if (current !== generation) return;
      campaignScene = mountCampaignScene(campaignViewport);
    } catch {
      if (current !== generation) return;
      // The SVG rig can keep the outing playable if the canvas fails to load.
    }
  }
  let serverNow;
  if (endpoint && mode === 'ranked') {
    try {
      if ((await loadProfile()).cheats?.enabled) throw new Error('Dev mode saves cannot post scores.');
      if (current !== generation) return;
      const opened = await api('start', {}, null);
      if (current !== generation) return;
      ({ token, state, serverNow } = opened);
    } catch {
      if (current !== generation) return;
    }
  }
  if (!state) {
    if (mode === 'ranked') {
      leave({ next: 'practice' });
      return;
    }
    if (mode === 'practice' && !continuingPractice) {
      // Starter tackle remains available if the saved inventory cannot be read.
      try { profile = await loadProfile(); } catch { profile = undefined; }
      if (current !== generation) return;
      practiceLoadout = readPracticeLoadout(profile);
    }
    outingSaveEpoch = profile?.saveEpoch;
    if (mode === 'campaign' && !tutorial) outingId = createSaveId();
    const equipment = mode === 'campaign' && !tutorial ? profile : undefined;
    outingEquipment = equipment ? { ...equipment.equipped } : { line: 'starter-line', hook: 'starter-hook' };
    const equippedLine = shopItems.find(item => item.id === outingEquipment.line);
    const lineStrength = equippedLine?.strength;
    const line = equippedLine && { ...equippedLine };
    const equippedHook = shopItems.find(item => item.id === outingEquipment.hook);
    const hook = equippedHook && { ...equippedHook };
    const baits = shopItems.filter(item => carriedBait(item, equipment));
    const elapsedMs = mode === 'campaign' ? profile?.elapsedMs ?? 0 : 0;
    const now = outingTime.dateNow();
    run = tutorial ? startTutorial(now, tutorialAudioMode) : start(now, () => Math.random(), undefined, {
      campaign: mode === 'practice' ? {
        hole: { id: 'practice', area: starterArea, depthFt: 15, habitat: 'Weed edge' },
        roster: [{ key: 'practice:0', speciesId: practiceSpecies.id, lane: 1, sizeRoll: Math.random(), colorRoll: Math.random() }],
        ...practiceTackle(), anglerRanks: profile ? anglerSkillRanks(profile) : { line: 0, rhythm: 0, hook: 0 },
        paidHookTimingMs: profile?.owned.includes('line-control') ? 350 : 0,
      } : mode === 'campaign' ? { hole, roster: profile.day.rosters[hole.id], area: hole.area, lineStrength, line, hook, anglerRanks: anglerSkillRanks(equipment),
        rareFishKey: profile.day.rare?.fishKey,
        paidHookTimingMs: equipment.owned.includes('line-control') ? 350 : 0, baits, elapsedMs,
        assists: equipment.cheats?.enabled ? { ...equipment.cheats } : undefined } : undefined,
    });
    if (mode === 'campaign' && anglerOuting() && !tutorial) {
      run.index = Math.min(6, profile.day.attempts?.length ?? 0);
      if (run.index === 6) { run.stage = 'done'; run.cue = 'Outing complete.'; }
    }
    state = publicRun(run);
    startOutingClock(elapsedMs);
  }
  busy = false;
  resetDepth();
  placeFish();
  render();
  syncCountdown(serverNow);
  if ((mode === 'campaign' || mode === 'practice') && !openingSoundLesson) { void tutorialAudio.unlock(); if (audioTutorial()) resumeTutorialAudio(); }
  if (!token && (tutorial || (fromAction && document.activeElement === document.body))) action.focus({ preventScroll: true });
}

let openingTitle = false;
async function enter(event) {
  event.preventDefault();
  if (openingTitle || titleScreen.open) return;
  launch = event.currentTarget;
  previousScroll = window.scrollY;
  launch.focus({ preventScroll: true });
  const fromIce = launch.hasAttribute('data-enter-through-ice');
  titleScreen.toggleAttribute('data-from-ice', fromIce);
  openingTitle = true;
  try {
    if (fromIce && !reduceFishingMotion.matches && !document.body.hasAttribute('data-reduced')) {
      const surface = launch.closest('.surface');
      const art = surface.querySelector('.tent-art');
      surface.setAttribute('data-game-descent', '');
      const descent = art.animate(
        [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(4)', opacity: .23 }],
        { duration: 590, easing: 'cubic-bezier(.48, .03, .78, .32)', fill: 'forwards' }
      );
      try { await descent.finished; } finally {
        surface.removeAttribute('data-game-descent');
        descent.cancel();
      }
    }
    document.body.setAttribute('data-game-session', '');
    document.title = 'Ice Fishing with Bryan';
    if (await prepareGame({ quick: Boolean(firstFishTrial) })) {
      if (firstFishTrial) await openFirstFishRoute();
      else if (launchParams.get('compare') === '1') showPickerPage('first-fish');
      else titleScreen.showModal();
    }
    else endGame();
  } finally {
    openingTitle = false;
  }
}

async function openFirstFishRoute() {
  const route = firstFishTrial.route;
  if (!await landingRecovery) {
    showOutingPicker(undefined, 'A catch is pending recovery. Reopen this outing to retry.');
    return;
  }
  try {
    if (route === 'starter') {
      const { profile: saved } = await applyProfile({ type: 'begin-starter-day' });
      const spot = readyStarterHole;
      if (currentCampaignSpot(saved)?.id === spot.id && saved.day?.rosters[spot.id]?.length
        && (saved.day.attempts?.length ?? 0) < 6 && !campaignMilestone(saved).catches) {
        selectedHole = spot.id;
        await startSelected('campaign', spot, saved);
        return;
      }
    } else if (route === 'tutorial') {
      const saved = await loadProfile();
      if (!saved.day && !saved.dayRecap && !campaignMilestone(saved).catches) {
        await startSelected('tutorial');
        return;
      }
    }
    await showLakeMap(false, undefined, starterArea, { firstChoice: route === 'tutorial' });
  } catch {
    showOutingPicker(undefined, 'Couldn’t open this outing. Choose Compare first fish to try again.');
  }
}

async function startSelected(selectedMode, hole, savedProfile) {
  openingSoundLesson = audioPreview && selectedMode === 'tutorial';
  if (openingSoundLesson) previewLesson = 'untimed';
  picker.close();
  tray.hidden = false;
  document.body.classList.add('fishing');
  exit.focus({ preventScroll: true });
  const current = generation + 1;
  await begin(selectedMode, hole, savedProfile);
  if (openingSoundLesson && audioTutorial() && current === generation) {
    openingSoundLesson = false;
    showSoundLesson(action);
    return;
  }
  // Loading a local profile temporarily disables Menu and drops browser focus.
  // Restore it once this outing is ready, unless the player focused a control.
  if (current === generation && !tray.hidden && !exit.disabled &&
      (document.activeElement === document.body || document.activeElement === exit)) {
    exit.focus({ preventScroll: true });
  }
}

function leave({ next = 'title' } = {}) {
  audioRequest++;
  tutorialAudio.stop();
  tutorialAudioMode = previewLesson = undefined;
  previewHiddenRelease?.();
  previewHiddenRelease = undefined;
  stopOutingClock();
  endReelHold();
  tutorial = false;
  practiceLoadout = undefined;
  campaignDayId = undefined;
  delete lake.dataset.fishingLight;
  phaseLabel.dataset.phase = '';
  dismissCelebration();
  generation++;
  clearBite();
  stopCountdown();
  outingTime.cancel(rigFrame);
  outingTime.cancel(fightFrame);
  removeTarget();
  removeCampaignSwimmers();
  setCampaignWater();
  mapRelease?.(); mapRelease = undefined;
  tray.hidden = bobber.hidden = true;
  depthHint.hidden = true;
  line.setAttribute('hidden', '');
  clearLineGestureMarker();
  lineTouch = wheelBurst = lurePress = undefined;
  stopDepthMotion();
  cameraLag = 0;
  reelMotion = lineKick = undefined;
  lake.style.removeProperty('--camera-x');
  lake.style.removeProperty('--camera-y');
  document.body.removeAttribute('data-campaign-camera');
  document.body.removeAttribute('data-campaign-angler');
  campaignScene?.destroy();
  campaignScene = campaignPointer = undefined;
  anglerMeter.hidden = true;
  document.body.classList.remove('fishing');
  if (next === 'tutorial') showPickerPage('tutorial');
  if (next === 'practice') showPickerPage('practice', `[data-pick-fish="${practiceSpecies.id}"]`);
  if (next === 'title') titleScreen.showModal();
}

function endGame() {
  practiceEntry = undefined;
  if (firstFishTrial) {
    location.replace(new URL('./', location.href));
    return;
  }
  titleScreen.close();
  picker.close();
  document.body.removeAttribute('data-game-session');
  document.title = siteTitle;
  if (launchParams.has('compare')) {
    launchParams.delete('compare');
    const current = new URL(location.href);
    current.searchParams.delete('compare');
    history.replaceState(history.state, '', current);
  }
  window.scrollTo({ top: previousScroll, behavior: 'instant' });
  launch?.focus({ preventScroll: true });
}

for (const menu of [titleScreen, picker]) {
  menu.addEventListener('submit', event => {
    event.preventDefault();
    endGame();
  });
}
attachChangelog(titleScreen.querySelector('[data-changelog]'));
titleScreen.addEventListener('cancel', event => {
  event.preventDefault();
  endGame();
});

document.querySelectorAll('.game-entry').forEach(entry => entry.addEventListener('click', enter));
titleScreen.querySelector('[data-start-game]').addEventListener('click', async () => {
  const recovered = await landingRecovery;
  if (!titleScreen.open) return;
  titleScreen.close();
  showOutingPicker(undefined, recovered ? '' : 'Recovery pending. A recovery record needs review or retry; a closed day needs a recovery decision.');
});
function backToOutings() {
  showPickerPage('outings', '[data-open-tutorial]');
}

function setPracticeMessage(text) {
  const message = picker.querySelector('[data-practice-message]');
  message.textContent = text;
  message.hidden = !text;
}

function returnFromPractice() {
  if (!practiceEntry) return showPickerPage('tutorial', '[data-open-practice]');
  if (practiceEntry.starting) return;
  const { started, reopen, focus } = practiceEntry;
  practiceEntry = undefined;
  picker.close();
  if (started) void reopen();
  else focus();
}

function closeFirstFishComparison() {
  showOutingPicker();
  picker.querySelector('[data-open-first-fish]').focus();
}

async function startPractice(fish, confirmed = false) {
  const entry = practiceEntry;
  if (entry?.starting) return;
  if (entry && !entry.started) {
    if (clock?.save) {
      if (!confirmed && run?.committed && ['seek', 'bite', 'fight'].includes(state.stage)) {
        entry.starting = true;
        confirmEndAttempt(state.stage === 'fight', () => {
          entry.starting = false;
          void startPractice(fish, true);
        }, () => {
          entry.starting = false;
          picker.querySelector(`[data-pick-fish="${fish.id}"]`).focus({ preventScroll: true });
        });
        return;
      }
      entry.starting = true;
      setPracticeMessage('Saving your Campaign day…');
      const saved = await saveCampaignClock(outingElapsed());
      entry.starting = false;
      if (!['clock-saved', 'clock-current'].includes(saved?.status)) {
        setPracticeMessage('Couldn’t save your Campaign day. Try again or go back to the map.');
        return;
      }
      clock.save = false;
    }
    entry.started = true;
    entry.close();
    leave({ next: null });
  }
  practiceSpecies = fish;
  return startSelected('practice');
}

picker.addEventListener('cancel', event => {
  event.preventDefault();
  if (!picker.querySelector('[data-picker-page="practice"]').hidden) returnFromPractice();
  else if (!picker.querySelector('[data-picker-page="tutorial"]').hidden) backToOutings();
  else if (!picker.querySelector('[data-picker-page="first-fish"]').hidden) closeFirstFishComparison();
  else endGame();
});
picker.addEventListener('click', event => {
  if (event.target.closest('[data-open-first-fish]')) return showPickerPage('first-fish');
  if (event.target.closest('[data-first-fish-back]')) return closeFirstFishComparison();
  const trial = event.target.closest('[data-first-fish-route]');
  if (trial) {
    const url = new URL('./', location.href);
    url.searchParams.set('play', '1');
    url.searchParams.set('first-fish', trial.dataset.firstFishRoute);
    url.searchParams.set('outing', randomId());
    url.searchParams.set('auger', picker.querySelector('[name="trial-auger"]:checked').value);
    location.assign(url);
    return;
  }
  if (event.target.closest('[data-open-tutorial]')) return showPickerPage('tutorial');
  if (event.target.closest('[data-back-outings]')) return backToOutings();
  if (event.target.closest('[data-open-practice]')) return showPickerPage('practice');
  if (event.target.closest('[data-back-practice]')) return returnFromPractice();
  const fishChoice = event.target.closest('[data-pick-fish]');
  if (fishChoice) return void startPractice(practiceFish.find(fish => fish.id === fishChoice.dataset.pickFish));
  if (event.target.closest('[data-open-shop]')) return openShop();
  const settingsOpener = event.target.closest('[data-open-settings]');
  if (settingsOpener) return showSettings(settingsOpener);
  const choice = event.target.closest('button[data-mode]');
  if (choice?.dataset.mode === 'campaign') {
    picker.close();
    void showLakeMap(false, undefined, choice.dataset.area);
  } else if (choice) void startSelected(choice.dataset.mode);
});
exit.addEventListener('click', () => usesLinePhysics() ? openPause() : leave());
gearButton.addEventListener('click', () => openPause('gear'));
document.addEventListener('visibilitychange', () => {
  if (!audioTutorial()) return;
  if (document.hidden) previewHiddenRelease ??= acquireSuspension();
  else {
    previewHiddenRelease?.();
    previewHiddenRelease = undefined;
    resumeTutorialAudio();
  }
});
window.addEventListener('pagehide', () => {
  if (audioTutorial()) tutorialAudio.stop();
  if (!clock) return;
  suspendedClock = outingElapsed();
  stopOutingClock();
});
window.addEventListener('pageshow', event => {
  if (event.persisted && audioTutorial()) resumeTutorialAudio();
  if (event.persisted && suspendedClock !== undefined) startOutingClock(suspendedClock);
  suspendedClock = undefined;
});
document.addEventListener('keydown', event => {
  if (tray.hidden || event.defaultPrevented || dialogOpen() || outingTime.suspended) return;
  const editable = event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  if (editable || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === 'Escape') {
    endReelHold();
    event.preventDefault();
    if (!event.repeat) { if (usesLinePhysics()) openPause(); else leave(); }
    return;
  }
  const key = event.key.toLowerCase();
  if (['j', 'r', 'l', '1', '2', '3', '4'].includes(key)) {
    if (!usesLinePhysics()) return;
    event.preventDefault();
    if (key === 'r' && canHoldReel()) { if (!event.repeat) startReelHold('keyboard'); return; }
    if (event.repeat || busy) return;
    if (key === 'j' && state?.stage === 'seek' && !action.disabled) action.click();
    if (key === 'r' && ['bite', 'fight'].includes(state?.stage) && !action.disabled) action.click();
    if (key === 'r' && !reelUp.hidden && !reelUp.disabled) reelUp.click();
    if (key === 'l' && !anglerOuting() && state?.stage === 'fight' && !loosen.disabled) loosen.click();
    const slot = slots.filter(item => !item.hidden)[Number(key) - 1];
    if (slot && !slot.hidden && !slot.disabled) slot.click();
    return;
  }
  if (!audioTutorial() && Object.hasOwn(scrollKeys, event.key)) {
    const step = event.key.startsWith('Arrow') ? 48
      : event.key.startsWith('Page') ? tray.getBoundingClientRect().top * .85
      : document.documentElement.scrollHeight;
    event.preventDefault();
    const delta = step * scrollKeys[event.key];
    if (usesLinePhysics()) nudgeDepth(delta);
    else window.scrollBy({ top: delta, behavior: 'instant' });
    updateSearch();
  }
  if (!token && event.repeat && ['Enter', ' '].includes(event.key) && (tray.contains(event.target) || event.target === lureAction)) event.preventDefault();
});
function updateDepthView() {
  if (outingTime.suspended) return;
  updateSearch();
}
window.addEventListener('scroll', () => { if (mode !== 'campaign') updateDepthView(); }, { passive: true });
const wheelQuietMs = 145;
const wheelThreshold = 24;
const wheelLinePx = 16;
const swipeThreshold = 34;
const touchSlop = 12;

function campaignInputPhase(target) {
  if (!campaignViewport.contains(target) && !tray.contains(target)) return;
  if (tray.hidden || outingTime.suspended || dialogOpen() || failed) return;
  const phase = lineGesturePhase();
  if (phase === 'hook') return;
  return phase ?? (state?.stage === 'seek' ? 'browse' : undefined);
}

const browsingDepth = phase => phase === 'jig' || phase === 'browse';

function effortFromSpeed(distance, duration) {
  // A normal stroke covers about two thirds of a CSS pixel per millisecond.
  return 1 + (distance / duration / .65 - 1) * .45;
}

function workLine(phase, direction, effort) {
  if (phase !== lineGesturePhase()) return;
  if (direction > 0) {
    if (hookedGesture(phase)) loosenLine(effort);
  } else if (phase === 'jig') {
    if (!gameBlocked()) void perform('jig', { lure }, { keepDepth: true });
  } else {
    activatePrimary(phase === 'reel' ? effort : undefined);
  }
}

window.addEventListener('wheel', event => {
  if ((!usesLinePhysics()) || tray.hidden || event.defaultPrevented) return;
  const phase = campaignInputPhase(event.target);
  const deltaMode = event.deltaMode;
  const scale = deltaMode === 1 ? wheelLinePx : deltaMode === 2 ? innerHeight : 1;
  const x = event.deltaX * scale;
  const y = event.deltaY * scale;
  const direction = Math.sign(y);
  const deliberate = direction && Math.abs(y) > Math.abs(x) * 1.3
    && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
  const captured = phase && !event.ctrlKey && !event.metaKey;
  if (!wheelBurst || event.timeStamp - wheelBurst.last >= wheelQuietMs) {
    wheelBurst = { phase: captured && !busy ? phase : undefined, direction, version: state?.version,
      browsing: browsingDepth(phase), distance: 0, started: event.timeStamp };
  }
  wheelBurst.last = event.timeStamp;
  if (captured) event.preventDefault();
  if (anglerOuting()) {
    if (campaignViewport.contains(event.target) && deliberate) {
      event.preventDefault();
      if (!gameBlocked() && state?.stage === 'seek') nudgeDepth(y * .54);
    }
    return;
  }
  if (captured && deliberate && wheelBurst.browsing && browsingDepth(phase)) nudgeDepth(y * .54);
  if (!captured || !deliberate || busy || !event.cancelable
    || wheelBurst.phase !== phase || wheelBurst.direction !== direction || wheelBurst.version !== state?.version) {
    wheelBurst.phase = undefined;
    return;
  }
  wheelBurst.distance += Math.abs(y);
  if (wheelBurst.distance >= (deltaMode === 1 ? wheelLinePx : wheelThreshold)) {
    const { distance, started } = wheelBurst;
    // Wheel events don't identify the hardware. Treat a single coarse packet
    // as a notch; estimate the speed of smaller pixel packets from their onset.
    const pixelStroke = deltaMode === 0 && (distance < 48 || distance > Math.abs(y));
    const notch = deltaMode === 0 ? 100 : deltaMode === 1 ? 3 * wheelLinePx : innerHeight;
    const effort = pixelStroke
      ? effortFromSpeed(distance, Math.max(32, event.timeStamp - started + 16))
      : 1 + Math.max(0, distance / notch - 1) * .4;
    // Do not rearm until the stream goes quiet, including through a phase change.
    wheelBurst.phase = undefined;
    workLine(phase, direction, effort);
  }
}, { capture: true, passive: false });

window.addEventListener('touchstart', event => {
  if (mode !== 'campaign' || anglerOuting()) return;
  if (event.touches.length !== 1) {
    lineTouch = lurePress = undefined;
    return;
  }
  const phase = campaignInputPhase(event.target);
  const point = event.touches[0];
  lineTouch = phase && { phase, version: state.version, id: point.identifier, x: point.clientX, y: point.clientY,
    lastY: point.clientY, started: event.timeStamp, moved: false };
}, { capture: true, passive: true });
window.addEventListener('touchmove', event => {
  const touch = lineTouch;
  if (!touch) return;
  const point = event.touches[0];
  if (event.touches.length !== 1 || !event.cancelable || point.identifier !== touch.id) {
    lineTouch = undefined;
    return;
  }
  const x = point.clientX - touch.x;
  const y = point.clientY - touch.y;
  if (!touch.moved && Math.hypot(x, y) < touchSlop) return;
  if (!touch.moved && Math.abs(y) <= Math.abs(x) * 1.3) {
    lineTouch = undefined;
    return;
  }
  event.preventDefault();
  touch.moved = true;
  lurePress = undefined;
  if (browsingDepth(touch.phase) && browsingDepth(campaignInputPhase(event.target))) {
    nudgeDepth((point.clientY - touch.lastY) * .68);
  }
  touch.lastY = point.clientY;
}, { capture: true, passive: false });
window.addEventListener('touchend', event => {
  const touch = lineTouch;
  lineTouch = undefined;
  const point = event.changedTouches[0];
  if (!touch?.moved || event.touches.length || point?.identifier !== touch.id) return;
  event.preventDefault();
  if (touch.version !== state?.version || touch.phase !== lineGesturePhase()) return;
  const x = point.clientX - touch.x;
  const y = point.clientY - touch.y;
  if (Math.abs(y) < swipeThreshold || Math.abs(y) <= Math.abs(x) * 1.3) return;
  const effort = effortFromSpeed(Math.abs(y), Math.max(80, event.timeStamp - touch.started));
  workLine(touch.phase, Math.sign(y), effort);
}, { capture: true, passive: false });
window.addEventListener('touchcancel', () => { lineTouch = lurePress = undefined; }, { capture: true });

campaignViewport.addEventListener('pointerdown', event => {
  if (!anglerOuting() || gameBlocked()) return;
  if (!event.isPrimary) {
    if (event.pointerType === 'touch') campaignPointer = undefined;
    return;
  }
  if (event.button !== 0
    || event.target.closest('button, a') || event.clientY >= tray.getBoundingClientRect().top
    || !['seek', 'bite', 'fight'].includes(state?.stage)) return;
  // The mouse event synthesized after a touch release can undo the focus
  // change made by a hook, reel, or landing in the pointerup handler.
  if (event.pointerType === 'touch') event.preventDefault();
  stopDepthMotion();
  campaignPointer = {
    id: event.pointerId, stage: state.stage, x: event.clientX, y: event.clientY,
    lastY: event.clientY, at: event.timeStamp, speed: 0, moved: false,
  };
  campaignViewport.setPointerCapture(event.pointerId);
  if (canHoldReel()) startReelHold(event.pointerId);
});
campaignViewport.addEventListener('pointermove', event => {
  const pointer = campaignPointer;
  if (pointer?.id !== event.pointerId || gameBlocked()) return;
  if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6) pointer.moved = true;
  if (!pointer.moved || pointer.stage !== 'seek' || state?.stage !== 'seek') return;
  const delta = event.clientY - pointer.lastY;
  pointer.speed = delta * 1000 / Math.max(10, event.timeStamp - pointer.at);
  pointer.lastY = event.clientY;
  pointer.at = event.timeStamp;
  grabCampaignDepth(depthPosition + delta);
});
campaignViewport.addEventListener('pointerup', event => {
  const pointer = campaignPointer;
  if (pointer?.id !== event.pointerId) return;
  const heldReel = reelHold?.source === event.pointerId;
  endReelHold(event.pointerId);
  campaignPointer = undefined;
  if (heldReel) return;
  if (gameBlocked()) return;
  if (!pointer.moved && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) <= 6) {
    if (state?.stage === 'seek') {
      if (!quietHole()) void perform('jig', { lure });
    } else if (['bite', 'fight'].includes(state?.stage)) void perform('reel');
  } else if (event.pointerType === 'touch' && pointer.stage === 'seek' && state?.stage === 'seek'
    && event.timeStamp - pointer.at < 85 && Math.abs(pointer.speed) > 180) {
    depthVelocity = Math.max(-680, Math.min(680, pointer.speed));
    depthAt = outingTime.now();
    depthFrame = outingTime.frame(coastCampaignDepth);
  }
});
for (const eventName of ['pointercancel', 'lostpointercapture']) {
  campaignViewport.addEventListener(eventName, event => {
    endReelHold(event.pointerId);
    if (campaignPointer?.id === event.pointerId) campaignPointer = undefined;
  });
}

window.addEventListener('resize', () => {
  if (outingTime.suspended) return;
  positionLine();
  updateSearch();
});
window.visualViewport?.addEventListener('scroll', updateSearch, { passive: true });
window.visualViewport?.addEventListener('resize', updateSearch);
const lineResize = new ResizeObserver(() => {
  if (anglerOuting() && !tray.hidden) {
    campaignViewport.style.setProperty('--tray-inset', `${campaignViewport.getBoundingClientRect().bottom - tray.getBoundingClientRect().top}px`);
  }
  if (usesLinePhysics()) updateSearch();
});
lineResize.observe(lake);
lineResize.observe(tray);
slots.forEach(slot => slot.addEventListener('click', () => {
  if (gameBlocked() || slot.hidden || slot.disabled || state?.stage !== 'seek') return;
  lure = slot.dataset.lure;
  render();
  positionLine();
}));
reelUp.addEventListener('click', () => {
  if (gameBlocked() || reelUp.hidden || reelUp.disabled) return;
  run.waterJig = undefined;
  jigAt = -Infinity;
  stopDepthMotion();
  nudgeDepth(-depthPosition);
});

async function saveLanding(current) {
  if (mode !== 'campaign') return;
  const key = `${outingId}:${state.index}`;
  const speciesId = state.fish?.id;
  if (!['pending', 'closed-day', 'conflict'].includes(catchSaveState)) catchSaveState = 'unsaved';
  try {
    const location = mode === 'campaign' && state.hole
      ? { dayId: campaignDayId, cellId: state.hole.id, fishKey: state.activeFishKey } : {};
    const result = await saveLandingWithRecovery({ type: 'award', key, outcome: state.stage, catch: state.catch, speciesId, mode, saveEpoch: outingSaveEpoch, ...location }, () => { catchSaveState = 'pending'; });
    if (current !== generation) return;
    if (['stale-day', 'hole-fish-gone'].includes(result.status)) {
      catchSaveState = result.status === 'stale-day' ? 'closed-day' : 'conflict';
      catchSaveFailed = true;
      return;
    }
    if (result.status === 'stale-save') {
      leave({ next: 'outings' });
      showOutingPicker(undefined, 'This save was restarted. Choose an outing to fish again.');
      return;
    }
    if (!['awarded', 'duplicate-award'].includes(result.status)) throw new Error('Catch save rejected.');
    profile = result.profile;
    if (result.milestoneReached) campaignMilestoneNotice = true;
    catchSaveFailed = false;
    catchSaveState = 'saved';
    settledCatch = {
      key, speciesId, xp: mode === 'campaign' ? profile.awards[key] : 0,
      level: campaignProgress(profile).level,
      fish: profile.landedFish?.[key] ?? state.catch,
    };
    document.dispatchEvent(new CustomEvent('fishing:catch-saved', { detail: { mode, key, speciesId, profile, milestoneReached: result.milestoneReached === true } }));
  } catch {
    if (current === generation) catchSaveFailed = true;
  }
}

function finishTutorialLanding() {
  stopOutingClock();
  outingTime.cancel(swimFrame);
}

// Start only this receipt's art after the catch is saved. The lift provides
// time to fetch and decode it, but skip, reduced motion and save never wait.
function warmCatchArt(speciesId) {
  const shortDialog = innerWidth >= 541 && innerHeight <= 760 &&
    !(innerHeight <= 460 && matchMedia('(orientation: landscape)').matches);
  const phone = Math.min(innerWidth, 950, shortDialog ? 1.2 * innerHeight : Infinity) - 4 <= 540;
  const variant = phone ? 'phone' : 'desktop';
  const art = ['water-texture.png', 'title.png', 'saved.png', 'action.png',
    `bryan-${variant}.png`, `plaque-${variant}.png`,
    speciesId === 'pike' ? `mount-${variant}.png` : 'wooden-mount.webp'];
  for (const file of art) {
    const image = new Image();
    image.src = `./assets/fishing/catch-showcase/${file}`;
    image.decode().catch(() => {});
  }
}

function presentLanding() {
  const practice = mode === 'practice';
  const fish = practice ? state.catch : settledCatch?.fish;
  if (tutorial || catchSaveFailed || !fish) return Promise.resolve();
  const speciesId = practice ? state.fish.id : settledCatch.speciesId;
  if (!practice) warmCatchArt(speciesId);
  // The showcase itself is the immediate result when the player prefers still visuals.
  if (!practice && reducedMotion()) return Promise.resolve();
  const measuredLength = Number(fish.length);
  const length = Number.isFinite(measuredLength) && measuredLength > 0 ? measuredLength : 12;
  const holeDiameter = 8;
  // The opening spans 60% of the ice art. The fish frame spans 60% of the scene,
  // with the painted fish taking up about 86% of that frame.
  landingBeat.style.setProperty('--landing-ice-scale', .86 * holeDiameter / length);
  landingBeat.dataset.species = speciesId;
  landingBeat.dataset.fishKey = state.activeFishKey ?? '';
  landingBeat.toggleAttribute('data-showcase-landing', !practice);
  landingBeat.toggleAttribute('data-still', reducedMotion());
  const picture = landingBeat.querySelector('.fishing-landing-fish');
  picture.innerHTML = target?.innerHTML || illustratedFish(speciesId, 'swim');
  const [mouthX, mouthY] = fishMouths[speciesId];
  landingBeat.style.setProperty('--landing-mouth-x', `${mouthX * 100}%`);
  landingBeat.style.setProperty('--landing-mouth-y', `${mouthY * 100}%`);
  landingBeat.style.setProperty('--landing-mouth-x-number', mouthX);
  picture.classList.toggle('gilded', Boolean(fish.gilded));
  landingBeat.querySelector('[data-landing-label]').textContent = `${fish.name} · ${fish.length} in · ${fish.grade} · ${practice ? 'Practice only' : 'Saved'}`;
  landingBeat.querySelector('[data-landing-continue]').textContent = !practice ? 'Skip to catch' : 'Continue';
  landingBeat.hidden = false;
  landingBeat.showModal();
  return new Promise(resolve => {
    let timer, releaseHidden;
    const onVisibility = () => {
      if (document.hidden) releaseHidden ??= acquireSuspension();
      else { releaseHidden?.(); releaseHidden = undefined; }
    };
    const finish = () => {
      outingTime.cancel(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseHidden?.();
      landingBeat.hidden = true;
      resolve();
    };
    document.addEventListener('visibilitychange', onVisibility);
    landingBeat.addEventListener('close', finish, { once: true });
    onVisibility();
    timer = outingTime.timeout(() => landingBeat.close(), 1400);
  });
}

async function persistLanding() {
  const current = generation;
  busy = true;
  render();
  await saveLanding(current);
  if (current !== generation) return;
  await presentLanding();
  if (current !== generation) return;
  busy = false;
  render();
  if (catchSaveFailed) action.focus({ preventScroll: true });
}

function anglerDepth() {
  // Convert the existing lake's screen-sized bands to stable fight distances.
  // The same hole and specimen fight the same way on desktop and on a phone.
  const depthBand = state?.fish?.depth ?? 0;
  return 410 + depthBand * 175 + (state?.fish?.y ?? 0);
}

async function perform(move, input = {}, { reelEffort, keepDepth } = {}) {
  if (busy || outingTime.suspended || !state || (move === 'jig' && tipOccupiesHole())) return;
  if (move === 'jig' && anglerOuting() && !rigSubmerged()) return;
  if (move === 'next') {
    campaignMilestoneNotice = false;
    settledCatch = undefined;
    if (anglerOuting() && run?.campaign) {
      if (mode === 'campaign') run.campaign.anglerRanks = anglerSkillRanks(profile);
      resetDepth();
    }
  }
  const prior = state;
  if (anglerOuting() && move === 'reel' && state.stage === 'bite') {
    const elapsed = outingTime.dateNow() - biteAt;
    if (elapsed > state.window.until) hookWindowMissed = true;
    if (elapsed < state.window.from) earlyHookFeedback = elapsed >= state.window.from - state.window.buffer
      ? 'Got it. Wait for the hook cue.' : 'Too early. Wait for the hook cue.';
  }
  const focused = document.activeElement;
  const current = generation;
  if (move === 'jig') {
    hookWindowMissed = false;
    if (mode === 'campaign' && depthFrame && !keepDepth) {
      depthGoal = depthPosition;
      cameraPanAt = outingTime.now();
    }
    if (usesLinePhysics()) jigFishingLine();
    else {
      bobber.classList.remove('is-jigging');
      void bobber.offsetWidth;
      bobber.classList.add('is-jigging');
    }
    target?.classList.remove('is-curious');
    if (target) void target.offsetWidth;
    target?.classList.add('is-curious');
  }
  busy = true;
  render();
  const sentAt = outingTime.now();
  const appliedAt = outingTime.dateNow();
  let serverNow;
  try {
    let result;
    if (!token && mode === 'campaign' && anglerOuting() && !tutorial && move === 'jig' && !run.committed) {
      // Apply to a copy first: rejected input never consumes a receipt.
      const random = run.campaignReelRandom;
      delete run.campaignReelRandom;
      let trial;
      try { trial = structuredClone(run); } finally { run.campaignReelRandom = random; }
      trial.campaignReelRandom = random;
      const nextState = apply(trial, { action: move, ...input }, appliedAt,
        { campaignElapsedMs: outingElapsed(), reelEffort, depthPx: anglerDepth() });
      const receipt = await applyProfile({ type: 'commit-attempt', dayId: campaignDayId,
        key: `${outingId}:${trial.index}`, index: trial.index });
      if (!['attempt-committed', 'attempt-current'].includes(receipt.status)) {
        throw new Error('This outing changed in another tab. Return to the map to continue.');
      }
      profile = receipt.profile;
      run = trial;
      attemptNoticeUntil = outingTime.now() + 1600;
      result = { state: nextState };
    } else {
      result = token
        ? await api(move, { ...input, version: state.version })
        : { state: apply(run, { action: move, ...input }, appliedAt, { campaignElapsedMs: outingElapsed(), reelEffort, depthPx: anglerOuting() ? anglerDepth() : undefined }) };
    }
    if (current !== generation) return;
    ({ state, serverNow } = result);
    if (mode === 'campaign') {
      if (state.stage === 'landed' && prior.stage !== 'landed') {
        tutorialAudio.stop();
        tutorialAudio.play('landed');
      } else if (state.reaction === 'slipped-hook' && prior.stage === 'bite') {
        tutorialAudio.play('miss');
      } else if (state.fight) {
        if (state.fight.remaining < prior.fight?.remaining) tutorialAudio.play('reel');
        hearFight(state.fight);
      }
    }
    if (mode === 'campaign' && !anglerOuting()) {
      if (prior.stage === 'fight' && state.stage === 'fight' && (move === 'reel' || move === 'loosen')) {
        kickLine(move, reelEffort);
      }
      if (move === 'reel' && state.fight && state.fight.remaining < prior.fight?.remaining && !reducedMotion()) {
        reelMotion = { from: prior.fight, at: sentAt };
      } else if (state.stage !== 'fight') reelMotion = undefined;
    }
    practiceError = undefined;
    if (move === 'jig' && state.reaction === 'wrong-lure') moveFishAway();
    if (usesLinePhysics() && state.stage === 'landed' && prior.stage !== 'landed') {
      if (tutorial) finishTutorialLanding();
      else {
        await saveLanding(current);
        if (current !== generation) return;
        await presentLanding();
        if (current !== generation) return;
      }
    }
    if (mode === 'ranked' && state.stage === 'landed' && prior.stage !== 'landed') celebrateCatch(state.index + 2);
    if (state.index !== prior.index) dismissCelebration();
    if (state.stage === 'missed' || (state.stage === 'done' && prior.stage !== 'landed')) swimAway();
    else if (state.index !== prior.index) placeFish();
    if (prior.stage === 'fight' && state.stage !== 'fight') outingTime.cancel(fightFrame);
    if (audioTutorial() && state.stage === 'bite' && prior.stage !== 'bite') {
      tutorialAudio.play('jig');
      stopDepthMotion();
      cameraLag = 0;
      target = campaignSwimmers.get(0);
      if (target) {
        campaignSwimmers.delete(0);
        target.className = 'fishing-target is-biting';
        target.dataset.candidate = '0';
        const band = scenes[state.fish.depth].getBoundingClientRect();
        const fish = target.getBoundingClientRect();
        const water = lake.getBoundingClientRect();
        campaignBiteAnchor = {
          slot: 0, x: (fish.left + fish.width / 2 - water.left) / water.width,
          depth: Math.min(1, Math.max(0, (fish.top + fish.height / 2 - band.top) / band.height)),
        };
      }
      biteAt = appliedAt;
      clearBite();
      animateBite();
    } else if (state.stage === 'bite' && !state.hole) {
      if (usesLinePhysics()) fishToLure();
      biteAt = token ? sentAt : appliedAt;
      clearBite();
      animateBite();
    } else if (prior.stage === 'bite' && state.stage !== 'bite') {
      clearBite();
      if (state.hole && state.stage === 'seek') releaseCampaignSwimmer();
      if (usesLinePhysics() && state.stage === 'fight') {
        fightFrame = outingTime.frame(animateLineFight);
      }
    }
  } catch (error) {
    if (current !== generation) return;
    if (token) failed = true;
    else {
      practiceError = error.message;
      if (appliedAt >= run.expires) {
        state = { ...state, stage: 'done', fish: null, fight: null };
        clearBite();
        removeTarget();
        removeCampaignSwimmers();
      }
    }
  }
  busy = false;
  render();
  syncCountdown(serverNow);
  if (move === 'next' && state.stage === 'seek' && quietHole()) return mode === 'practice' ? begin('practice') : showLakeMap(true);
  if (audioTutorial() && state.stage === 'landed' && prior.stage !== 'landed') {
    status.tabIndex = -1;
    status.focus({ preventScroll: true });
    return;
  }
  if ((tutorial && ['landed', 'missed', 'done'].includes(state.stage)) || focused === action || (move === 'upgrade' && skillRow.hidden)) focusPrimaryControl();
  if (focused === loosen) (loosen.disabled || loosen.hidden ? action : loosen).focus({ preventScroll: true });
}

function loosenLine(effort) {
  if (!gameBlocked() && !loosen.disabled && state?.stage === 'fight') void perform('loosen', {}, { reelEffort: effort });
}
loosen.addEventListener('click', () => loosenLine());

let actionActivationStage;
function rememberAction() {
  actionActivationStage = state?.stage;
  jigActivation = state?.stage === 'seek';
  fightActivation = usesLinePhysics() && state?.stage === 'fight';
}
action.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0) rememberAction();
});
action.addEventListener('pointercancel', () => { jigActivation = fightActivation = false; actionActivationStage = undefined; });
action.addEventListener('keydown', event => {
  if (!event.repeat && ['Enter', ' '].includes(event.key)) rememberAction();
});
async function activatePrimary(reelEffort) {
  if (gameBlocked() || action.disabled || !state) return;
  const startedBeforeMiss = jigActivation || fightActivation;
  const changedStage = actionActivationStage !== undefined && actionActivationStage !== state.stage;
  actionActivationStage = undefined;
  jigActivation = fightActivation = false;
  if (changedStage) return;
  if (startedBeforeMiss && (['missed', 'done'].includes(state.stage) || (state.hole && state.stage === 'bite'))) return;
  if (audioTutorial() && state.stage === 'landed' && tutorialAudioMode === 'untimed') return startTimedCatch();
  if (tutorial && state.stage === 'landed') return finishTutorial();
  if (tutorial && ['missed', 'done'].includes(state.stage)) return begin('tutorial');
  if (failed || state.stage === 'done' || expiredCampaignCatch()) {
    if (!failed && mode === 'campaign') {
      if (!await finishCampaignDay()) { setStatus('Couldn’t end the day. Try again.'); return; }
      if (tray.hidden || (state?.stage !== 'done' && !expiredCampaignCatch())) return;
      leave({ next: 'recap' });
      return showCampaignRecap(profile);
    }
    if (failed) return leave({ next: 'practice' });
    return begin(mode);
  }
  if (usesLinePhysics() && state.stage === 'landed' && catchSaveFailed) {
    if (!catchNeedsReview()) return persistLanding();
    leave({ next: 'outings' });
    return showLakeMap(false, undefined, undefined, { notice: 'Your previous catch is still pending recovery.' });
  }
  if (mode === 'practice' && ['landed', 'missed'].includes(state.stage)) return begin('practice');
  if (state.stage === 'seek' && quietHole()) return mode === 'practice' ? begin('practice') : showLakeMap(true);
  if (state.stage === 'seek' && anglerOuting() && !rigSubmerged()) return nudgeDepth(95);
  if (state.stage === 'seek' && !state.hole && !fishInView()) return updateSearch();
  const fightMove = anglerOuting() || (usesLinePhysics() && !state.fight?.pullUp) ? 'reel' : 'lift';
  const move = { seek: 'jig', bite: 'reel', fight: fightMove, landed: 'next', missed: 'next' }[state.stage];
  return perform(move, move === 'jig' ? { lure } : {}, { reelEffort });
}
let reelHold, heldActionClick;
const canHoldReel = () => !tray.hidden && !dialogOpen() && !outingTime.suspended &&
  anglerOuting() && state?.stage === 'fight' && run?.campaign?.assists?.hold;

function endReelHold(source) {
  if (!reelHold || (source !== undefined && reelHold.source !== source)) return;
  clearInterval(reelHold.timer);
  reelHold = undefined;
}
function startReelHold(source) {
  if (reelHold || !canHoldReel()) return;
  const reel = () => {
    if (!canHoldReel()) { endReelHold(source); return; }
    if (!busy) void perform('reel');
  };
  reelHold = { source, timer: setInterval(reel, 155) };
  reel();
}
action.addEventListener('pointerdown', event => {
  heldActionClick = event.isPrimary && event.button === 0 && canHoldReel();
  if (heldActionClick) {
    action.setPointerCapture(event.pointerId);
    startReelHold(event.pointerId);
  }
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  action.addEventListener(name, event => endReelHold(event.pointerId));
}
window.addEventListener('keyup', event => { if (event.key.toLowerCase() === 'r') endReelHold('keyboard'); });
window.addEventListener('blur', () => endReelHold());
action.addEventListener('click', event => {
  if (event.detail && heldActionClick) { heldActionClick = false; return; }
  if (!audioTutorial() && event.detail && !anglerOuting() && mode === 'campaign' && state?.stage === 'bite') return lureAction.focus({ preventScroll: true });
  void activatePrimary();
});
campaignViewport.addEventListener('click', event => {
  if (anglerOuting() || !event.detail || lureAction.contains(event.target) || event.target.closest('button, a') || lineGesturePhase() !== 'hook') return;
  const elapsed = outingTime.dateNow() - biteAt;
  if (elapsed < state.window.from || elapsed > state.window.until) return;
  missedJigAt = outingTime.dateNow();
  showPracticeBite(elapsed);
});
lureAction.addEventListener('pointerdown', event => {
  lurePress = undefined;
  if (!event.isPrimary || event.button !== 0) return;
  const phase = lineGesturePhase();
  const elapsed = phase === 'hook' ? outingTime.dateNow() - biteAt : 0;
  if (phase === 'hook') {
    const box = lureAction.getBoundingClientRect();
    if (Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) > box.width / 2) {
      missedJigAt = outingTime.dateNow();
      showPracticeBite(elapsed);
      return;
    }
    // The moving target can leave the pointer before release. Judge aim at contact.
    lureAction.setPointerCapture(event.pointerId);
  }
  lurePress = { phase, elapsed, version: state?.version, x: event.clientX, y: event.clientY };
});
window.addEventListener('pointermove', event => {
  if (lurePress && Math.hypot(event.clientX - lurePress.x, event.clientY - lurePress.y) > 5) lurePress = undefined;
});
lureAction.addEventListener('pointercancel', () => { lurePress = undefined; });
lureAction.addEventListener('pointerup', () => {
  const started = lurePress;
  if (started?.phase !== 'hook') return;
  lurePress = undefined;
  if (lineGesturePhase() === 'hook' && started.version === state.version && started.elapsed >= state.window.from) {
    void activatePrimary();
  }
});
lureAction.addEventListener('click', event => {
  const phase = lineGesturePhase();
  const started = lurePress;
  lurePress = undefined;
  if (event.detail && (phase === 'hook' || started?.phase !== phase)) return;
  if (phase === 'jig' || (phase === 'hook' && outingTime.dateNow() - biteAt >= state.window.from)) {
    void activatePrimary();
  }
});
for (const button of skillRow.children) {
  button.addEventListener('click', () => { if (!gameBlocked() && !button.disabled && state?.stage === 'landed') void perform('upgrade', { skill: button.dataset.skill }); });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const current = generation;
  const submit = form.querySelector('button');
  submit.disabled = true;
  try {
    if ((await loadProfile()).cheats?.enabled) { setStatus('Dev mode saves cannot post scores.'); return; }
    if (current !== generation) return;
    const result = await api('submit', { nickname: new FormData(form).get('nickname'), version: state.version });
    if (current !== generation) return;
    state = result.state;
    board.replaceChildren(...result.board.map(row => {
      const li = document.createElement('li');
      li.textContent = `${row.nickname} · ${row.score} pts`;
      return li;
    }));
    board.hidden = false;
    render();
    setStatus('Score posted.');
  } catch {
    if (current === generation) setStatus('Score could not be confirmed. Try posting again.');
  } finally {
    submit.disabled = false;
  }
});


const mapButton = document.createElement('button');
mapButton.type = 'button';
mapButton.dataset.openMap = '';
mapButton.innerHTML = `${icon('move-hole')}<span>Move hole</span>`;
mapButton.hidden = true;
exit.after(mapButton);
const tipButton = createTipButton();
gearButton.after(tipButton);

let tipAnnouncement = '';
function clearTipAnnouncement() {
  if (tipAnnouncement && announcement.textContent === tipAnnouncement) announcement.textContent = '';
  tipAnnouncement = '';
}

function refreshTipUp(elapsed) {
  line.style.visibility = tipOccupiesHole() ? 'hidden' : '';
  tipButton.hidden = mode !== 'campaign' || tutorial || !state?.hole || !profile?.day || state.stage === 'done';
  iceTip.hidden = tipButton.hidden || profile.day.tipUp?.cellId !== state.hole.id;
  if (tipButton.hidden || !profile?.day?.tipUp) clearTipAnnouncement();
  if (tipButton.hidden) return;
  const tip = profile.day.tipUp;
  iceTip.toggleAttribute('data-raised', Boolean(tip && elapsed >= tip.flagAt));
  if (showTipButton(tipButton, tip, elapsed, busy || state.stage !== 'seek' || catchSaveFailed)) {
    if (tipOccupiesHole()) setStatus(flagCue);
    tipAnnouncement = 'Flag up at ' + tip.cellId + '! Pull the tip-up line.';
    announcement.textContent = tipAnnouncement;
    void saveCampaignClock(elapsed);
  }
}

tipButton.addEventListener('click', () => {
  if (gameBlocked() || tipButton.disabled || tipButton.hidden) return;
  const open = () => {
    clearTipAnnouncement();
    const release = acquireSuspension();
    const elapsed = outingElapsed();
    const current = generation;
    openTipUp({ hole: state.hole, profile, elapsed, audio: tutorialAudio, reduced: reducedMotion(),
      save: async (type, id, bait) => {
        const result = await applyProfile({ type, id: id ?? createSaveId(), bait, dayId: campaignDayId,
          saveEpoch: outingSaveEpoch, elapsedMs: elapsed, cellId: state.hole.id,
          // A jig pays immediately. Setup can happen while that rod attempt
          // is still seeking, before the run advances to its next index.
          index: run.index + Number(Boolean(run.committed)) });
        if (current !== generation) throw Error('Outing changed');
        if (['tip-set', 'tip-cleared', 'awarded'].includes(result.status)) profile = result.profile;
        if (result.status === 'awarded') {
          const fish = profile.landedFish[result.key];
          run.index = profile.day.attempts.length;
          run.score += fish.points;
          run.version++;
          if (!run.discoveries.some(item => item.fish === fish.name)) run.discoveries.push({ fish: fish.name, lure: fish.lure });
          if (run.index === run.encounters.length) {
            run.stage = 'done';
            run.cue = 'Outing complete.';
          }
          state = publicRun(run);
          // The receipt suspends normal rendering. Refresh only the visible
          // underlay after the save, without opening other outcome panels.
          renderRunProgress();
          refreshTipUp(outingElapsed());
          if (state.stage === 'done') {
            tackleRack.hidden = true;
            outingTimeLabel.hidden = true;
          }
          setStatus(state.stage === 'done' ? 'Outing complete.' : 'Tip-up catch saved.');
          document.dispatchEvent(new CustomEvent('fishing:catch-saved', { detail: { mode, key: result.key,
            speciesId: fish.speciesId, profile, milestoneReached: result.milestoneReached === true } }));
        }
        return result;
      },
      onClose: () => {
        release();
        if (current !== generation) return;
        render();
        if (state.stage === 'done') focusPrimaryControl();
        else tipButton.focus({ preventScroll: true });
      },
    });
  };
  if (!profile.day.tipUp) endAttemptIfNeeded(() => { run.waterJig = undefined; resetDepth(); open(); });
  else if (outingElapsed() >= profile.day.tipUp.flagAt) endAttemptIfNeeded(open);
  else open();
});
const tutorialReplay = document.createElement('button');
tutorialReplay.type = 'button';
tutorialReplay.dataset.tutorialReplay = '';
tutorialReplay.textContent = 'Replay tutorial';
tutorialReplay.hidden = true;
mapButton.after(tutorialReplay);
tutorialReplay.addEventListener('click', () => {
  if (!tutorial || gameBlocked()) return;
  void begin('tutorial').then(focusPrimaryControl);
});

const reviewButton = document.createElement('button');
reviewButton.type = 'button';
reviewButton.dataset.reviewSounds = '';
reviewButton.textContent = 'Review sounds';
reviewButton.hidden = true;
tutorialReplay.after(reviewButton);

const audioLesson = document.createElement('dialog');
audioLesson.className = 'fishing-frame fishing-audio-lesson';
audioLesson.setAttribute('aria-labelledby', 'audio-lesson-title');
const examples = [
  ['bite', 'Bite. Wait'], ['hook', 'Two clicks. Set the hook'],
  ['slack', 'Slack. Reel in'], ['balanced', 'Balanced. Reel'],
  ['tight', 'Tight. Loosen'], ['lift', 'At the hole. Pull up'],
  ['miss', 'Missed hook. Try again'], ['landed', 'Splash. Fish landed'],
];
audioLesson.innerHTML = `<nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" class="fishing-back" data-close-audio>Back to fishing</button></nav><h2 id="audio-lesson-title" tabindex="-1">Learn the fishing sounds</h2>
  <div class="fishing-audio-content"><p>These cues teach the line tension fight. Try an untimed catch first, then a timed catch. Loosen a tight line and Pull up at the hole. On a keyboard, use J to jig, R to hook or reel, and L to loosen.</p>
  <div class="fishing-audio-examples">${examples.map(([key, label]) =>
    `<button type="button" data-audio-example="${key}">${label}</button>`).join('')}</div>
  <p><label><input type="checkbox" data-fishing-sound> Game sound</label></p>
  <p><label>Lake ambience <select data-fishing-ambience><option value="standard">Standard</option>
    <option value="quiet">Quiet</option><option value="off">Off</option></select></label></p>
  <p role="status" data-audio-message></p></div>
  <footer class="fishing-frame-footer" hidden><button type="button" data-untimed-again hidden>Return to untimed practice</button></footer>`;
tray.after(audioLesson);
const soundCheck = audioLesson.querySelector('[data-fishing-sound]');
const ambienceSelect = audioLesson.querySelector('[data-fishing-ambience]');
const audioMessage = audioLesson.querySelector('[data-audio-message]');

function resumeTutorialAudio() {
  const request = ++audioRequest;
  void tutorialAudio.unlock().then(ready => {
    if (request !== audioRequest || !audioTutorial() || outingTime.suspended || tray.hidden) return;
    if (ready && state?.stage !== 'landed') tutorialAudio.startLake();
    updateTutorialAnnouncements();
  });
}

function showSoundLesson(opener) {
  reviewOpener = opener;
  reviewRelease ??= acquireSuspension();
  soundCheck.checked = audioSettings.sound;
  ambienceSelect.value = audioSettings.ambience;
  audioMessage.textContent = '';
  audioLesson.querySelector('[data-close-audio]').textContent = settings.contains(opener) ? 'Back to Settings' :
    state?.stage === 'seek' && tutorialAudioMode === 'untimed' ? 'Start untimed practice' : 'Back to fishing';
  audioLesson.querySelector('[data-untimed-again]').hidden = settings.contains(opener) || !tutorial || tutorialAudioMode === 'untimed';
  audioLesson.querySelector('footer').hidden = audioLesson.querySelector('[data-untimed-again]').hidden;
  audioLesson.querySelector('[data-untimed-again]').textContent = tutorialAudioMode === 'timed' ? 'Return to untimed practice' : 'Start untimed cue practice';
  audioLesson.showModal();
  audioLesson.querySelector('h2').focus();
}

reviewButton.addEventListener('click', () => showSoundLesson(reviewButton));
function closeSoundLesson() {
  audioRequest++;
  tutorialAudio.stop();
  reviewRelease?.();
  reviewRelease = undefined;
  audioLesson.close();
  if (settings.open) renderSettings();
  if (!tray.hidden) render();
  if (reviewOpener !== action && !reviewOpener?.hidden) reviewOpener?.focus({ preventScroll: true });
  else if (!tray.hidden) focusPrimaryControl();
}
audioLesson.addEventListener('cancel', event => {
  event.preventDefault();
  closeSoundLesson();
});
audioLesson.querySelector('[data-untimed-again]').addEventListener('click', () => {
  previewLesson = 'untimed';
  closeSoundLesson();
  if (pause.open) {
    pause.addEventListener('close', () => { void begin('tutorial').then(focusPrimaryControl); }, { once: true });
    pause.close();
  } else void begin('tutorial').then(focusPrimaryControl);
});
audioLesson.querySelector('[data-close-audio]').addEventListener('click', () => {
  void tutorialAudio.unlock();
  closeSoundLesson();
});
audioLesson.addEventListener('click', async event => {
  const sample = event.target.closest('[data-audio-example]');
  if (!sample) return;
  const request = ++audioRequest;
  const ready = await tutorialAudio.unlock();
  if (request !== audioRequest || !audioLesson.open) return;
  if (ready) {
    audioMessage.textContent = '';
    tutorialAudio.play(sample.dataset.audioExample, { preview: true });
  } else {
    audioMessage.textContent = audioSettings.sound ? 'Sound is unavailable. You can still practise with the text cues.' : 'Game sound is off.';
  }
});
function applyAudioPreferences(sound, ambience) {
  audioRequest++;
  audioSettings.sound = sound;
  audioSettings.ambience = ambience;
  tutorialAudio.configure();
  try { localStorage.setItem(audioSettingsKey, JSON.stringify(audioSettings)); } catch { /* Optional preferences. */ }
}
audioLesson.addEventListener('change', () => applyAudioPreferences(soundCheck.checked, ambienceSelect.value));

const settings = document.createElement('dialog');
settings.className = 'fishing-picker fishing-frame fishing-settings';
settings.setAttribute('aria-labelledby', 'fishing-settings-title');
const cheatLabels = {
  instant: ['Instant catch', 'A successful hook lands the fish.'],
  easy: ['Easy reel', 'Every reel tap winds in line.'],
  fast: ['Faster reel', 'Wind in line faster.'],
  hold: ['Hold to reel', 'Hold the water, Reel, or R to keep winding.'],
  unlimited: ['Unlimited coins', 'Shop purchases cost you no coins.'],
};
settings.innerHTML = `
  <nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" class="fishing-back" data-settings-close>Back</button></nav>
  <h2 id="fishing-settings-title" tabindex="-1">Settings</h2>
  <div class="fishing-settings-grid">
    <section class="fishing-settings-card fishing-settings-journey" data-settings-journey hidden>
      <h3>Outing</h3>
      <button type="button" data-settings-action="controls">Controls</button>
      <p data-settings-consequence></p>
      <div class="fishing-settings-exits">
        <button type="button" data-settings-action="leave">Leave outing</button>
        <button type="button" data-settings-action="end-day">End day</button>
        <button type="button" data-settings-action="end-game">End game</button>
      </div>
    </section>
    <section class="fishing-settings-card">
      <h3>Sound</h3>
      <label><input type="checkbox" data-settings-sound> Game sound</label>
      <label>Lake ambience <select data-settings-ambience><option value="standard">Standard</option><option value="quiet">Quiet</option><option value="off">Off</option></select></label>
      <button type="button" data-settings-lesson aria-describedby="settings-cue-description">Sound and cue practice</button>
      <p id="settings-cue-description">Preview the line tension cues here.</p>
    </section>
    <section class="fishing-settings-card fishing-settings-dev">
      <h3>Dev mode</h3>
      <p data-cheat-note>Enabling Dev mode permanently marks this save. Assists apply in Campaign.</p>
      <button type="button" data-enable-cheats>Enable Dev mode</button>
      <fieldset data-cheat-options hidden><legend>Campaign assists</legend>
        ${cheatOptions.map(id => `<label><input type="checkbox" data-cheat-option="${id}"><span><strong>${cheatLabels[id][0]}</strong><small>${cheatLabels[id][1]}</small></span></label>`).join('')}
        <button type="button" data-unlock-gear>Unlock all gear</button>
      </fieldset>
    </section>
    <section class="fishing-settings-card fishing-settings-reset">
      <h3>Reset progress</h3>
      <p>Start a fresh game on this browser. Sound preferences carry over.</p>
      <button type="button" data-start-over>Start over</button>
    </section>
  </div>
  <p data-settings-message role="status"></p>`;
const confirmSettings = document.createElement('dialog');
confirmSettings.className = 'fishing-picker fishing-frame fishing-settings-confirm';
confirmSettings.setAttribute('aria-labelledby', 'fishing-settings-confirm-title');
confirmSettings.innerHTML = `<h2 id="fishing-settings-confirm-title"></h2><p></p>
  <div><button type="button" autofocus data-settings-keep>Cancel</button>
  <button type="button" data-settings-confirm></button></div>`;
tray.after(settings, confirmSettings);
let settingsProfile, settingsOpener, settingsBusy, settingsCommand;
const settingsSound = settings.querySelector('[data-settings-sound]');
const settingsAmbience = settings.querySelector('[data-settings-ambience]');
const settingsMessage = settings.querySelector('[data-settings-message]');
const confirmControl = confirmSettings.querySelector('[data-settings-confirm]');

function renderSettings() {
  const cheats = settingsProfile?.cheats;
  settingsSound.checked = audioSettings.sound;
  settingsAmbience.value = audioSettings.ambience;
  const enable = settings.querySelector('[data-enable-cheats]');
  enable.hidden = Boolean(cheats?.enabled);
  enable.disabled = settingsBusy || !settingsProfile;
  settings.querySelector('[data-cheat-note]').textContent = cheats?.enabled
    ? 'Dev mode is on. Start over to return to regular play.'
    : 'Enabling Dev mode permanently marks this save. Assists apply in Campaign.';
  const options = settings.querySelector('[data-cheat-options]');
  options.hidden = !cheats?.enabled;
  options.disabled = settingsBusy;
  for (const input of options.querySelectorAll('input')) input.checked = Boolean(cheats?.[input.dataset.cheatOption]);
  const unlock = settings.querySelector('[data-unlock-gear]');
  unlock.disabled = shopItems.every(item => settingsProfile?.owned.includes(item.id));
  unlock.textContent = unlock.disabled ? 'All gear owned' : 'Unlock all gear';
  settings.querySelector('[data-start-over]').disabled = settingsBusy || !settingsProfile;
}
async function showSettings(opener) {
  if (settings.open) return;
  settingsOpener = opener;
  settingsProfile = undefined;
  settingsMessage.textContent = '';
  settings.querySelector('[data-settings-close]').textContent = pause.contains(opener) ? 'Back to Pause' : 'Back to outings';
  const fromPause = pause.open && pause.contains(opener);
  settings.querySelector('[data-settings-journey]').hidden = !fromPause;
  settings.querySelector('[data-settings-action="end-day"]').hidden = !fromPause || pause.querySelector('[data-pause-end]').hidden;
  settings.querySelector('[data-settings-consequence]').textContent = fromPause ? pause.querySelector('#pause-day-consequence').textContent : '';
  renderSettings();
  settings.showModal();
  settings.querySelector('h2').focus();
  try {
    const saved = await loadProfile();
    if (!settings.open || settingsOpener !== opener) return;
    settingsProfile = saved;
    renderSettings();
  } catch { settingsMessage.textContent = 'Couldn’t read the save. Reopen Settings to try again.'; }
}
settings.addEventListener('close', () => { settingsOpener?.focus({ preventScroll: true }); });
settings.addEventListener('cancel', event => { if (settingsBusy) event.preventDefault(); });
confirmSettings.addEventListener('cancel', event => { if (settingsBusy) event.preventDefault(); });

function askSettings(command, title, message) {
  settingsCommand = command;
  confirmSettings.querySelector('h2').textContent = title;
  confirmSettings.querySelector('p').textContent = message;
  confirmControl.textContent = title.slice(0, -1);
  confirmSettings.showModal();
}
const outingConfirmations = {
  leave: ['Leave outing?', 'Leave this outing?'],
  'end-day': ['End day?', 'End this day?'],
  'end-game': ['End game?', 'Return to the site and keep this outing available?'],
};

function confirmOutingAction(action) {
  const [title, prompt] = outingConfirmations[action];
  const campaign = mode === 'campaign' && campaignDayId;
  const message = action === 'end-game'
    ? campaign ? prompt : 'Return to the site?'
    : campaign
      ? `${action === 'end-day' ? 'Pack your gear, then review your day.' : 'This ends your day and returns you to the game title.'}${run?.committed ? ' This releases the fish and ends the spent attempt.' : ''}`
      : [prompt, pause.querySelector('#pause-day-consequence').textContent].join(' ');
  askSettings({ type: 'outing-action', action }, title, message);
}

async function saveSettings(command) {
  if (settingsBusy || !settingsProfile) return;
  settingsBusy = true;
  renderSettings();
  if (command.type === 'cheat-option') settings.querySelector(`[data-cheat-option="${command.id}"]`).checked = command.enabled;
  try {
    if (command.type === 'start-over') {
      await landingRecovery;
      await clockWrite;
    }
    const saved = await applyProfile({ ...command, revision: settingsProfile.revision, saveEpoch: settingsProfile.saveEpoch });
    settingsProfile = saved.profile;
    if (confirmSettings.open) confirmSettings.close();
    if (saved.status === 'restarted') {
      if (pause.open) pause.close();
      settings.close();
      if (!tray.hidden) leave({ next: 'reset' });
      profile = undefined;
      if (!titleScreen.open) titleScreen.showModal();
      return;
    }
    if (saved.status === 'stale') {
      settingsMessage.textContent = 'The save changed. Review the current settings and try again.';
      return;
    }
    if (pause.open) {
      profile = saved.profile;
      if (anglerOuting() && run?.campaign) run.campaign.assists = { ...profile.cheats };
    }
    settingsMessage.textContent = saved.status === 'gear-unlocked' ? 'All gear is in your inventory.'
      : saved.status === 'cheats-enabled' ? 'Dev mode is on for this save.' : '';
  } catch {
    if (confirmSettings.open) confirmSettings.close();
    settingsMessage.textContent = 'Couldn’t update the save. Try again.';
  } finally {
    settingsBusy = false;
    renderSettings();
    if (settings.open && document.activeElement === document.body) settings.querySelector('h2').focus();
  }
}
settings.addEventListener('click', event => {
  if (settingsBusy) return;
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-settings-close')) settings.close();
  const action = button.dataset.settingsAction;
  if (action === 'controls' && pause.open) { settings.close(); showPausePanel('controls'); }
  if (pause.open && Object.hasOwn(outingConfirmations, action)) confirmOutingAction(action);
  if (button.hasAttribute('data-settings-lesson')) showSoundLesson(button);
  if (button.hasAttribute('data-enable-cheats')) askSettings({ type: 'enable-cheats' }, 'Enable Dev mode?', 'Dev mode changes the Campaign experience. It stays on until you start over with a fresh save.');
  if (button.hasAttribute('data-start-over')) askSettings({ type: 'start-over' }, 'Start over?', 'This erases fishing progress, catches, skills, coins, gear and Dev mode in this browser.');
  if (button.hasAttribute('data-unlock-gear')) void saveSettings({ type: 'unlock-gear' });
});
settings.addEventListener('change', event => {
  if (event.target === settingsSound || event.target === settingsAmbience) {
    applyAudioPreferences(settingsSound.checked, settingsAmbience.value);
  }
  if (event.target.matches('[data-cheat-option]')) void saveSettings({
    type: 'cheat-option', id: event.target.dataset.cheatOption, enabled: event.target.checked,
  });
});
confirmControl.addEventListener('click', () => {
  if (settingsCommand?.type === 'outing-action') {
    const action = settingsCommand.action;
    confirmSettings.close();
    if (settings.open) settings.close();
    confirmedOutingAction = true;
    pause.querySelector(`[data-action="${action}"]`)?.click();
    return;
  }
  void saveSettings(settingsCommand);
});
confirmSettings.querySelector('[data-settings-keep]').addEventListener('click', () => { if (!settingsBusy) confirmSettings.close(); });

function startTimedCatch() {
  previewLesson = 'timed';
  return begin('tutorial').then(focusPrimaryControl);
}

function finishTutorial() {
  leave({ next: 'map' });
  void showLakeMap(false, undefined, starterArea, { firstChoice: true });
}

mapButton.addEventListener('click', () => {
  if (gameBlocked() || mapButton.disabled) return;
  if (tutorial) return finishTutorial();
  endAttemptIfNeeded(() => void showLakeMap(true));
});
function showCampaignRecap(saved) {
  if (pendingGearPacking(saved ?? {})) {
    return openGearPacking(saved, {
      itemArt,
      onComplete: latest => {
        profile = latest;
        if (latest.day) return void showLakeMap(false, latest.day.id);
        showCampaignRecap(latest);
      },
      onExit: () => showOutingPicker(),
    });
  }
  if (!saved?.dayRecap) return showOutingPicker(undefined, 'This day ended in another tab.');
  openDayRecap(saved, {
    onMap: next => {
      const goal = campaignGoal(next);
      const occupied = new Set(campaignDayAnglers(next.day).map(angler => angler.cellId));
      const suggested = mapCells.find(cell => goal && cell.habitat === goal.habitat
        && (!goal.area || cell.area === goal.area) && !occupied.has(cell.id)
        && hasAreaAccess(next));
      selectedHole = suggested?.id ?? firstShoreHole;
      void showLakeMap(false, next.day.id);
    },
    onExit: () => showOutingPicker(),
    onShop: onClose => openShop({ onClose, backLabel: 'Back to recap' }),
    onSkills: onClose => openCampaignSkills({ onClose }),
  });
}

function releaseMap() { mapRelease?.(); mapRelease = undefined; }
async function showLakeMap(active, dayId = active ? campaignDayId : undefined, preferredArea, { firstChoice = false, focusShortcut, notice } = {}) {
  if (mapOpening) return;
  mapOpening = true;
  mapRelease ??= acquireSuspension();
  const current = generation;
  let loaded;
  try { loaded = dayId ? await loadProfile() : (await applyProfile({ type: 'begin-day' })).profile; }
  catch {
    releaseMap();
    const message = 'Couldn’t read your fishing day. Try opening the map again.';
    if (current === generation) {
      if (active) setStatus(message); else showOutingPicker(preferredArea, message);
    }
    return;
  } finally { mapOpening = false; }
  if (current !== generation) { releaseMap(); return; }
  profile = loaded;
  let pendingTravel, travelNotice = notice;
  if (!active && !dayId) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingTravelKey));
      if (saved && saved.dayId === profile.day?.id && saved.saveEpoch === (profile.saveEpoch ?? null)
        && mapCells.some(cell => cell.id === saved.cellId)
        && travelVehicles.some(vehicle => vehicle.id === saved.modeId)
        && typeof saved.tripId === 'string' && Number.isSafeInteger(saved.coins) && saved.coins >= 0) {
        const currentSpot = currentCampaignSpot(profile);
        const receipt = profile.travel?.receipts?.[saved.tripId];
        if (currentSpot && currentSpot.id !== saved.cellId && matchesTravelReceipt(receipt, saved)) {
          sessionStorage.removeItem(pendingTravelKey);
          travelNotice = newerArrivalNotice(currentSpot);
        } else {
          pendingTravel = saved;
        }
      } else if (saved) {
        sessionStorage.removeItem(pendingTravelKey);
        if (saved.dayId !== profile.day?.id || saved.saveEpoch !== (profile.saveEpoch ?? null)) {
          travelNotice = 'That trip was for an earlier fishing day or a different save. Choose a spot to start a new trip.';
        }
      }
    } catch { /* The Campaign can still open if the tab cannot read its journal. */ }
  }
  if (!active && (profile.dayRecap || pendingGearPacking(profile))) {
    releaseMap();
    return showCampaignRecap(profile);
  }
  function staleDay(status = 'stale-day') {
    releaseMap();
    if (active) leave({ next: 'outings' });
    const notice = status === 'stale-save'
      ? 'Your fishing save changed in another tab. The map shows the current save.'
      : 'The fishing day changed in another tab. The map shows the current day.';
    void showLakeMap(false, undefined, preferredArea, { notice });
  }
  const day = profile.day;
  if (dayId && day?.id !== dayId) return staleDay();
  if (preferredArea) {
    if (!day.opened.includes(selectedHole)) selectedHole = day.opened[0] ?? firstShoreHole;
  }
  const eligibleRoster = (cell, roster = profile.day.rosters[cell.id] ?? []) => {
    const candidates = active && run?.holes?.[cell.id]?.candidates;
    return candidates ? roster.filter(fish => candidates.some(candidate => candidate.key === fish.key
      && !candidate.motion?.fled && !candidate.motion?.flee)) : roster;
  };
  const questLead = saved => dailyQuestLead(saved, undefined, (cell, roster) => eligibleRoster(cell, roster ?? []));
  if (pendingTravel) selectedHole = pendingTravel.cellId;
  else if (!active && !dayId) selectedHole = currentCampaignSpot(profile)?.id ?? selectedHole;
  let unresolvedTravel = pendingTravel;
  openCampaignMap({ selected: selectedHole, pendingTravel, travelNotice,
    crossingStop: true,
    get permitOwned() { return hasAreaAccess(profile); },
    get newAngler() { return !profile.caughtSpecies.length && !day.opened.length && !currentCampaignSpot(profile); },
    hasAccess: (_area, cell) => Boolean(cell && day.readyStarter === cell.id) || hasAreaAccess(profile),
    firstChoice: firstChoice && !day.opened.length && !Object.keys(profile.catchLocations ?? {}).length,
    focusShortcut,
    get travelModes() { return travelOptions(profile); }, get equippedTravel() { return profile.travel?.equipped ?? 'walk'; },
    get currentSpot() { return currentCampaignSpot(profile); },
    get anglers() { return campaignDayAnglers(profile.day); },
    get questLead() { return questLead(profile); },
    reachedSpot: cellId => reachedCampaignSpot(profile, cellId),
    allTravelModes: travelVehicles, get travelCoins() { return profile.coins; },
    onTravelChange: async (type, vehicleId) => {
      const result = await applyProfile({ type, vehicleId, saveEpoch: profile.saveEpoch ?? null });
      profile = result.profile;
      return result;
    },
    travelRoute: routeFor, formatTravelTime,
    onTravel: async (cell, modeId, { from, scout, pending, shortcut, atSpot }) => {
      if (!pending && unresolvedTravel) {
        if (unresolvedTravel.cellId !== cell.id) {
          return { result: 'rejected', currentSpot: mapCells.find(spot => spot.id === unresolvedTravel.cellId),
            message: 'Confirm the pending trip before choosing another spot.' };
        }
        pending = unresolvedTravel;
        modeId = pending.modeId;
        scout = pending.scout;
        shortcut = pending.shortcut;
        atSpot = false;
      }
      const capturedDay = day.id;
      const saveEpoch = profile.saveEpoch ?? null;
      const tripId = pending?.tripId ?? randomId();
      const originArrival = pending ? pending.originArrival : profile.day?.arrivalTrip ?? null;
      let stopArrival = atSpot ? originArrival : undefined;
      let stale, newerSpot;
      const diagnostics = globalThis.iceCrossingDiagnostics;
      const statuses = { 'hole-quiet': 'This hole is quiet. Choose another spot to fish.',
        'guest-occupied': 'This spot is occupied. Choose another spot.',
        'permit-required': 'This spot needs a permit.', 'daily-limit': 'No new holes remain today.',
        'unvisited-hole': 'This spot has no confirmed arrival today. Choose it again to start a crossing.',
        'stale-day': 'The fishing day changed in another tab. Return to the current map.',
        'stale-save': 'Your fishing save changed in another tab. Return to the current map.',
        'spot-changed': 'Your location changed in another tab. Return to the current map.' };
      function clearPending() {
        if (unresolvedTravel?.tripId !== tripId) return;
        unresolvedTravel = undefined;
        try { sessionStorage.removeItem(pendingTravelKey); }
        catch { /* The arrival transaction is still idempotent. */ }
      }
      function rejected(reason) {
        if (reason === 'stale-day' || reason === 'stale-save') stale = reason;
        if (reason === 'spot-changed') newerSpot = currentCampaignSpot(profile);
        return { status: 'rejected', reason, message: statuses[reason] || 'This spot is no longer available. Choose another spot.' };
      }
      function staleStatus(saved = profile) {
        if ((saved.saveEpoch ?? null) !== saveEpoch) return 'stale-save';
        if (saved.day?.id !== capturedDay) return 'stale-day';
      }
      function arrived() {
        const expired = staleStatus();
        if (expired) return rejected(expired);
        const currentSpot = currentCampaignSpot(profile);
        if (currentSpot?.id !== cell.id || (profile.day.arrivalTrip && profile.day.arrivalTrip !== tripId)) return rejected('spot-changed');
        stopArrival = profile.day.arrivalTrip ?? null;
        return { status: 'arrived', creditedCoins: profile.travel?.receipts?.[tripId]?.coins ?? 0, balance: profile.coins };
      }
      async function saveArrival({ coins }) {
        const command = { type: 'complete-travel', dayId: capturedDay, cellId: cell.id, tripId, modeId, coins, saveEpoch,
          scout, shortcut, originArrival, originCell: pending?.originCell ?? from?.id };
        unresolvedTravel = command;
        try { sessionStorage.setItem(pendingTravelKey, JSON.stringify(command)); }
        catch { /* The current crossing can still retry through the saved profile. */ }
        try {
          const result = await applyProfile(command);
          if (diagnostics?.consumeFault('arrival-ack') && result.status === 'travel-arrived') {
            throw new Error('Private preview: lost arrival acknowledgement');
          }
          profile = result.profile;
          clearPending();
          if (result.status === 'travel-arrived') {
            diagnostics?.record('arrival', { status: 'arrived', receipt: 'available' });
            return arrived();
          }
          diagnostics?.record('arrival', { status: result.status, receipt: 'unavailable' });
          return rejected(result.status);
        } catch {
          try {
            const saved = await loadProfile();
            const expired = staleStatus(saved);
            const receipt = saved.travel?.receipts?.[tripId];
            if (expired) {
              profile = saved;
              clearPending();
              return rejected(expired);
            }
            if (matchesTravelReceipt(receipt, command)) {
              profile = saved;
              clearPending();
              diagnostics?.record('arrival', { status: 'arrived', receipt: 'available' });
              return arrived();
            }
          } catch { /* Retry with the same receipt when storage is available. */ }
          diagnostics?.record('arrival', { status: 'retry', receipt: 'unknown' });
          return { status: 'retry', message: 'Couldn’t confirm the trip.' };
        }
      }

      function currentStopStatus() {
        const expired = staleStatus();
        if (expired) return expired;
        if (currentCampaignSpot(profile)?.id !== cell.id || (profile.day.arrivalTrip ?? null) !== stopArrival) return 'spot-changed';
        if (!hasAreaAccess(profile) && profile.day.readyStarter !== cell.id) return 'permit-required';
        const open = profile.day.opened.includes(cell.id);
        if (scout) return open && (profile.equipped.sonar || profile.equipped.camera) ? 'scout' : 'rejected';
        if (open) return eligibleRoster(cell).length ? 'fish' : 'hole-quiet';
        if (campaignDayAnglers(profile.day).some(angler => angler.cellId === cell.id)) return 'guest-occupied';
        if (profile.day.opened.length >= profile.day.allowance) return 'daily-limit';
        return 'drill';
      }
      async function getStopAction() {
        profile = await loadProfile();
        const status = currentStopStatus();
        const open = profile.day?.opened.includes(cell.id);
        if (!['drill', 'fish', 'scout'].includes(status)) {
          rejected(status);
          return { status: 'blocked', message: statuses[status] };
        }
        const shelterId = equippedCampShelter(profile);
        const personal = profile.day.personalShelter;
        diagnostics?.record('drill', { phase: 'arrived', holeOpen: open ? 'available' : 'unavailable' });
        return { status, canPitch: !personal?.won && Boolean(personal || shelterId !== 'open-ice'),
          pitchedShelter: shelterId === 'open-ice' ? undefined : shelterId };
      }
      async function openCrossingHole(drilled) {
        const command = { type: 'open-hole', dayId: capturedDay, saveEpoch, cellId: cell.id, arrivalTrip: stopArrival,
          requireCurrentSpot: true, elapsedMs: active ? outingElapsed() : profile.elapsedMs, drilled };
        let status;
        try {
          if (diagnostics?.consumeFault('hole-open')) throw new Error('Private preview: opening temporarily unavailable');
          const result = await applyProfile(command);
          profile = result.profile;
          status = result.status;
        } catch {
          try {
            profile = await loadProfile();
            const stop = currentStopStatus();
            status = stop === 'fish' ? 'hole-current' : stop === 'drill' ? 'retry' : stop;
          } catch { status = 'retry'; }
        }
        if (status === 'hole-opened' || status === 'hole-current') {
          diagnostics?.record('drill', { status: 'opened', holeOpen: 'available' });
          return { status: 'opened' };
        }
        diagnostics?.record('drill', { status, holeOpen: 'unknown' });
        if (status === 'retry') return { status };
        rejected(status);
        return { status: 'blocked', message: statuses[status] };
      }
      if (shortcut) {
        const outcome = await saveArrival({ coins: 0 });
        if (outcome.status === 'retry') {
          return { result: 'rejected', message: 'Couldn’t confirm the return. Choose this hole again to retry.' };
        }
        if (profile.day?.id === capturedDay) Object.assign(day, profile.day);
        return { result: outcome.status, message: outcome.message, currentSpot: newerSpot, stale };
      }
      const staleLead = { message: 'Your fishing day or save changed. Return to the map for the current day.' };
      const tentAct = async request => {
        const result = await applyProfile({ ...request, type: 'tent-choice', dayId: capturedDay, saveEpoch });
        profile = result.profile;
        return result;
      };
      const routeOrigin = pending?.originCell ? mapCells.find(spot => spot.id === pending.originCell) : from;
      const trip = await runIceTravel({ cell, from: routeOrigin, modeId, atSpot, arrivalCoins: pending?.coins, applyArrival: saveArrival,
        getStopAction, openHole: openCrossingHole, drillOptions: { auger: equippedAuger(profile), audio: tutorialAudio, oneHold: firstFishTrial?.oneHold },
        openPersonalShelter: async () => {
          profile = await openPersonalShelter({ profile, apply: applyProfile });
          diagnostics?.record('shelter', { status: profile.day?.personalShelter?.won ? 'opened' : 'closed' });
        },
        getTentStage: () => {
          const choice = profile.day?.tentChoice;
          return choice?.won ? 3 : choice?.progress >= choice?.goal * 2 / 3 ? 2 : choice?.progress > 0 ? 1 : 0;
        },
        getQuestLead: async () => {
          const latest = await loadProfile();
          return staleStatus(latest) ? staleLead : questLead(latest);
        },
        getRareLead: async () => {
          const result = await tentAct({ action: 'hint' });
          if (result.status === 'stale-day' || result.status === 'stale-save') return staleLead;
          if (profile.day?.tentChoice?.branch === 'help') {
            return { message: 'You chose to help with the tent today. You can return to your puzzle.' };
          }
          return dailyRareLead(profile);
        },
        openTentPuzzle: () => openTentPuzzle({ act: tentAct }),
      });
      if (profile.day?.id === capturedDay) Object.assign(day, profile.day);
      if (stale) return { ...trip, stale };
      if (unresolvedTravel?.tripId === tripId && trip.result === 'back') {
        return { ...trip, message: 'Arrival is pending. Choose the same spot to retry.' };
      }
      return newerSpot ? { result: 'rejected', currentSpot: newerSpot, message: newerArrivalNotice(newerSpot) } : trip;
    },
    onCamp: async ({ close, firstChoice }) => {
      close();
      try {
        await openIceCamp({ profile, apply: async command => {
          const result = await applyProfile({ ...command, saveEpoch: profile.saveEpoch ?? null });
          profile = result.profile;
          return result;
        } });
      } catch { /* Return to the map if camp cannot be opened. */ }
      void showLakeMap(active, day.id, undefined, { firstChoice, focusShortcut: 'camp' });
    },
    active,
    onGear: firstChoice => openMapGear(() => showLakeMap(active, day.id, undefined, { firstChoice, focusShortcut: 'gear' })),
    onMain: async close => {
      if (active && clock?.save) {
        const saved = await saveCampaignClock(outingElapsed());
        if (!['clock-saved', 'clock-current'].includes(saved?.status)) return false;
        clock.save = false;
      }
      close();
      releaseMap();
      if (active) leave({ next: 'outings' });
      showOutingPicker(preferredArea);
      return true;
    },
    onShop: firstChoice => openShop({
      backLabel: 'Back to map',
      onClose: () => showLakeMap(active, day.id, undefined, { firstChoice, focusShortcut: 'shop' }),
    }),
    onPractice: ({ close, focus, firstChoice }) => {
      practiceEntry = { backLabel: 'Back to map', close, focus,
        reopen: () => showLakeMap(false, day.id, undefined, { firstChoice, focusShortcut: 'practice' }) };
      showPickerPage('practice');
    },
    get recognizedSpecies() { return profile.caughtSpecies; },
    get pastCatchSpots() { return Object.values(profile.catchLocations ?? {}).map(record => record.cellId); },
    get dailyQuest() { return dailyLakeQuest(profile); },
    onClaimDailyQuest: async () => {
      const result = await applyProfile({ type: 'collect-quest' });
      profile = result.profile;
      if (active) render();
      return result;
    },
    get canScout() { return Boolean(profile.equipped.sonar || profile.equipped.camera); },
    day, auger: equippedAuger(profile), drillAudio: tutorialAudio, oneHold: firstFishTrial?.oneHold, goalClue: bryanGoalClue(campaignGoal(profile)), budget: active ? state.count - state.index : Math.max(0, 6 - (day.attempts?.length ?? 0)),
    phase: campaignPhase(active ? outingElapsed() : profile.elapsedMs),
    onSelect: id => { selectedHole = id; },
    onClaimPermit: async () => {
      const result = await applyProfile({ type: 'buy', id: areaPermit().id, revision: profile.revision });
      profile = result.profile;
      return hasAreaAccess(profile);
    },
    onPermit: () => { permitReturn = () => showLakeMap(active, day.id); void showPermit(); },
    onReturnFishing: () => { releaseMap(); mapButton.focus(); },
    save: async command => {
      const result = await (command.type === 'end-day' ? endSavedDay(command.dayId)
        : applyProfile({ ...command, elapsedMs: active ? outingElapsed() : profile.elapsedMs }));
      profile = result.profile;
      return result;
    },
    onStale: staleDay,
    onEnd: () => {
      releaseMap();
      if (active) leave({ next: 'recap' });
      showCampaignRecap(profile);
    },
    onScout: scoutHole,
    onFish: cell => {
      if (profile.equipped.sonar || profile.equipped.camera) void scoutHole(cell);
      else fishHole(cell);
    },
  });
  async function scoutHole(cell) {
    const onMap = () => showLakeMap(active, day.id);
    async function fishAfterScan() {
      try { profile = await loadProfile(); } catch { return onMap(); }
      if (profile.day?.id !== day.id) return staleDay();
      const currentSpot = currentCampaignSpot(profile);
      if (currentSpot && currentSpot.id !== cell.id) {
        selectedHole = currentSpot.id;
        return showLakeMap(active, day.id, undefined, { notice: newerArrivalNotice(currentSpot) });
      }
      if (!eligibleRoster(cell).length) return onMap();
      fishHole(cell);
    }
    try {
      const { openScouting } = await import('./scouting.mjs?v=v102');
      openScouting({ cell, roster: eligibleRoster(cell), equipped: profile.equipped, onFish: fishAfterScan, onMap });
    } catch { return onMap(); }
  }
  function fishHole(cell) {
      selectedHole = cell.id;
      releaseMap();
      if (!active) void startSelected('campaign', cell, profile);
      else {
        state = moveToHole(run, cell, outingTime.dateNow(), outingElapsed(), profile.day.rosters[cell.id]);
        resetDepth();
        clearBite(); stopCountdown(); placeFish(); render(); syncCountdown();
        mapButton.focus({ preventScroll: true });
      }
  }
}
function endAttemptIfNeeded(next) {
  if (!run?.committed) return next();
  const release = acquireSuspension();
  confirmEndAttempt(state.stage === 'fight', () => {
    release();
    clearBite(); outingTime.cancel(fightFrame); stopCountdown();
    state = abandonHoleFish(run, outingTime.dateNow());
    placeFish(); render(); syncCountdown();
    if (state.stage !== 'done') next(); else action.focus();
  }, () => { release(); mapButton.focus(); });
}
function removeCampaignSwimmers() {
  outingTime.cancel(swimFrame);
  for (const fish of campaignSwimmers.values()) fish.remove();
  campaignSwimmers.clear();
  swimFrame = swimPositions = campaignBiteAnchor = undefined;
}

function startCampaignSwimmers() {
  outingTime.cancel(swimFrame);
  swimPositions = campaignBiteAnchor = undefined;
  const previous = new Map([...campaignSwimmers.values()].map(swimmer => [swimmer.dataset.swimmerKey, swimmer]));
  campaignSwimmers.clear();
  for (const fish of state.candidates) {
    let swimmer = previous.get(fish.key);
    if (swimmer) previous.delete(fish.key);
    else {
      swimmer = document.createElement('div');
      swimmer.className = 'fishing-swimmer';
      swimmer.dataset.species = fish.id;
      swimmer.dataset.swimmerKey = fish.key;
      swimmer.setAttribute('aria-hidden', 'true');
      const [x, y] = fishMouths[fish.id];
      swimmer.style.setProperty('--mouth-x', x);
      swimmer.style.setProperty('--mouth-y', y);
      swimmer.innerHTML = illustratedFish(fish.id, 'swim');
      lake.append(swimmer);
      if (!reducedMotion()) swimmer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    }
    swimmer.dataset.candidate = fish.slot;
    swimmer.toggleAttribute('data-daily-rare', fish.key === run.campaign?.rareFishKey);
    swimmer.toggleAttribute('data-studied', Boolean(profile?.studiedSpecies?.includes(fish.id)));
    campaignSwimmers.set(fish.slot, swimmer);
  }
  for (const swimmer of previous.values()) swimmer.remove();
  animateCampaignFish();
}

const flagCue = 'Flag up! Select the flag to pull in your fish.';
function renderCampaignSearch(eye) {
  const openingCoach = mode === 'campaign' && !tutorial && !rigSubmerged() && !tipOccupiesHole() && !quietHole();
  tray.toggleAttribute('data-opening-coach', openingCoach);
  if (openingCoach) {
    const bottom = tray.querySelector('.fishing-hud').getBoundingClientRect().bottom;
    tray.style.setProperty('--opening-coach-top', `${Math.ceil(bottom + 6)}px`);
  }
  if (tipOccupiesHole()) {
    depthHint.hidden = true;
    if (outingElapsed() >= profile.day.tipUp.flagAt) return setStatus(flagCue);
    return setStatus('Tip-up is set. Wait for the flag or pick it up to use your rod.');
  }
  eye ??= searchRig(lake.getBoundingClientRect(), iceCeiling.getBoundingClientRect());
  if (quietHole()) {
    depthHint.hidden = true;
    const visibleFlee = swimPositions?.fish.some(swimmer => swimmer.mood === 'flee'
      && visibleDeparture(campaignSwimmers.get(swimmer.slot)));
    if (visibleFlee) return setStatus('That fish spooked and swam off.');
    return setStatus(mode === 'practice' ? 'The fish swam away. Choose Fish again to try another one.' : 'This hole is quiet. Try another spot.');
  }
  const fish = swimPositions?.fish ?? [];
  if (anglerOuting()) {
    const visible = fish.filter(swimmer => fishInView(campaignSwimmers.get(swimmer.slot)));
    const approaching = visible.some(swimmer => swimmer.mood === 'approach');
    const nearby = visible.some(swimmer => swimmer.near);
    const backedOff = visible.some(swimmer => swimmer.mood === 'away');
    const spooked = visible.some(swimmer => swimmer.mood === 'flee');
    const closest = visible.reduce((best, swimmer) => !best || Math.abs(swimmer.y - eye.y) < Math.abs(best.y - eye.y) ? swimmer : best, undefined);
    const direction = rigSubmerged() && closest?.y < eye.y ? 'up' : 'down';
    const hint = approaching ? 'Fish approaching' : rigSubmerged() && nearby ? 'Jig here'
      : direction === 'up' ? '↑ Raise toward fish' : '↓ Lower toward fish';
    if (depthHint.textContent !== hint) depthHint.textContent = hint;
    depthHint.hidden = !closest || spooked || backedOff;
    if (tutorial) {
      if (practiceError) return setStatus(practiceError);
      if (approaching) return setStatus('The perch is coming to the jig.');
      const jig = touchInput ? 'Tap the water' : 'Click the water or press J';
      const missed = state.reaction === 'slipped-hook';
      const prefix = missed ? (hookWindowMissed ? 'The hook window passed. ' : 'It slipped the hook. ') : '';
      if (rigSubmerged() && nearby) return setStatus(`${prefix}${jig} to jig${missed ? ' again.' : '.'}`);
      const depth = !rigSubmerged() ? 'Drag down or choose Lower lure'
        : touchInput ? `Drag ${direction}` : `Drag, scroll, or press ${direction === 'up' ? '↑' : '↓'} to move ${direction}`;
      return setStatus(`${prefix}${depth} to the perch’s depth.`);
    }
    const keyboard = !touchInput;
    const jig = keyboard ? 'Press J or click to jig.' : 'Tap to jig.';
    const ready = jig;
    const search = keyboard ? `Press the ${direction} arrow to move ${direction} toward a fish.`
      : `Drag ${direction} toward a fish.`;
    setStatus(practiceError ?? (!rigSubmerged() ? (keyboard ? 'Drag down, choose Lower lure, or press the down arrow.' : 'Drag down or tap Lower lure.')
      : approaching ? 'It’s coming to the jig.'
        : spooked ? 'That fish spooked and swam off. Reel up to change lures.'
          : backedOff ? (keyboard ? 'It backed off. Press R to reel up and choose another lure.' : 'It backed off. Reel up to change lures.')
        : state.reaction === 'slipped-hook' ? `${hookWindowMissed ? 'The hook window passed.' : 'It slipped the hook.'} ${jig}`
          : !closest ? (run.waterJig && outingTime.now() - jigAt >= 1600
            ? 'No response in view. Try another depth.' : 'Explore another depth to find fish.')
          : run.waterJig && outingTime.now() - jigAt >= 1600 ? nearby
            ? 'No response yet. Let the lure settle, then jig again.'
            : `Move ${direction} toward a fish, then jig again.`
          : nearby ? ready : search));
    return;
  }
  const jigInput = touchInput ? 'Swipe up' : 'Scroll up';
  const depthInput = touchInput ? 'Swipe' : 'Scroll';
  if (audioTutorial()) {
    setStatus(practiceError ?? (state.reaction === 'slipped-hook' ? 'Missed the hook. Choose Try again to jig.' : 'The jig is at the perch’s depth. Choose Jig, then listen.'));
    return;
  }
  const message = fish.some(swimmer => swimmer.mood === 'approach') ? 'It’s coming to the jig.'
    : fish.some(swimmer => swimmer.mood === 'away') ? 'It backed off. Try a different lure.'
      : state.reaction === 'slipped-hook' ? `It slipped the hook. ${jigInput} to jig again.`
        : fish.some(swimmer => swimmer.near) ? `${jigInput} or click or tap the jig.` : `${depthInput} to a fish’s depth. ${jigInput} to jig.`;
  setStatus(practiceError ?? message);
}

function releaseCampaignSwimmer() {
  if (!target) return;
  target.className = 'fishing-swimmer';
  target.hidden = false;
  campaignSwimmers.set(Number(target.dataset.candidate), target);
  target = undefined;
}

function animateCampaignFish() {
  if (tray.hidden || !state?.hole || state.stage === 'done') return;
  const water = lake.getBoundingClientRect();
  const eye = searchRig(water, iceCeiling.getBoundingClientRect());
  const bands = scenes.map(scene => {
    const { top, height } = scene.getBoundingClientRect();
    return { top: top - water.top, height };
  });
  const now = outingTime.dateNow();
  swimPositions = stepCampaignFish(run, now, { width: water.width, bands, lure, eye, reducedMotion: reducedMotion() });
  if (swimPositions.spooked) {
    state = publicRun(run);
    if (mode === 'practice' && quietHole()) render();
  }
  for (const slot of swimPositions.departed) {
    campaignSwimmers.get(slot)?.remove();
    campaignSwimmers.delete(slot);
  }
  if (swimPositions.departed.length && quietHole()) render();
  for (const { slot, x, y, right, facing, mood } of swimPositions.fish) {
    const fish = campaignSwimmers.get(slot);
    if (!fish) continue;
    fish.style.setProperty('--x', `${x}px`);
    fish.style.setProperty('--y', `${y}px`);
    fish.style.setProperty('--facing', facing);
    fish.toggleAttribute('data-facing-right', right);
    if (mood) fish.dataset.swim = mood;
    else if (fish.dataset.swim) delete fish.dataset.swim;
  }
  if (swimPositions.contact) {
    stopDepthMotion();
    cameraLag = 0;
    target = campaignSwimmers.get(swimPositions.slot);
    campaignSwimmers.delete(swimPositions.slot);
    state = publicRun(run);
    target.className = 'fishing-target is-biting';
    target.classList.toggle('gilded', state.fish.gilded);
    delete target.dataset.swim;
    // Keep the bite at the same depth within its band when the viewport changes.
    const band = bands[state.fish.depth];
    campaignBiteAnchor = { slot: swimPositions.slot, x: eye.x / water.width, depth: (eye.y - band.top) / band.height };
    biteAt = now;
    encounterTip = target.hasAttribute('data-studied') ? lureTip(state.fish.id, usingHotDog()) : undefined;
    practiceError = undefined;
    clearBite();
    stopCountdown();
    render();
    animateBite();
  } else if (state.stage === 'seek') {
    positionFishingLine(eye, water);
    renderCampaignSearch(eye);
    renderStudiedCue();
  }
  swimFrame = outingTime.frame(animateCampaignFish);
}

// Campaign panels share the native-dialog pause stack used by Gear and Your Lake.
const skillsDialog = document.createElement('dialog');
skillsDialog.className = 'fishing-picker fishing-frame fishing-campaign-skills';
skillsDialog.setAttribute('aria-label', 'Angler Skills');
document.body.append(skillsDialog);
let skillsRelease, skillsOpener, skillsReturn, skillsSaving = false;
const canSpendSkills = () => tray.hidden || (mode === 'campaign' && !tutorial &&
  (state?.stage === 'done' || (state?.stage === 'landed' && Boolean(settledCatch) && !busy)));

const skillPractice = {
  line: 'Keep your rod tip up and the line snug. Let a fish run when it pulls hard.',
  rhythm: 'Reel with a steady rhythm. Keep the rod bent so the line stays snug between turns.',
  hook: 'Watch the line for a twitch or a little slack. Lift the rod when you feel the fish take the bait.',
};
const rankBenefit = {
  line: 'Each rank reduces Hold steady by 5 and Slip by 1 percentage point.',
  rhythm: 'Each rank gives 35 ms more between taps before you lose cadence.',
  hook: 'Each rank adds 180 ms to set the hook.',
};

function renderCampaignSkills(message = '') {
  const progress = anglerProgress(profile);
  const ranks = anglerSkillRanks(profile);
  const canSpend = canSpendSkills();
  const drilling = drillingPractice(profile);
  skillsDialog.innerHTML = `<nav class="fishing-page-nav" aria-label="Game navigation"><button type="button" class="fishing-back" data-skills-close>${skillsReturn ? (skillsOpener?.closest('.fishing-catch-popup') ? 'Back to catch' : 'Back to recap') : 'Back'}</button></nav><h2>Angler Skills</h2>
    <p data-skill-bank><strong>${progress.points} practice ${progress.points === 1 ? 'point' : 'points'} available</strong> · ${progress.spent} spent</p>
    <p>Earn one practice point for each fish you land in Campaign. Each rank costs one point.</p>
    <section class="fishing-skill-level" aria-label="Angler skills">${Object.entries(anglerSkills).map(([id, name]) => {
      const rank = ranks[id];
      const cap = anglerSkillLimits[id];
      const capped = rank >= cap;
      return `<article><h3>${name}</h3><p>Rank ${rank} / ${cap}</p>
        <div class="fishing-rank-track"><meter min="0" max="${cap}" value="${rank}" aria-label="${name} rank"></meter></div>
        <p>${rankBenefit[id]}</p><p>${skillPractice[id]}</p>
        <button type="button" data-technique="${id}" aria-label="Add one rank to ${name}" ${!canSpend || capped || !progress.points ? 'disabled' : ''}>${capped ? 'Maximum rank' : '+1 rank'}</button></article>`;
    }).join('')}<article data-drilling-skill><h3>Drilling</h3><p>${drilling.holes} ${drilling.holes === 1 ? 'hole' : 'holes'} fully drilled</p>
    ${drilling.next ? `<div class="fishing-rank-track"><meter min="0" max="${drilling.next}" value="${drilling.holes}" aria-label="Drilling practice"></meter></div>
      <p>${drilling.next - drilling.holes} to the next milestone.</p>` : '<p>All drilling milestones reached.</p>'}
    <p>${drilling.allowance} new holes per day, starting with your next fishing day.</p>
    <p>Finish all three passes to earn practice. Equip a better auger to drill faster.</p></article></section>
    <p>${canSpend ? 'New ranks take effect on your next fish.' : 'Spend points after a saved catch or between outings.'}</p>
    <footer><p data-skill-message role="status">${message}</p><button type="button" data-reset-skills ${!canSpend || !progress.spent ? 'disabled' : ''}>Reset points for free</button></footer>`;
}
async function openCampaignSkills({ onClose } = {}) {
  if (skillsDialog.open) return;
  skillsReturn = onClose;
  skillsOpener = document.activeElement;
  skillsRelease = acquireSuspension();
  skillsDialog.innerHTML = '<p>Opening your skills…</p><button data-skills-close>Back</button>';
  skillsDialog.showModal();
  try { profile = await loadProfile(); if (skillsDialog.open) renderCampaignSkills(); }
  catch { skillsDialog.innerHTML = '<p>Couldn’t read your skills. Close and try again.</p><button data-skills-close>Back</button>'; }
}
picker.querySelector('[data-open-skills]').addEventListener('click', openCampaignSkills);
const tackleHelp = control => shopItems.find(item => item.id === control.dataset.menuHelp)?.effect;
addMenuHelp(picker, '.fishing-outing-card', control => document.getElementById(control.getAttribute('aria-describedby'))?.textContent);
addMenuHelp(shop, '[data-menu-help]', tackleHelp);
addMenuHelp(pause, '[data-menu-help]', tackleHelp);

skillsDialog.addEventListener('close', () => {
  skillsRelease?.();
  skillsRelease = undefined;
  const onClose = skillsReturn;
  skillsReturn = undefined;
  if (onClose) onClose();
  else skillsOpener?.focus({ preventScroll: true });
});
skillsDialog.addEventListener('cancel', event => { event.stopPropagation(); if (skillsSaving) event.preventDefault(); });
skillsDialog.addEventListener('click', async event => {
  if (skillsSaving) return;
  if (event.target.closest('[data-skills-close]')) return skillsDialog.close();
  const button = event.target.closest('[data-technique], [data-reset-skills]');
  if (!button || button.disabled) return;
  skillsSaving = true;
  const id = button.dataset.technique;
  skillsDialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try {
    const result = await applyProfile({ type: id ? 'learn-angler' : 'reset-angler', id, revision: profile.revision, betweenOutings: canSpendSkills() });
    profile = result.profile;
    renderCampaignSkills(({ learned: 'Rank added.', reset: 'Points returned. Choose a new path.', stale: 'Your skills changed in another tab. Check your points.', capped: 'This branch is at its maximum rank.', unaffordable: 'No skill points available.' })[result.status] ?? 'Finish this outing before changing skills.');
  } catch { renderCampaignSkills('Couldn’t save your skills. Try again.'); }
  finally { skillsSaving = false; skillsDialog.querySelector(id ? `[data-technique="${id}"]` : '[data-reset-skills]')?.focus(); }
});

const catchPopup = document.createElement('dialog');
catchPopup.className = 'fishing-picker fishing-frame fishing-catch-popup';
catchPopup.setAttribute('aria-labelledby', 'fishing-reward-title');
document.body.append(catchPopup);
let catchRelease;
let collectingCatchKey;
function renderCatchAdvice() {
  const host = catchPopup.querySelector('[data-bryan-advice]');
  if (!host || !settledCatch) return;
  const fish = settledCatch.fish;
  const ranks = anglerSkillRanks(profile);
  const capacity = Object.entries(anglerSkillLimits).reduce((total, [id, limit]) => total + limit - ranks[id], 0);
  const points = canSpendSkills() && capacity ? anglerProgress(profile).points : 0;
  const equipped = shopItems.find(item => item.id === profile.equipped.line);
  const activeLine = shopItems.find(item => item.id === fish.line?.id);
  const strength = Math.max(activeLine?.strength ?? 0, equipped?.strength ?? 0);
  const line = ['Trophy', 'Record'].includes(fish.grade) && shopItems
    .filter(item => item.category === 'line' && item.strength > strength && ['owned', 'available'].includes(shopAvailability(profile, item).status))
    .sort((a, b) => a.strength - b.strength)[0];
  host.hidden = !points && !line;
  host.innerHTML = `<strong>Bryan’s tip</strong>${line ? `<p>Man, that’s a big fish! ${line.name} could help with the next one.</p><button type="button" data-advice-shop="${line.id}">See ${line.name}</button>` : ''}
    ${points ? `<p>You have ${points} unspent skill ${points === 1 ? 'point' : 'points'}. Put ${points === 1 ? 'it' : 'them'} to work for the next fish.</p><button type="button" data-advice-skills>Angler Skills</button>` : ''}`;
  catchPopup.querySelector('[data-reward-skills]').hidden = Boolean(points);
}
function returnToCatch(preferred) {
  refreshSavedCatchReward();
  renderCatchAdvice();
  const visible = [...catchPopup.querySelectorAll(preferred)].find(control => !control.hidden && !control.closest('[hidden]'));
  (visible ?? catchPopup.querySelector('[data-reward-next]'))?.focus();
}
function refreshSavedCatchReward() {
  const message = catchPopup.querySelector('.fishing-catch-reward');
  if (!message || !settledCatch || catchPopup.dataset.key !== settledCatch.key) return;
  const receipt = profile?.campaignCatchRewards?.[settledCatch.key];
  const text = !receipt?.coins ? 'No new reward to collect'
    : receipt.claimed ? `${coins(receipt.coins)} collected`
      : `${coins(receipt.coins)} available · Collect later in My Lake`;
  if (message.textContent !== text) message.textContent = text;
  const collect = catchPopup.querySelector('[data-reward-collect]');
  collect.hidden = !receipt?.coins || receipt.claimed;
  collect.disabled = Boolean(collectingCatchKey);
  collect.textContent = collect.disabled ? 'Collecting…' : 'Collect Coins';
}
function renderSavedCatch() {
  if (mode !== 'campaign' || state?.stage !== 'landed' || busy || catchSaveFailed || !settledCatch || catchPopup.dataset.key === settledCatch.key) return;
  const { fish, key, xp, speciesId } = settledCatch;
  const goal = campaignGoal(profile);
  const completed = profile.goalCatches?.includes(key);
  const finale = completed && !goal && speciesId === 'walleye';
  const expired = expiredCampaignCatch();
  catchPopup.dataset.key = key;
  catchPopup.dataset.grade = fish.grade.toLowerCase();
  catchPopup.toggleAttribute('data-campaign-finale', finale);
  const pike = speciesId === 'pike';
  catchPopup.toggleAttribute('data-pike-showcase', pike);
  catchPopup.setAttribute('data-catch-showcase', '');
  const stats = [
    ['Size', `${fish.length} in`], ['Age', `${fish.age} yr`], ['Quality', fish.quality.toFixed(2)],
    ['Grade', fish.grade], ['Hook', fish.hook.name], ['Line', fish.line.name],
  ];
  const statRows = entries => entries.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  const cheer = fish.grade === 'Standard' ? 'Nice catch!' : fish.grade === 'Trophy' ? 'Trophy catch!' : 'Record catch!';
  const mainActions = `<button type="button" data-reward-next>${expired ? 'Day Recap' : state.index + 1 === state.count ? 'Finish outing' : lastFishAtHole() ? 'Move hole' : 'Next fish'}</button>
      <button type="button" data-reward-lake>My Lake</button>`;
  const otherActions = `<button type="button" data-reward-skills>Angler Skills</button>
      <button type="button" data-reward-close>Back</button>`;
  const advice = '<section class="fishing-bryan-advice" data-bryan-advice aria-label="Bryan’s advice" hidden></section>';
  const details = `<p class="fishing-catch-credit">${fish.points} outing points · +${xp} Campaign XP · +1 practice point</p>
      <p data-reward-goal></p>
      <div data-reward-video></div>`;
  catchPopup.innerHTML = `
    <div data-reward-body tabindex="0" role="region" aria-label="Catch details">
      <div class="pike-showcase">
        <div class="pike-bryan"><strong class="fishing-starburst">${cheer}</strong></div>
        <h2 class="pike-title" id="fishing-reward-title" tabindex="-1">${fish.name}</h2>
        ${pike
          ? '<div class="pike-mount" role="img" aria-label="Illustrated northern pike on a carved wooden mount"></div>'
          : `<div class="pike-mount catch-mount" role="img" aria-label="Illustrated ${fish.name} on a carved wooden mount">${illustratedFish(speciesId, 'full')}</div>`}
        <dl class="fishing-catch-stats pike-plaque">${statRows(stats.slice(0, 4))}</dl>
        <p class="fishing-catch-saved pike-saved" role="status">Saved to My Lake</p>
        <div class="fishing-catch-reward-group"><p class="fishing-catch-reward" role="status" tabindex="-1"></p><button type="button" data-reward-collect hidden></button></div>
        <dl class="fishing-catch-stats pike-gear">${statRows(stats.slice(4))}</dl>
        <div class="pike-actions">${mainActions}</div>
      </div>
      <div class="pike-showcase-details">
        ${details}
        ${advice}
        <footer>${otherActions}</footer>
      </div>
    </div>`;
  catchPopup.querySelector('[data-reward-goal]').textContent = finale
    ? 'Bryan’s goals complete. You landed perch, northern pike and walleye on Mille Lacs. All three are saved in My Lake.'
    : completed && goal ? `Goal complete. Bryan’s next goal. ${goal.clue}` : bryanGoalClue(goal);
  if (finale) {
    catchPopup.querySelector('.fishing-starburst').textContent = 'All three!';
    const next = catchPopup.querySelector('[data-reward-next]');
    if (!expired) next.textContent = state.index + 1 === state.count ? 'Finish this outing' : lastFishAtHole() ? 'Fish another hole' : 'Keep fishing';
  }
  renderSpeciesVideo(speciesId, catchPopup.querySelector('[data-reward-video]'));
  refreshSavedCatchReward();
  renderCatchAdvice();
  catchRelease = acquireSuspension();
  catchPopup.showModal();
  catchPopup.querySelector('h2').focus({ preventScroll: true });
}
catchPopup.addEventListener('cancel', event => event.stopPropagation());
catchPopup.addEventListener('close', () => { catchRelease?.(); catchRelease = undefined; action.focus({ preventScroll: true }); });
catchPopup.addEventListener('click', async event => {
  if (event.target.closest('[data-reward-collect]')) {
    const key = settledCatch?.key;
    if (!key || collectingCatchKey || catchPopup.dataset.key !== key) return;
    collectingCatchKey = key;
    refreshSavedCatchReward();
    const message = catchPopup.querySelector('.fishing-catch-reward');
    const control = catchPopup.querySelector('[data-reward-collect]');
    message.textContent = 'Collecting coins…';
    try {
      const result = await applyProfile({ type: 'collect-catch', key });
      if ((result.profile?.revision ?? -1) >= (profile?.revision ?? -1)) {
        profile = result.profile;
        walletAmount.textContent = coinBalance(profile);
      }
      if (settledCatch?.key !== key || !catchPopup.open || catchPopup.dataset.key !== key) return;
      refreshSavedCatchReward();
      if (!['claimed', 'nothing-to-claim'].includes(result.status)) catchPopup.querySelector('.fishing-catch-reward').textContent = 'Couldn’t collect coins. Try again.';
    } catch {
      if (settledCatch?.key === key && catchPopup.open && catchPopup.dataset.key === key) catchPopup.querySelector('.fishing-catch-reward').textContent = 'Couldn’t collect coins. Try again.';
    } finally {
      collectingCatchKey = undefined;
      if (settledCatch?.key === key && catchPopup.open && catchPopup.dataset.key === key) {
        const currentControl = catchPopup.querySelector('[data-reward-collect]');
        const shouldRestoreFocus = currentControl === control && (document.activeElement === control || (document.activeElement === document.body && [...document.querySelectorAll(':modal')].at(-1) === catchPopup));
        currentControl.disabled = false;
        currentControl.textContent = 'Collect Coins';
        if (shouldRestoreFocus) (currentControl.hidden ? catchPopup.querySelector('.fishing-catch-reward') : currentControl).focus({ preventScroll: true });
      } else if (catchPopup.open) refreshSavedCatchReward();
    }
    return;
  }
  if (event.target.closest('[data-advice-skills], [data-reward-skills]')) {
    void openCampaignSkills({ onClose: () => returnToCatch('[data-advice-skills], [data-reward-skills]') });
  }
  const shopTip = event.target.closest('[data-advice-shop]');
  if (shopTip) void openShop({ itemId: shopTip.dataset.adviceShop, backLabel: 'Back to catch', onClose: () => returnToCatch('[data-advice-shop]') });
  if (event.target.closest('[data-reward-lake]')) {
    const key = settledCatch.key;
    openOutingLake(settledCatch.speciesId, async () => {
      try {
        const saved = await loadProfile();
        if (settledCatch?.key !== key || !catchPopup.open) return;
        profile = saved;
        walletAmount.textContent = coinBalance(saved);
        refreshSavedCatchReward();
        renderCatchAdvice();
      } catch { /* The last confirmed receipt is already displayed. */ }
      if (settledCatch?.key === key && catchPopup.open) returnToCatch('[data-reward-lake]');
    });
    document.querySelector('#your-lake [data-close]')?.replaceChildren(document.createTextNode('Back to catch'));
  }
  if (event.target.closest('[data-reward-close]')) catchPopup.close();
  if (event.target.closest('[data-reward-next]')) {
    catchPopup.addEventListener('close', () => {
      if (expiredCampaignCatch()) void activatePrimary();
      else void perform('next');
    }, { once: true });
    catchPopup.close();
  }
});

if (directGameLaunch) document.querySelector('.mast-game').click();
