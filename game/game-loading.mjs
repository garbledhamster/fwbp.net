const species = ['muskie', 'perch', 'pike', 'rock-bass', 'smallmouth', 'walleye'];
const tipDuration = 3250;
const tips = ['Try a new depth if it’s quiet.', 'Wait for “Set hook.”', 'Search for walleye and jumbo perch.'];
const minimumDuration = tips.length * tipDuration;
const assetProgressLimit = 94;
const augers = ['brushless-auger', 'cordless-auger', 'hand-auger'];
const tackle = [...augers, 'finesse-hook', 'jig', 'line-control', 'minnow', 'octopus-hook', 'pro-hook',
  'pro-line', 'spoon', 'starter-hook', 'starter-license', 'starter-line', 'stronger-line', 'waxworm-bait'];
const art = {
  branding: ['bryan-camera', 'bryan-front-facing', 'bryan-headshot', 'bryan-pike', 'bryan-walleye-portrait', 'tent-cutaway'],
  'fishing/augers': [...augers, 'ice-lip'],
  'fishing/fish': species,
  'fishing/lake': ['cutaway-dusk', 'cutaway-midday', 'deep-reef', 'mille-lacs-deep-basin', 'under-the-ice', 'weed-edge'],
  'fishing/outings': ['bryan-jigging', 'campaign', 'campaign-map', 'mille-lacs-horizon', 'skills', 'tackle-shop', 'tutorial'],
  'fishing/tackle': [...tackle, 'fish-finder', 'underwater-camera'],
  'fishing/travel': ['walk-cycle', 'loaded-sled'],
  'fishing/ui': ['case-frame', 'plate-rest', 'plate-hover', 'plate-held',
    ...[...tackle, 'live-minnow', 'panel', 'reel'].map(item => `face-${item === 'waxworm-bait' ? 'waxworm' : item}`)],
  fishing: ['conservation-officer', 'landing-ice', 'marnie', 'mille-lacs-dawn', 'tackle-shop', 'visiting-angler'],
};
const images = Object.entries(art).flatMap(([folder, files]) => files.map(file => `${folder}/${file}.webp`));
images.push('fishing/tackle/hotdog.webp', ...species.map(fish => `fishing/fish/sprites/${fish}.png`),
  'bryan-level-up.webp', 'maps/mille-lacs.svg', 'fish.svg', 'lake-life.svg', 'scenes.svg', 'tackle-icons.svg');

async function refresh(url, signal) {
  const response = await fetch(url, { cache: 'reload', signal });
  if (!response.ok) throw new Error(`Game file unavailable: ${url}`);
  return response;
}

async function loadImage(path, signal) {
  const response = await refresh(new URL(`../assets/${path}`, import.meta.url), signal);
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
  } finally { URL.revokeObjectURL(url); }
}

async function loadFont(file, face, signal) {
  await (await refresh(new URL(`../assets/fishing/fonts/${file}`, import.meta.url), signal)).arrayBuffer();
  if (!(await document.fonts.load(face)).length) throw new Error(`Game font unavailable: ${face}`);
}

function gameAssets() {
  const gameFolder = new URL('./', import.meta.url).href;
  const resources = new Set([
    ...[...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.href).filter(url => url.startsWith(gameFolder)),
    ...performance.getEntriesByType('resource').map(entry => entry.name)
      .filter(url => url.startsWith(gameFolder) && /\.mjs(?:\?|$)/.test(url)),
    new URL('./campaign-scene.mjs?v=equipped-rig', import.meta.url).href,
    new URL('./scouting.mjs?v=v101', import.meta.url).href,
    new URL('../assets/vendor/phaser-4.2.1.esm.js', import.meta.url).href,
    new URL('../assets/fish-profiles.js', import.meta.url).href,
  ]);
  return [
    signal => loadFont('carter-one.woff2', '400 1rem "Carter One"', signal),
    signal => loadFont('barlow-condensed-semibold.woff2', '600 1rem "Barlow Condensed"', signal),
    ...[...resources].map(url => async signal => { await (await refresh(url, signal)).arrayBuffer(); }),
    ...images.map(path => signal => loadImage(path, signal)),
  ];
}

async function currentBuild(signal) {
  const shown = document.querySelector('meta[name="fishing-build"]')?.content;
  const reply = await refresh(new URL('../index.html', import.meta.url), signal);
  const latest = (await reply.text()).match(/<meta name="fishing-build" content="(v\d+)">/)?.[1];
  if (!shown || shown === latest) return true;
  if (!latest) throw new Error('The current game build could not be verified.');
  const entry = new URL(location.href);
  if (entry.searchParams.get('build') === latest) throw new Error('The game page is still out of date.');
  entry.searchParams.set('play', '1');
  entry.searchParams.set('build', latest);
  location.replace(entry);
  return false;
}

export async function prepareGame({ quick = false } = {}) {
  const dialog = document.querySelector('.fishing-loader');
  if (!dialog) return true;
  // The visible guide should start fetching as soon as loading begins.
  dialog.querySelector('.fishing-loader-guide img').loading = 'eager';
  const assets = gameAssets();
  const loaded = new Set();
  const gauge = dialog.querySelector('progress');
  const percent = dialog.querySelector('[data-load-percent]');
  const progress = dialog.querySelector('.fishing-loader-progress');
  const status = dialog.querySelector('[data-load-message]');
  const tip = dialog.querySelector('[data-load-tip]');
  const retry = dialog.querySelector('[data-load-retry]');
  const reload = dialog.querySelector('[data-load-reload]');
  let attempt;
  let failures = 0;
  dialog.setAttribute('data-wired', '');

  function updateProgress(value) {
    gauge.value = value;
    const label = `${Math.floor(value)}%`;
    if (percent.textContent !== label) percent.textContent = label;
  }

  return new Promise(resolve => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const close = ready => {
      listeners.abort();
      dialog.close();
      resolve(ready);
    };
    dialog.querySelector('[data-load-back]').addEventListener('click', event => {
      event.preventDefault();
      close(false);
    }, { signal });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      close(false);
    }, { signal });

    async function load() {
      const current = attempt = Symbol();
      const request = new AbortController();
      let frame;
      const stop = () => {
        request.abort();
        cancelAnimationFrame(frame);
      };
      signal.addEventListener('abort', stop, { once: true });
      retry.hidden = true;
      reload.hidden = true;
      progress.hidden = false;
      status.textContent = 'Loading game…';
      tip.textContent = tips[0];
      dialog.removeAttribute('data-load-failed');
      gauge.max = 100;
      updateProgress(0);

      const startedAt = performance.now();
      const finishAt = startedAt + (quick ? 0 : minimumDuration);
      let previousFrame = startedAt;
      let readyAt;
      let readyValue;
      function paintProgress(now) {
        if (readyAt === undefined) {
          const target = Math.min(loaded.size * assetProgressLimit / assets.length,
            Math.max(0, now - startedAt) * 100 / minimumDuration);
          // Spread batches of finished files across frames instead of jumping.
          const next = gauge.value + Math.max(0, now - previousFrame) * .06;
          updateProgress(Math.min(target, next));
        } else if (readyAt < finishAt) {
          const fraction = Math.max(0, Math.min(1, (now - readyAt) / (finishAt - readyAt)));
          updateProgress(readyValue + (100 - readyValue) * fraction);
        }
        previousFrame = now;
        frame = requestAnimationFrame(paintProgress);
      }
      frame = requestAnimationFrame(paintProgress);

      const timers = tips.slice(1).map((text, index) => window.setTimeout(() => {
        if (!signal.aborted && attempt === current) tip.textContent = text;
      }, (index + 1) * tipDuration));
      const minimum = new Promise(resolve => timers.push(window.setTimeout(resolve, Math.max(0, finishAt - performance.now()))));
      const todo = assets.filter(asset => !loaded.has(asset));
      let failed = false;
      const worker = async () => {
        while (todo.length && !signal.aborted && attempt === current) {
          const asset = todo.shift();
          try {
            await asset(request.signal);
            loaded.add(asset);
          } catch { failed = true; }
        }
      };
      let timeout;
      const completed = await Promise.race([
        (async () => {
          if (!await currentBuild(request.signal)) return 'navigating';
          await Promise.all(Array.from({ length: 8 }, worker));
          if (failed || loaded.size !== assets.length) return false;
          await import('./campaign-scene.mjs?v=equipped-rig');
          if (request.signal.aborted) return false;
          readyAt = performance.now();
          readyValue = gauge.value;
          if (readyAt < finishAt) {
            status.textContent = 'Getting ready to fish…';
            await minimum;
          }
          updateProgress(100);
          return true;
        })().catch(() => false),
        new Promise(resolve => { timeout = window.setTimeout(() => resolve(false), 25_000); }),
      ]);
      window.clearTimeout(timeout);
      timers.forEach(id => window.clearTimeout(id));
      signal.removeEventListener('abort', stop);
      stop();
      if (signal.aborted) return;
      if (completed === 'navigating') return;
      if (completed) return close(true);
      attempt = undefined;
      dialog.setAttribute('data-load-failed', '');
      status.textContent = 'Some game assets couldn’t load.';
      retry.hidden = false;
      reload.hidden = ++failures < 2;
      retry.focus();
    }

    retry.addEventListener('click', load, { signal });
    if (!dialog.open) dialog.showModal();
    void load();
  });
}
