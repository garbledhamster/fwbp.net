import Phaser from '../assets/vendor/phaser-4.2.1.esm.js';

// The Campaign clock owns motion. Phaser projects the current rig through the
// same camera offset as the existing lake art and fish sprites.
export function mountCampaignScene(viewport) {
  const parent = document.createElement('div');
  parent.className = 'campaign-scene';
  parent.setAttribute('aria-hidden', 'true');
  viewport.append(parent);
  let frame;
  let painted;
  let rig;
  let camera;

  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    // Phaser pools 2D canvases. A finder canvas created with alpha:false stays
    // opaque even after clearRect, hiding the lake beneath the line.
    canvas: document.createElement('canvas'),
    parent,
    transparent: true,
    banner: false,
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    scene: {
      create() {
        rig = this.add.graphics();
        camera = this.cameras.main;
        parent.dataset.ready = '';
      },
      update() {
        if (painted === frame) return;
        painted = frame;
        rig.clear();
        if (!frame) return;
        const { start, eye, style, bend, ready, linePull, scrollX, scrollY } = frame;
        camera.setScroll(scrollX, scrollY);
        const curve = new Phaser.Curves.QuadraticBezier(
          new Phaser.Math.Vector2(start.x, start.y),
          new Phaser.Math.Vector2(start.x + bend, start.y + (eye.y - start.y) * .72),
          new Phaser.Math.Vector2(eye.x, eye.y),
        );
        const color = Number.parseInt((linePull ? style.pull : style.color).slice(1), 16);
        rig.lineStyle(style.width + (linePull ? .65 : 0), color);
        rig.strokePoints(curve.getPoints(32), false);
        rig.fillStyle(0xffd688).fillCircle(eye.x, eye.y, 1.5);
        if (ready) {
          rig.lineStyle(2, 0xffd75b, .95).strokeCircle(eye.x, eye.y, 12);
        }
      },
    },
  });
  return {
    draw(next) { frame = next; },
    destroy() {
      game.destroy(true);
      parent.remove();
    },
  };
}
