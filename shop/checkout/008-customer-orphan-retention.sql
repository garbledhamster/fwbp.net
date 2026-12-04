ALTER TABLE customer_art_order_sources ADD COLUMN reserved_at INTEGER NOT NULL DEFAULT 0;
UPDATE customer_art_order_sources SET reserved_at = unixepoch() * 1000 WHERE reserved_at = 0;
CREATE INDEX customer_art_orphan_age ON customer_art_order_sources(reserved_at,order_ref);
