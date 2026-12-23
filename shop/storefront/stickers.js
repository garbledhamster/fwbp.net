'use strict';
const stickers = {
  'first-ice': { name: 'First Ice', tag: 'A look down through the ice' },
  'walleye-water': { name: 'Walleye Water', tag: 'A gold-eye walleye field badge' },
  'jig-box': { name: 'Jig Box', tag: 'An ice spoon pulled from the tackle tray' }
};
const surfaces = { tackle: 'Tackle box', laptop: 'Laptop', bottle: 'Water bottle' };
const designs = document.getElementById('sticker-designs');
const sizes = document.getElementById('sticker-sizes');
let active = 'first-ice';
let size = '3';
function update() {
  const sticker = stickers[active];
  const sizeLabel = size === '5.5' ? '5½' : size;
  const base = `${active}-${size.replace('.', 'p')}`;
  for (const control of designs.querySelectorAll('button')) control.setAttribute('aria-pressed', String(control.value === active));
  for (const control of sizes.querySelectorAll('button')) control.setAttribute('aria-pressed', String(control.value === size));
  document.getElementById('selected-name').textContent = sticker.name;
  document.getElementById('selected-tag').textContent = sticker.tag;
  const rulerPath = `/stickers-assets/ruler-views/${base}.png`;
  const ruler = document.getElementById('ruler-image');
  ruler.src = rulerPath;
  ruler.alt = `${sticker.name} on a ${size} by ${size} inch backing, shown with a full 12-inch ruler`;
  document.getElementById('download-ruler').href = rulerPath;
  document.getElementById('reference-size').textContent = `${sizeLabel}″ × ${sizeLabel}″ nominal backing`;
  const pair = active === 'walleye-water' && size === '3' ? ['bottle', 'tackle'] : active === 'jig-box' ? ['laptop', 'tackle'] : ['tackle', 'laptop'];
  pair.forEach((surface, i) => {
    const figure = document.getElementById(i ? 'lifestyle-two' : 'lifestyle-one');
    const photo = figure.querySelector('img');
    photo.src = `/stickers-assets/mockups/${base}-${surface}.png`;
    photo.alt = `${sticker.name} sticker placement mockup on a ${surfaces[surface].toLowerCase()}`;
    figure.querySelector('figcaption').textContent = `${surfaces[surface]} mockup`;
  });
}
designs.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (control && stickers[control.value]) { active = control.value; update(); }
});
sizes.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (control && ['3', '4', '5.5'].includes(control.value)) { size = control.value; update(); }
});
