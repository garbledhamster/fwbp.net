// Keep the opening, the climber and the front lip in the same ground plane.
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const drawable = image => image?.complete && image.naturalWidth;
const mix = (a, b, t) => a + (b - a) * t;

export function paintRecovery(ctx, art, anchor, exitAnchor, size, recovery, reduced, walkPose) {
  const fallTime = reduced ? 1 : clamp(recovery.fallMs / 250);
  const fall = fallTime * fallTime * (3 - 2 * fallTime);
  const phase = reduced || recovery.shownPulls >= recovery.pulls ? 0 : clamp(recovery.pullMs / 420);
  const eased = phase * phase * (3 - 2 * phase);
  const progress = clamp((recovery.shownPulls + eased) / 6);
  const exitPhase = clamp((progress - 5 / 6) * 6);
  const exit = exitPhase * exitPhase * (3 - 2 * exitPhase);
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
  if (exit < .65 && drawable(art.climb)) {
    const width = size * 1.05;
    const height = size * (.50 + progress * .27);
    ctx.save();
    ctx.globalAlpha = fall;
    ctx.beginPath();
    ctx.rect(anchor.x - openingWidth * .5, anchor.y - size * 2, openingWidth, size * 2 + size * .18);
    ctx.clip();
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
  if (exit >= .65) {
    // The rim pose stays at anchor until the pose change. Begin the lane
    // movement at that same anchor, rather than jumping partway across it.
    const laneTravel = clamp((exit - .65) / .35);
    const x = mix(anchor.x, exitAnchor.x, laneTravel);
    const y = mix(anchor.y, exitAnchor.y, laneTravel);
    if (!reduced && drawable(art.cycle) && walkPose) {
      const scale = size / 448;
      ctx.drawImage(art.cycle, walkPose.index % 4 * 224, Math.floor(walkPose.index / 4) * 448, 224, 448,
        x - 112 * scale, y - walkPose.contactY * scale, 224 * scale, size);
    } else {
      const standing = drawable(art.walk?.[0]) ? art.walk[0] : art.rider;
      if (drawable(standing)) {
        const width = size * standing.naturalWidth / standing.naturalHeight;
        ctx.drawImage(standing, x - width * .5, y - size * (400 / 448), width, size);
      }
    }
  }
}
