// Local launch rehearsal. This module has no network client or production routes.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const starterOffer = { product:'tee', model:108, color:'White', size:'M', variantId:4874,
  art:'fwbp-classic', price:2800, shipping:495, currency:'usd' };
const paidEvents = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);

function verify(raw, header, secret, now) {
  const parts = String(header).split(',').map(part => part.trim());
  const timestamp = Number(parts.find(part => part.startsWith('t='))?.slice(2));
  const signatures = parts.filter(part => /^v1=[\da-f]{64}$/i.test(part)).map(part => Buffer.from(part.slice(3),'hex'));
  const digest = createHmac('sha256',secret).update(`${timestamp}.`).update(raw).digest();
  if (!Number.isInteger(timestamp) || Math.abs(now() - timestamp) > 300
      || !signatures.some(signature => timingSafeEqual(signature,digest))) throw Error('Invalid signature');
  return JSON.parse(raw);
}

function verifyCart(cart) {
  const line = cart?.[0];
  const exactVariant = ['product','model','color','size','variantId'].every(key => line?.[key] === starterOffer[key]);
  const prints = line?.prints?.filter(print => print.art || print.layers?.length || print.gridSettings?.fills?.length);
  if (cart?.length !== 1 || !exactVariant || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 5
      || prints?.length !== 1 || prints[0].label !== 'Front' || prints[0].art !== starterOffer.art
      || prints[0].layers?.length > 1 || prints[0].gridSettings?.fills?.length) throw Error('Unsupported cart for rehearsal');
  return line;
}

export function openRehearsal(path, { secret, now, stripe, printful }) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, sessionId TEXT NOT NULL UNIQUE,
      cart TEXT NOT NULL, address TEXT NOT NULL, amount INTEGER NOT NULL,
      status TEXT NOT NULL, draftId TEXT
    );
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY);
  `);
  const findOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const findSession = db.prepare('SELECT * FROM orders WHERE sessionId = ?');
  const rememberEvent = db.prepare('INSERT OR IGNORE INTO events VALUES (?)');
  const setStatus = db.prepare('UPDATE orders SET status = ? WHERE id = ?');

  function read(id) {
    const row = findOrder.get(id);
    return row && { ...row, cart:JSON.parse(row.cart), address:JSON.parse(row.address) };
  }

  function start({ id, sessionId, cart, address }) {
    const line = verifyCart(cart);
    if (!/^[\da-z_-]{1,32}$/i.test(id) || !sessionId.startsWith('cs_test_')) throw Error('Test order required');
    if (address?.country_code !== 'US' || !['name','address1','city','state_code','zip'].every(key => address[key])) throw Error('Complete rehearsal shipping address required');
    const amount = starterOffer.price * line.quantity + starterOffer.shipping;
    db.prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, 'awaiting_payment', NULL)")
      .run(id,sessionId,JSON.stringify(cart),JSON.stringify(address),amount);
    return read(id);
  }

  function receive(raw, header) {
    const event = verify(raw,header,secret,now);
    if (event.livemode !== false || !event.data?.object?.id?.startsWith('cs_test_')) throw Error('Test mode required');
    if (typeof event.id !== 'string' || !event.id) throw Error('Event ID required');
    if (!paidEvents.has(event.type) && event.type !== 'checkout.session.expired') return 'ignored';
    const session = stripe.retrieve(event.data.object.id);
    if (session?.livemode !== false || session.id !== event.data.object.id) throw Error('Test Checkout Session required');
    const paid = session.payment_status === 'paid';
    db.exec('BEGIN IMMEDIATE');
    try {
      const order = findSession.get(session.id);
      if (!order) throw Error('Unknown Checkout Session');
      if (paidEvents.has(event.type) && paid && (session.amount_total !== order.amount || session.currency !== starterOffer.currency)) {
        throw Error('Amount or currency does not match the server quote');
      }
      let result = 'duplicate';
      if (rememberEvent.run(event.id).changes) {
        if (order.status === 'paid_pending_draft' || order.status === 'draft') result = 'already_paid';
        else if (order.status === 'canceled') result = 'review_canceled';
        else if (order.status.startsWith('review_')) result = order.status;
        else if (event.type === 'checkout.session.expired') {
          if (paid) result = 'review_canceled';
          else { setStatus.run('canceled',order.id); result = 'canceled'; }
        } else if (paid) { setStatus.run('paid_pending_draft',order.id); result = 'paid'; }
        else result = 'unpaid';
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function makeDraft(id) {
    const order = read(id);
    if (!['paid_pending_draft','draft'].includes(order?.status)) throw Error('Paid order required before drafting');
    const line = order.cart[0];
    const request = { external_id:id, confirm:false, recipient:order.address,
      items:[{variant_id:line.variantId, quantity:line.quantity, files:[{type:'front',id:'SIMULATED_CLASSIC_FRONT_FILE'}]}] };
    const prior = printful.find(id);
    if (!prior && order.draftId) throw Error('Previously recorded draft is missing, review before retrying');
    const draft = prior ?? printful.create(request);
    if (draft.status !== 'draft' || draft.body?.external_id !== id || !draft.id) throw Error('Expected a matching unconfirmed draft');
    db.prepare("UPDATE orders SET status = 'draft', draftId = ? WHERE id = ? AND status = 'paid_pending_draft'").run(draft.id,id);
    return draft;
  }

  function hold(id, reason) {
    if (!['refund','dispute'].includes(reason) || !read(id)) throw Error('Known order and review reason required');
    setStatus.run(`review_${reason}`,id);
    return read(id);
  }

  return { start, read, receive, makeDraft, hold, close:() => db.close() };
}
