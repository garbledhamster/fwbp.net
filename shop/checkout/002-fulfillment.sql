ALTER TABLE checkout_orders ADD COLUMN draft_id TEXT;
ALTER TABLE checkout_orders ADD COLUMN fulfillment_status TEXT;
ALTER TABLE checkout_orders ADD COLUMN fulfillment_reason TEXT;
ALTER TABLE checkout_orders ADD COLUMN draft_claim TEXT;
ALTER TABLE checkout_orders ADD COLUMN draft_claim_until INTEGER;

CREATE UNIQUE INDEX checkout_draft_id ON checkout_orders(draft_id);
CREATE INDEX checkout_draft_ready ON checkout_orders(status, draft_claim_until);

CREATE TABLE checkout_controls (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  order_intake_open INTEGER NOT NULL DEFAULT 0 CHECK (order_intake_open IN (0, 1)),
  drafts_paused INTEGER NOT NULL DEFAULT 1 CHECK (drafts_paused IN (0, 1))
);
INSERT INTO checkout_controls (id) VALUES (1);
