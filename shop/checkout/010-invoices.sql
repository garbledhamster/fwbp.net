CREATE TABLE checkout_invoices (
  order_ref TEXT PRIMARY KEY REFERENCES checkout_orders(ref),
  number TEXT NOT NULL UNIQUE,
  issuer TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents = unit_cents * quantity),
  shipping_cents INTEGER NOT NULL CHECK (shipping_cents >= 0),
  tax_cents INTEGER NOT NULL CHECK (tax_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents = subtotal_cents + shipping_cents + tax_cents),
  currency TEXT NOT NULL,
  stripe_session TEXT NOT NULL UNIQUE,
  stripe_payment_intent TEXT NOT NULL UNIQUE,
  stripe_charge TEXT NOT NULL UNIQUE,
  stripe_invoice TEXT,
  payment_event TEXT NOT NULL REFERENCES checkout_events(id),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE checkout_invoice_adjustments (
  stripe_event TEXT PRIMARY KEY REFERENCES checkout_events(id),
  order_ref TEXT NOT NULL REFERENCES checkout_invoices(order_ref),
  event_type TEXT NOT NULL,
  refunded_cents INTEGER NOT NULL CHECK (refunded_cents >= 0),
  disputed INTEGER NOT NULL CHECK (disputed IN (0,1)),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX checkout_invoice_adjustments_order ON checkout_invoice_adjustments(order_ref);
