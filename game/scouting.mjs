import Phaser from '../assets/vendor/phaser-4.2.1.esm.js';
import { campaignDepthBand, campaignRosterCandidates } from './rules.mjs?v=walking-encounters';
import { shopItems } from './profile.mjs?v=walking-encounters';

// One projection feeds both instruments; the roster remains the saved day's source.
export function scoutingReturns(cell, roster) {
  const bands = campaignDepthBand(cell.depthFt) + 1;
  return campaignRosterCandidates(cell, roster).map(fish => ({ ...fish,
    vertical: (fish.depth + fish.y / 100) / bands,
    size: Math.max(.5, Math.min(1.5, (fish.specimen?.length ?? 12) / 20)),
  }));
}

export function openScouting({ cell, roster, equipped, onFish, onMap }) {
  const returns = scoutingReturns(cell, roster ?? []);
  const bothTools = equipped.sonar && equipped.camera;
  const cameraItem = shopItems.find(item => item.category === 'camera');
  const dialog = document.createElement('dialog');
  dialog.className = 'fishing-frame scouting-dialog';
  dialog.setAttribute('aria-labelledby', 'scouting-title');
  dialog.innerHTML = `<header><h2 id="scouting-title">Hole ${cell.id} · ${cell.depthFt} ft</h2><p>Look before you fish. Scanning uses no attempt.</p></header>
    ${bothTools ? `<div class="scouting-tabs" role="group" aria-label="Scouting tools">
      <button type="button" data-tool="sonar">Fish finder</button>
      <button type="button" data-tool="camera">Underwater camera</button>
    </div>` : `<h3 tabindex="-1">${equipped.sonar ? 'Fish finder' : 'Underwater camera'}</h3>`}
    <div class="scouting-pan" hidden aria-label="Camera direction"><button type="button" data-pan="-1">Look left</button><button type="button" data-pan="1">Look right</button></div><div class="scouting-screen" aria-label="Scouting display"></div><p data-scout-summary role="status"></p>
    ${equipped.sonar && !equipped.camera && cameraItem ? `<div class="scouting-camera-help">
      <button type="button" data-camera-help aria-expanded="false" aria-controls="scouting-camera-requirements"><span aria-hidden="true">🔒</span> Underwater camera</button>
      <p id="scouting-camera-requirements" role="status" hidden></p>
    </div>` : ''}
    <footer><button type="button" data-scout-map>Move to map</button><button type="button" data-scout-fish ${returns.length ? '' : 'disabled'}>Fish this hole</button></footer>`;
  document.body.append(dialog);
  const screen = dialog.querySelector('.scouting-screen');
  const summary = dialog.querySelector('[data-scout-summary]');
  let game;
  let camera;
  let pan = 120;
  function show(tool) {
    game?.destroy(true);
    screen.replaceChildren();
    screen.removeAttribute('data-scout-ready');
    camera = undefined; pan = 120;
    dialog.querySelector('.scouting-pan').hidden = tool !== 'camera';
    dialog.querySelectorAll('[data-tool]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tool === tool)));
    summary.textContent = returns.length ? `${returns.length} fish in this hole. Position and size are estimates.` : 'No fish in this hole today.';
    game = new Phaser.Game({ type: Phaser.CANVAS, parent: screen, width: 600, height: 320, banner: false,
      audio: { noAudio: true }, input: { keyboard: false, mouse: false, touch: false },
      scene: { preload() { if (tool === 'camera') {
          const habitat = cell.habitat === 'Reef edge' ? 'deep-reef' : cell.habitat === 'Deep basin' ? 'mille-lacs-deep-basin' : cell.depthFt > 10 ? 'weed-edge' : 'cutaway-midday';
          this.load.image('habitat', `./assets/fishing/lake/${habitat}.webp`);
          for (const id of new Set(returns.map(fish => fish.speciesId))) this.load.image(id, `./assets/fishing/fish/sprites/${id}.png`);
        } },
        create() {
          camera = this.cameras.main;
          if (tool === 'camera') {
            this.add.image(420, 320, 'habitat').setOrigin(.5, 1).setDisplaySize(840, 455);
            camera.setScroll(pan, 0);
          }
          const g = this.add.graphics();
          if (tool === 'sonar') {
            g.fillStyle(0x071c27).fillRect(0, 0, 600, 320);
            g.lineStyle(1, 0x75c1a3, .45);
            for (let i = 0; i <= 4; i++) {
              const y = 28 + i * 62.5;
              g.lineBetween(46, y, 600, y);
              this.add.text(4, y - 8, `${Math.round(cell.depthFt * i / 4)} ft`, { fontFamily: 'Barlow Condensed, sans-serif', fontSize: '36px', color: '#e9f6da' });
            }
            g.fillStyle(0x759b78).fillRect(0, 298, 600, 22);
          }
          for (const fish of returns) {
            const x = fish.x * 8.4 - (tool === 'sonar' ? 120 : 0), y = 28 + fish.vertical * 250;
            if (tool === 'sonar') {
              g.fillStyle(0xf8c75a).fillEllipse(x, y, 18 + fish.size * 22, 8 + fish.size * 5);
            } else {
              this.add.image(x, y, fish.speciesId).setDisplaySize(70 + fish.size * 55, 35 + fish.size * 28);
            }
          }
          if (tool === 'sonar' && !document.body.hasAttribute('data-reduced') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const sweep = this.add.rectangle(0, 160, 5, 276, 0x8bffcc, .3);
            this.tweens.add({ targets: sweep, x: 600, duration: 4000, repeat: -1 });
          }
          screen.setAttribute('data-scout-ready', '');

        } },
    });
  }
  function close(next) { dialog.close(); game?.destroy(true); dialog.remove(); next(); }
  dialog.querySelectorAll('[data-tool]').forEach(button => button.onclick = () => show(button.dataset.tool));
  const cameraHelp = dialog.querySelector('[data-camera-help]');
  if (cameraHelp) cameraHelp.onclick = () => {
    const requirements = dialog.querySelector('#scouting-camera-requirements');
    requirements.hidden = !requirements.hidden;
    cameraHelp.setAttribute('aria-expanded', String(!requirements.hidden));
    requirements.textContent = requirements.hidden ? '' : `Equip the camera from Tackle Shop. It costs ${cameraItem.cost} coins${cameraItem.level ? ` and unlocks at level ${cameraItem.level}` : ''}.`;
  };
  dialog.querySelectorAll('[data-pan]').forEach(button => button.onclick = () => {
    pan = Math.max(0, Math.min(240, pan + Number(button.dataset.pan) * 100));
    screen.dataset.pan = String(pan);
    camera?.setScroll(pan, 0);
  });
  dialog.querySelector('[data-scout-map]').onclick = () => close(onMap);
  dialog.querySelector('[data-scout-fish]').onclick = () => close(onFish);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(onMap); });
  dialog.showModal();
  show(equipped.sonar ? 'sonar' : 'camera');
  dialog.querySelector('[data-tool], h3').focus();
}
