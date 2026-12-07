import { RECOVERY_PULL_MS, RECOVERY_EXIT_MS, recoveryExitProgress } from './ice-travel-engine.mjs?v=continuous-crossing';

// Keep the opening, the climber and the front lip in the same ground plane.
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const drawable = image => image?.complete && image.naturalWidth;
const mix = (a, b, t) => a + (b - a) * t;

export function paintRecovery(ctx, art, anchor, exitAnchor, size, recovery, reduced, walkPose) {
  const fallTime = reduced ? 1 : clamp(recovery.fallMs / 250);
  const fall = fallTime * fallTime * (3 - 2 * fallTime);
  const active = !reduced && recovery.shownPulls < recovery.pulls;
  const duration = recovery.shownPulls === 5 ? RECOVERY_EXIT_MS : RECOVERY_PULL_MS;
  const phase = active ? clamp(recovery.pullMs / duration) : 0;
  const eased = phase * phase * (3 - 2 * phase);
  const progress = clamp((recovery.shownPulls + eased) / 6);
  const exit = recoveryExitProgress(recovery);
  const openingWidth = size * 1.26;
  const openingHeight = size * .42;

  // The old broken-ice image is a cut-out strip with hard rectangular ends;
  // a complete elliptical opening avoids exposing those cuts beside Bryan.
  ctx.fillStyle = '#c2dbe2';
  ctx.beginPath();
  ctx.ellipse(anchor.x, anchor.y, openingWidth * .42, openingHeight * .40, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#183947';
  ctx.beginPath();
  ctx.ellipse(anchor.x, anchor.y, openingWidth * .36, openingHeight * .30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dip the actual outgoing walk pose below the near edge on the fall.
  if (fall < 1 && drawable(art.cycle) && walkPose) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(anchor.x - size, anchor.y - size * 2, size * 2, size * 2 + size * .05);
    ctx.clip();
    ctx.globalAlpha = 1 - fall;
    const scale = size / 448;
    ctx.drawImage(art.cycle, walkPose.index % 4 * 224, Math.floor(walkPose.index / 4) * 448, 224, 448,
      anchor.x - 112 * scale, anchor.y - walkPose.contactY * scale + size * .40 * fall, 224 * scale, size);
    ctx.restore();
  }

  // Both mittens in the dedicated pose remain fixed on the same rim. Each
  // requested pull raises the torso; no timer alone advances climb progress.
  if (exit === 0 && drawable(art.climb)) {
    const width = size * 1.05;
    const effort = active ? Math.sin(Math.PI * phase) : 0;
    const height = size * (.50 + progress * .27 - effort * .012);
    ctx.save();
    ctx.globalAlpha = fall;
    ctx.beginPath();
    ctx.rect(anchor.x - openingWidth * .5, anchor.y - size * 2, openingWidth, size * 2 + size * .18);
    ctx.clip();
    // Lean through each effort around the mitten line, so the grip stays
    // planted rather than moving with the shoulders.
    const pivotY = anchor.y + size * .11;
    const lean = (recovery.shownPulls % 2 ? -1 : 1) * effort * .05;
    ctx.translate(0, pivotY);
    ctx.transform(1, 0, lean, 1, 0, 0);
    ctx.translate(0, -pivotY);
    ctx.drawImage(art.climb, anchor.x - width / 2, anchor.y - height * .92 + size * .10, width, height);
    ctx.restore();
  }

  ctx.strokeStyle = '#e6f1f2';
  ctx.lineWidth = Math.max(2, size * .018);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(anchor.x - openingWidth * .38, anchor.y + openingHeight * .17);
  ctx.quadraticCurveTo(anchor.x, anchor.y + openingHeight * .42, anchor.x + openingWidth * .38, anchor.y + openingHeight * .17);
  ctx.stroke();

  // Finish on the same adjacent-lane gait frame used by normal walking.
  if (exit > 0) {
    const laneTravel = exit;
    const x = mix(anchor.x, exitAnchor.x, laneTravel);
    const y = mix(anchor.y, exitAnchor.y, laneTravel);
    if (!reduced && drawable(art.cycle) && walkPose) {
      const scale = size / 448;
      // Begin at the climbing pose's head height, then rise while the lower
      // body emerges from behind the rim. Opaque rendering avoids ghosting.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - size, y - size * 2, size * 2, size * 2 + size * (.12 + .5 * laneTravel));
      ctx.clip();
      const headMatch = size * .30 * (1 - laneTravel);
      ctx.drawImage(art.cycle, walkPose.index % 4 * 224, Math.floor(walkPose.index / 4) * 448, 224, 448,
        x - 112 * scale, y - walkPose.contactY * scale + headMatch, 224 * scale, size);
      ctx.restore();
    } else {
      const standing = drawable(art.walk?.[0]) ? art.walk[0] : art.rider;
      if (drawable(standing)) {
        const width = size * standing.naturalWidth / standing.naturalHeight;
        ctx.drawImage(standing, x - width * .5, y - size * (400 / 448), width, size);
      }
    }
  }
}
