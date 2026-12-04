export async function invoiceLedgerAvailable(db) {
  try {
    await db.prepare(`SELECT invoice.total_cents, adjustment.refunded_cents
      FROM checkout_invoices AS invoice LEFT JOIN checkout_invoice_adjustments AS adjustment
      ON adjustment.order_ref=invoice.order_ref LIMIT 0`).bind().all();
    return true;
  } catch { return false; }
}

export function snapshotInvoicePrice(quote) {
  const {name,style,color,size,artwork,quantity,unitCents,shippingCents,taxCents}=quote;
  return {description:[name,style,`${color} ${size}`,artwork].join(' · '),quantity,unitCents,shippingCents,taxCents};
}

export function recordInvoice(db,{order,session,charge,event}) {
  const price=order.cart?.[0]?.invoicePrice;
  if (!price || price.quantity!==order.quantity) throw Error('Missing invoice price');
  const {description,quantity,unitCents,shippingCents,taxCents}=price;
  const subtotal=quantity*unitCents;
  if (!description || ![unitCents,shippingCents,taxCents,subtotal].every(amount=>Number.isSafeInteger(amount) && amount>=0) || subtotal+shippingCents+taxCents!==order.amount) throw Error('Invalid invoice price');
  const stripeInvoice=typeof session.invoice==='string' && /^in_[A-Za-z0-9_]+$/.test(session.invoice) ? session.invoice : null;
  return db.prepare(`INSERT INTO checkout_invoices
    (order_ref,number,issuer,description,quantity,unit_cents,subtotal_cents,shipping_cents,tax_cents,total_cents,currency,
     stripe_session,stripe_payment_intent,stripe_charge,stripe_invoice,payment_event)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(order_ref) DO NOTHING`)
    .bind(order.ref,'FWBP-'+order.ref.toUpperCase(),'Fishing With Bryan Prokuski',description,quantity,unitCents,subtotal,
      shippingCents,taxCents,order.amount,order.currency,session.id,charge.payment_intent,charge.id,stripeInvoice,event.id);
}

export function recordInvoiceAdjustment(db,{order,event,charge,disputed}) {
  return db.prepare(`INSERT INTO checkout_invoice_adjustments (stripe_event,order_ref,event_type,refunded_cents,disputed)
    VALUES (?,?,?,?,?) ON CONFLICT(stripe_event) DO NOTHING`)
    .bind(event.id,order.ref,event.type,charge.amount_refunded,Number(disputed));
}

export async function getInvoice(db,orderRef) {
  const invoice=await db.prepare('SELECT * FROM checkout_invoices WHERE order_ref=?').bind(orderRef).first();
  if (!invoice) return null;
  const {results:adjustments}=await db.prepare(`SELECT stripe_event,event_type,refunded_cents,disputed,recorded_at
    FROM checkout_invoice_adjustments WHERE order_ref=? ORDER BY recorded_at,stripe_event`).bind(orderRef).all();
  return {invoice,adjustments};
}
