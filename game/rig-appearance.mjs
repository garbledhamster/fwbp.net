const starterLine = 'starter-line';
const starterHook = 'starter-hook';

// The positions mark the painted eye and hook point in each image. They let
// the same art hang from its eye or stay attached to the fish by its point.
export const tacklePath = id => `./assets/fishing/tackle/${id}.${id === 'hotdog' ? 'svg' : 'webp'}`;

const sprites = {
  hotdog: { width: 34, height: 25.5, eye: [.16, .13], point: [.83, .47] },
  jig: { width: 27, height: 17, eye: [.10, .14], point: [.76, .53] },
  spoon: { width: 23, height: 23, eye: [.22, .13], point: [.72, .74] },
  'starter-hook': { width: 16, height: 18, eye: [.17, .10], point: [.79, .44] },
  'finesse-hook': { width: 29, height: 20, eye: [.10, .12], point: [.77, .32] },
  'octopus-hook': { width: 19, height: 19, eye: [.13, .10], point: [.65, .38] },
  'pro-hook': { width: 30, height: 22, eye: [.12, .13], point: [.73, .46] },
};

const lines = {
  [starterLine]: { color: '#ffedbd', pull: '#ffda91', width: 1.5 },
  'stronger-line': { color: '#c6ecaa', pull: '#e7ffbd', width: 2 },
  'pro-line': { color: '#a5e6ff', pull: '#dcf8ff', width: 2.6 },
};

export function createRigAppearance(line) {
  const rig = line.querySelector('.fishing-line-rig');
  const eye = rig.querySelector('.fishing-line-eye');
  const tackle = rig.querySelector('[data-rig-art]');
  const minnow = rig.querySelector('[data-rig-minnow]');
  const worm = rig.querySelector('[data-rig-waxworm]');
  let current;
  let appearance;

  return (lure, campaign, attached, facingRight) => {
    const lineId = Object.hasOwn(lines, campaign?.line?.id) ? campaign.line.id : starterLine;
    const hook = campaign?.hook;
    const hookId = hook?.lure === lure && Object.hasOwn(sprites, hook.id) ? hook.id : starterHook;
    const bait = campaign?.baits?.find(item => item.lure === lure)?.id ?? '';
    const key = `${lure}/${lineId}/${hookId}/${bait}/${attached}/${facingRight}`;
    if (current === key) return appearance;
    current = key;

    const art = hookId !== starterHook || lure === 'minnow' ? hookId : lure;
    const { width, height, eye: tie, point } = sprites[art];
    const [eyeX, eyeY] = [tie[0] * width, tie[1] * height];
    const [pointX, pointY] = [point[0] * width, point[1] * height];
    const left = attached ? -pointX : -eyeX;
    const top = attached ? -pointY : -eyeY;
    const x = (left + eyeX) * (facingRight ? -1 : 1);
    const y = top + eyeY;

    line.dataset.lineTier = lineId;
    rig.dataset.hook = hookId;
    rig.dataset.lure = lure;
    rig.dataset.bait = bait;
    rig.toggleAttribute('data-attached', attached);
    tackle.setAttribute('href', tacklePath(art));
    tackle.setAttribute('x', left);
    tackle.setAttribute('y', top);
    tackle.setAttribute('width', width);
    tackle.setAttribute('height', height);
    tackle.setAttribute('transform', facingRight ? 'scale(-1 1)' : '');
    eye.setAttribute('cx', x);
    eye.setAttribute('cy', y);

    const baitX = left + pointX;
    const baitY = top + pointY;
    minnow.toggleAttribute('hidden', attached || lure !== 'minnow');
    minnow.setAttribute('width', bait === 'live-minnow' ? 29 : 23);
    minnow.setAttribute('height', bait === 'live-minnow' ? 14 : 11);
    minnow.setAttribute('transform', `translate(${baitX - 2} ${baitY - 5}) rotate(-12)`);
    worm.toggleAttribute('hidden', attached || bait !== 'waxworm-bait');
    worm.setAttribute('transform', `translate(${baitX - 2} ${baitY - 3})`);

    const style = lines[lineId];
    line.style.setProperty('--rig-line-color', style.color);
    line.style.setProperty('--rig-pull-color', style.pull);
    line.style.setProperty('--rig-line-width', style.width);
    appearance = { x, y, style };
    return appearance;
  };
}
