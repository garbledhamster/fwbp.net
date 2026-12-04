CREATE TABLE customer_art_render_rate (
  day INTEGER NOT NULL,
  owner_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (day, owner_hash)
);
