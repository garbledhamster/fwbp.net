import assert from 'node:assert/strict';
import test from 'node:test';
import { cartChristmasDrop, christmasCheckoutWindow, christmasPaymentStatus } from './christmas-art.mjs';

const start = Date.parse('2026-12-01T06:00:00Z');
const end = Date.parse('2026-12-26T06:00:00Z');
const art = 'bryan-christmas-hat-2026';
const cart = [{ prints: [{ label: 'Front', layers: [{ art, artworkVersion: '1' }] }] }];

test('Christmas availability uses Central midnight at both edges', () => {
  const drop = cartChristmasDrop(cart);
  assert.equal(drop.start, start);
  assert.equal(drop.end, end);
  assert.equal(christmasCheckoutWindow(drop, start - 1).state, 'upcoming');
  assert.equal(christmasCheckoutWindow(drop, start).state, 'active');
  assert.equal(christmasCheckoutWindow(drop, end - 1).state, 'checkout_closed');
  assert.equal(christmasCheckoutWindow(drop, end).state, 'expired');
  assert.equal(christmasCheckoutWindow(drop, end - 32 * 60_000).expiresAt, end / 1000);
});

test('stock designs are independent and unrecognized Christmas art cannot be sold', () => {
  assert.equal(cartChristmasDrop([{ prints: [{ art: 'fwbp-classic' }] }]), null);
  assert.throws(() => cartChristmasDrop([{ prints: [{ art: 'bryan-christmas-hat-2027' }] }]), /Unknown Christmas artwork/);
  assert.throws(() => cartChristmasDrop([{ prints: [{ art, artworkVersion: 'old' }] }]), /Unknown Christmas artwork/);
});

test('provider payment time controls fulfillment even if the event arrives late', () => {
  const drop = cartChristmasDrop(cart);
  assert.equal(christmasPaymentStatus(drop, (end - 1000) / 1000), 'paid_pending_draft');
  assert.equal(christmasPaymentStatus(drop, end / 1000), 'review_seasonal_cutoff');
  assert.throws(() => christmasPaymentStatus(drop, null), /Missing seasonal payment time/);
});
