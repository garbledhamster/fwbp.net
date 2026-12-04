ALTER TABLE checkout_orders ADD COLUMN custom_transfer_url TEXT;
ALTER TABLE checkout_orders ADD COLUMN custom_file_id TEXT;
ALTER TABLE checkout_orders ADD COLUMN custom_transfer_generation INTEGER NOT NULL DEFAULT 0;
