import '../storefront/christmas-artwork.js';

const christmasArtwork = new Map(globalThis.TackleChristmasArtwork.map(entry => [entry.id, entry]));
const stripeMinimumSeconds = 30 * 60;
const setupAllowanceSeconds = 60;
const maximumSessionSeconds = 24 * 60 * 60;

export function cartChristmasDrop(cart) {
  if (!Array.isArray(cart)) return null;
  const selected = [];
  for (const item of cart) {
    if (!Array.isArray(item?.prints)) continue;
    for (const print of item.prints) {
      const layers = Array.isArray(print?.layers) ? [print, ...print.layers] : [print];
      for (const layer of layers) {
        const art = layer?.art;
        if (typeof art !== 'string' || !art.startsWith('bryan-christmas-')) continue;
        const entry = christmasArtwork.get(art);
        if (!entry || (layer.artworkVersion != null && String(layer.artworkVersion) !== entry.version)) {
          throw new Error('Unknown Christmas artwork');
        }
        if (!selected.includes(entry)) selected.push(entry);
      }
    }
  }
  if (!selected.length) return null;
  return {
    artwork: selected.map(({id, version, name}) => ({id, version, name})),
    start: Math.max(...selected.map(entry => Date.parse(entry.availability.start))),
    end: Math.min(...selected.map(entry => Date.parse(entry.availability.end)))
  };
}

export function christmasCheckoutWindow(drop, now = Date.now()) {
  const deadline = drop.end - (stripeMinimumSeconds + setupAllowanceSeconds) * 1000;
  if (now < drop.start) return {state:'upcoming', deadline};
  if (now >= drop.end) return {state:'expired', deadline};
  if (now >= deadline) return {state:'checkout_closed', deadline};
  const expiresAt = Math.min(drop.end / 1000, Math.floor(now / 1000) + maximumSessionSeconds);
  return {state:'active', expiresAt, deadline};
}

export function christmasPaymentStatus(drop, paidSeconds) {
  if (!Number.isSafeInteger(paidSeconds) || paidSeconds <= 0) throw new Error('Missing seasonal payment time');
  const paidAt = paidSeconds * 1000;
  return paidAt >= drop.start && paidAt < drop.end ? 'paid_pending_draft' : 'review_seasonal_cutoff';
}
