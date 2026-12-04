CREATE TABLE customer_art_upload_rate (
  day INTEGER NOT NULL,
  owner_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (day, owner_hash)
);

CREATE TABLE customer_art_objects (
  object_key TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','ready','deleting'))
);
CREATE TABLE customer_art_order_sources (
  order_ref TEXT NOT NULL,
  object_key TEXT NOT NULL REFERENCES customer_art_objects(object_key),
  PRIMARY KEY(order_ref,object_key)
);
CREATE INDEX customer_art_cleanup ON customer_art_objects(state,expires_at);
