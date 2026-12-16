import { fishProfiles } from "../assets/fish-profiles.js";
import { lakes, lures } from "./rules.mjs?v=v101";

export const speciesArt = {
  pike: ["lake-life", "pike", "0 0 230 72"],
  perch: ["scenes", "bi-perch", "0 0 172 66"],
  walleye: ["scenes", "bi-walleye", "0 0 172 66"],
  smallmouth: ["lake-life", "bass", "0 0 172 80"],
  "largemouth": ["fish", "largemouth", "0 0 195 80"],
  "white-bass": ["fish", "white-bass", "0 0 181 80"],
  "rock-bass": ["fish", "rock-bass", "0 0 160 92"],
  "bluegill": ["fish", "bluegill", "0 0 150 92"],
  "pumpkinseed": ["fish", "pumpkinseed", "0 0 151 94"],
  "black-crappie": ["fish", "black-crappie", "0 0 169 86"],
  "muskie": ["fish", "muskie", "0 0 245 72"],
  "rainbow-trout": ["fish", "rainbow-trout", "0 0 222 76"],
  "brown-trout": ["fish", "brown-trout", "0 0 222 76"],
  "brook-trout": ["fish", "brook-trout", "0 0 222 76"],
  "lake-trout": ["fish", "lake-trout", "0 0 222 76"],
  "chinook": ["fish", "chinook", "0 0 248 83"],
  "sturgeon": ["fish", "sturgeon", "0 0 264 82"],
  "quillback": ["fish", "quillback", "0 0 199 90"],
  "bowfin": ["fish", "bowfin", "0 0 225 81"],
  "carp": ["fish", "carp", "0 0 209 91"],
  "catfish": ["fish", "catfish", "0 0 223 85"],
  "bullhead": ["fish", "bullhead", "0 0 184 84"],
  "redhorse": ["fish", "redhorse", "0 0 215 79"],
};

// Rectangles map each source into the game's original fish viewBox. The
// compact frame has transparent square padding. The larger swim image uses
// the same painted outline and places its snout at the original hook point.
const fishPictures = {
  perch: {
    sprite: [-0.255, -51.409, 173.382, 165.818], swim: [6.067, -3.170, 170.729, 68.793], full: [550, 280],
  },
  "rock-bass": {
    sprite: [-0.552, -29.818, 161.103, 157.091], swim: [-0.686, 0.482, 162.705, 92.195], full: [487, 280],
  },
  walleye: {
    sprite: [0.429, -52.364, 173.714, 168.727], swim: [6.775, -1.397, 166.718, 70.917], full: [623, 280],
  },
  pike: {
    sprite: [-4.172, -65.111, 238.345, 206.222], swim: [4.436, 2.541, 221.128, 72.896], full: [690, 230],
  },
  smallmouth: {
    sprite: [-1.172, -35.500, 174.345, 160.000], swim: [-0.517, 2.990, 174.152, 76.151], full: [593, 280],
  },
  muskie: {
    sprite: [-4.948, -69.824, 254.897, 222.118], swim: [2.813, 2.011, 240.770, 75.061], full: [690, 229],
  },
};

export function illustratedFish(id, treatment, cssClass = "") {
  const picture = fishPictures[id];
  const full = treatment === "full";
  const [x, y, width, height] = full ? [0, 0, ...picture.full] : picture[treatment];
  const viewBox = full ? `0 0 ${width} ${height}` : speciesArt[id][2];
  const file = treatment === "sprite" ? `sprites/${id}.png` : `${id}.webp`;
  return `<svg class="${cssClass}" viewBox="${viewBox}" aria-hidden="true"><image
    href="./assets/fishing/fish/${file}" x="${x}" y="${y}" width="${width}"
    height="${height}" preserveAspectRatio="none"/></svg>`;
}

export const collectibleSpecies = lakes["mille-lacs"].fish;
export { fishProfiles };
export function lureTip(id, hotDog = false) {
  const fish = collectibleSpecies.find(fish => fish.id === id);
  if (!fish) return;
  const lure = hotDog && fish.lure === 'minnow' ? 'hotdog' : fish.lure;
  return { lure, text: `Try ${lures[lure]} for ${fishProfiles[id].name}.` };
}
