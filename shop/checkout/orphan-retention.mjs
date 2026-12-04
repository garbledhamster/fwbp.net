import {keyFor} from './customer-art.mjs';

// Both reservations and order insertion are decided in one D1 statement. Never
// create a Stripe session when the statement reports no inserted row.
export async function insertReservedOrder(db,{ref,owner,upload,digest,cart,quantity,amount,currency,shipping=null}) {
  if (!/^[a-f0-9]{32}$/.test(ref||'') || !/^[a-f0-9]{64}$/.test(owner||'') || !/^[a-f0-9]{32}$/.test(upload||'') || !/^[a-f0-9]{64}$/.test(digest||'') || !Array.isArray(cart) || !Number.isInteger(quantity) || quantity<1 || quantity>5 || !Number.isSafeInteger(amount) || amount<0 || currency!=='usd') throw Error('Invalid order');
  const source=await keyFor(owner,upload),render='private-renders/'+digest;
  const result=await db.prepare(`INSERT INTO checkout_orders(ref,cart_json,quantity,amount,currency,address_json,status)
    SELECT ?,?,?,?,?,?,'awaiting_payment'
    WHERE EXISTS(SELECT 1 FROM customer_art_order_sources s JOIN customer_art_objects o ON o.object_key=s.object_key WHERE s.order_ref=? AND s.object_key=? AND o.state='ready')
      AND EXISTS(SELECT 1 FROM customer_art_order_sources s JOIN customer_art_objects o ON o.object_key=s.object_key WHERE s.order_ref=? AND s.object_key=? AND o.state='ready')
      AND (? IS NULL OR NOT EXISTS(SELECT 1 FROM checkout_orders WHERE status <> 'expired'))`)
    .bind(ref,JSON.stringify(cart),quantity,amount,currency,shipping ? JSON.stringify(shipping) : null,ref,source,ref,render,shipping?.name ?? null).run();
  return result.meta.changes===1;
}

// Only run once every custom checkout uses insertReservedOrder. References for
// existing orders are deliberately retained for provider reconciliation.
export async function pruneOrphanReservations(db,{now=Date.now,graceMs=86400000}={}) {
  if (!db?.prepare || !Number.isSafeInteger(graceMs) || graceMs<86400000) throw Error('Invalid retention configuration');
  const result=await db.prepare(`DELETE FROM customer_art_order_sources
    WHERE reserved_at <= ? AND NOT EXISTS (SELECT 1 FROM checkout_orders WHERE ref=customer_art_order_sources.order_ref)`)
    .bind(now()-graceMs).run();
  return result.meta.changes;
}
