import { createVideoCard } from "./game/species-video.mjs?v=labels-180";
import { loadYouTubeApi, openVideo } from './game/video-player.mjs?v=tent-library';

import { iceFishingVideos } from "./assets/ice-fishing-videos.mjs";

const categories = ["Underwater", "All", "Mille Lacs", "Gear", "Hot dog"];
const categoryArt = { Underwater: "ice", "Mille Lacs": "ice", Gear: "camp", "Hot dog": "lure" };
const featuredIds = ["20uLF46BQKk", "sXRoaFLDS10"];
const batchSize = 18;
const episodes = iceFishingVideos.map(([id, title, tags, short]) => ({
  id, title, tags, short,
  url: "https://www.youtube.com/" + (short ? "shorts/" + id : "watch?v=" + id),
  art: categoryArt[tags[0]] ?? "camp"
}));
const byId = new Map(episodes.map(episode => [episode.id, episode]));
const hotDogEpisodes = episodes.filter(episode => episode.tags.includes("Hot dog"));

const library = document.querySelector("#video-grid");
const featured = document.querySelector("#featured-grid");
const filters = document.querySelector(".filters");
const filterButtons = new Map();
const libraryStatus = document.querySelector("#library-status");
const randomVideo = document.querySelector("#random-video");
const moreVideos = document.querySelector("#more-videos");
let matches = [];
let lastRandomId;
let lastHotDogId;

function pickRandom(pool, previousId) {
  const choices = pool.length > 1 ? pool.filter(episode => episode.id !== previousId) : pool;
  return choices[Math.floor(Math.random() * choices.length)];
}

function makeEpisode(episode) {
  const label = episode.tags.join(" · ") || "Ice fishing";
  return createVideoCard({
    ...episode, artwork: episode.art, caption: episode.short ? label + " · Short" : label,
  });
}

function showMore() {
  const start = library.childElementCount;
  const cards = matches.slice(start, start + batchSize).map(makeEpisode);
  library.append(...cards);
  const shown = library.childElementCount;
  moreVideos.hidden = shown >= matches.length;
  libraryStatus.textContent = shown < matches.length
    ? "Showing " + shown + " of " + matches.length + " videos"
    : matches.length + (matches.length === 1 ? " video" : " videos");
  return cards[0];
}

function setFilter(category) {
  matches = category === "All" ? episodes : episodes.filter(episode => episode.tags.includes(category));
  library.replaceChildren();
  for (const [name, button] of filterButtons) {
    button.setAttribute("aria-pressed", String(name === category));
  }
  randomVideo.disabled = matches.length === 0;
  showMore();
}

for (const category of categories) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = category;
  button.addEventListener("click", () => setFilter(category));
  filterButtons.set(category, button);
  filters.append(button);
}
for (const shortcut of document.querySelectorAll(".trip-picks button")) {
  shortcut.addEventListener("click", () => {
    const category = shortcut.dataset.category;
    setFilter(category);
    filterButtons.get(category).focus({ preventScroll: true });
    filters.scrollIntoView({ block: "start" });
  });
}
moreVideos.addEventListener("click", () => showMore()?.querySelector("a").focus());
randomVideo.addEventListener("click", () => {
  const episode = pickRandom(matches, lastRandomId);
  if (openVideo(episode, { trigger: randomVideo, playlist: matches })) lastRandomId = episode.id;
});
featured.replaceChildren(...featuredIds.map(id => makeEpisode(byId.get(id))));
setFilter("Underwater");
randomVideo.hidden = false;

const heroPlayer = document.querySelector(".hero-player");
const heroEpisode = byId.get(heroPlayer?.dataset.videoId);
if (heroEpisode) {
  const touchDevice = matchMedia("(hover: none) and (pointer: coarse)").matches;
  const url = new URL("https://www.youtube-nocookie.com/embed/" + heroEpisode.id);
  url.search = new URLSearchParams({ autoplay: "0", playsinline: "1", rel: "0" }).toString();
  const frame = document.createElement("iframe");
  frame.title = heroEpisode.title;
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";

  if (!touchDevice) {
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", location.origin);
    loadYouTubeApi().then(YT => {
      new YT.Player(frame, {
        events: {
          onReady({ target }) {
            const visibility = new IntersectionObserver(([entry]) => {
              if (entry.intersectionRatio < .51) return;
              visibility.disconnect();
              const state = target.getPlayerState();
              if (state !== -1 && state !== 5) return;
              target.mute();
              target.playVideo();
            }, { threshold: .51 });
            visibility.observe(frame);
          },
        },
      });
    }).catch(() => {
      // The native play controls remain available if the API fails to load.
    });
  }

  frame.src = url.href;
  heroPlayer.replaceChildren(frame);
}

const cameraGuide = document.querySelector(".guide-camera");
let cameraPreview;

function stopCameraPreview() {
  if (!cameraPreview) return;
  cameraPreview.frame.remove();
  cameraPreview.link.removeAttribute("data-playing");
  cameraPreview = undefined;
}

cameraGuide.addEventListener("toggle", () => {
  if (!cameraGuide.open) stopCameraPreview();
});

cameraGuide.addEventListener("click", (event) => {
  const link = event.target.closest(".guide-clip");
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  if (cameraPreview?.link === link) {
    stopCameraPreview();
    return;
  }

  event.preventDefault();
  stopCameraPreview();
  const watch = new URL(link.href);
  const embed = new URL("https://www.youtube-nocookie.com/embed/" + watch.searchParams.get("v"));
  embed.search = new URLSearchParams({
    start: parseInt(watch.searchParams.get("t"), 10),
    end: link.dataset.clipEnd,
    autoplay: "1",
    playsinline: "1",
    rel: "0",
  });

  const frame = document.createElement("iframe");
  frame.className = "guide-clip-player";
  frame.title = link.querySelector("strong").textContent;
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  link.setAttribute("data-playing", "");
  link.before(frame);
  frame.scrollIntoView({ block: "nearest", behavior: "instant" });
  frame.src = embed.href;
  cameraPreview = { link, frame };
});

document.addEventListener("click", (event) => {
  const trigger = event.target.closest("a[data-watch]");
  if (!trigger || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  let episode = byId.get(trigger.dataset.watch);
  if (trigger.hasAttribute("data-random-hot-dog") && hotDogEpisodes.length) {
    episode = pickRandom(hotDogEpisodes, lastHotDogId);
    lastHotDogId = episode.id;
    trigger.href = episode.url;
  }
  if (episode && openVideo({ ...episode, url: trigger.href }, { trigger })) {
    stopCameraPreview();
    event.preventDefault();
  }
});

const motion = document.querySelector("#motion");
const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
let reduce = false;
function applyMotionPreference() {
  const reduced = reduce || systemMotion.matches;
  motion.disabled = systemMotion.matches;
  motion.setAttribute("aria-pressed", String(reduced));
  document.body.toggleAttribute("data-reduced", reduced);
  requestScrollUpdate();
}
motion.hidden = false;
motion.addEventListener("click", () => {
  reduce = !reduce;
  applyMotionPreference();
});
systemMotion.addEventListener("change", applyMotionPreference);

const progress = document.querySelector(".scroll-progress");
const depthScenes = [...document.querySelectorAll(".surface, [data-dive]")];

const lure = document.querySelector(".footer-rig");

function updateDepth(remaining) {
  if (reduce || systemMotion.matches || document.body.hasAttribute("data-fish-paused")) return;

  // Follow each section as it passes through the viewport, from -1 to 1.
  const viewport = innerHeight;
  const positions = depthScenes.map(scene => {
    const { top, height } = scene.getBoundingClientRect();
    return Math.max(-1, Math.min(1, (viewport - height - 2 * top) / (viewport + height)));
  });
  depthScenes.forEach((scene, index) => {
    scene.style.setProperty("--depth", positions[index].toFixed(3));
  });
  const approach = Math.max(0, Math.min(1, 1 - remaining / 420));
  lure.style.setProperty("--approach", approach.toFixed(3));
}

let frame = 0;
function requestScrollUpdate() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const total = document.documentElement.scrollHeight - innerHeight;
    const fraction = total > 0 ? Math.max(0, Math.min(1, scrollY / total)) : 0;
    progress.style.setProperty("--scroll", String(fraction));
    updateDepth(total - scrollY);
  });
}
addEventListener("scroll", requestScrollUpdate, { passive: true });
addEventListener("resize", requestScrollUpdate);
addEventListener("popstate", requestScrollUpdate);
for (const guide of document.querySelectorAll("details")) guide.addEventListener("toggle", requestScrollUpdate);
applyMotionPreference();

const gamePreview = document.querySelector('.mast-game-preview');
const gameButton = gamePreview.querySelector('.mast-game');
const gameDescription = gamePreview.querySelector('#game-preview');
let touchPress;
let holdTimer;
let held = false;

function cancelGameHold() {
  clearTimeout(holdTimer);
  touchPress = undefined;
}

gamePreview.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse') gameDescription.hidden = false;
});
gamePreview.addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse' && !gameButton.matches(':focus-visible')) gameDescription.hidden = true;
});
gameButton.addEventListener('focus', () => {
  if (gameButton.matches(':focus-visible')) gameDescription.hidden = false;
});
gameButton.addEventListener('blur', () => { gameDescription.hidden = true; });

gameButton.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  held = false;
  if (event.pointerType !== 'touch') return;
  touchPress = { x: event.clientX, y: event.clientY };
  holdTimer = setTimeout(() => {
    held = true;
    gameDescription.hidden = false;
  }, 500);
});
gameButton.addEventListener('pointermove', event => {
  if (touchPress && Math.hypot(event.clientX - touchPress.x, event.clientY - touchPress.y) > 12) cancelGameHold();
});
gameButton.addEventListener('pointerup', cancelGameHold);
gameButton.addEventListener('pointercancel', cancelGameHold);
gameButton.addEventListener('contextmenu', event => {
  if (touchPress || held) event.preventDefault();
});
gameButton.addEventListener('click', event => {
  if (held && event.detail > 0) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  gameDescription.hidden = true;
}, { capture: true });
document.addEventListener('pointerdown', event => {
  if (!gamePreview.contains(event.target)) gameDescription.hidden = true;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') gameDescription.hidden = true;
});
