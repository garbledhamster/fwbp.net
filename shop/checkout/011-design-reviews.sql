CREATE TABLE design_reviews (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  line_json TEXT NOT NULL,
  owner_hash TEXT,
  source_keys_json TEXT NOT NULL DEFAULT '[]',
  source_checked_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status = 'submitted'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE design_review_sources (
  review_id TEXT NOT NULL REFERENCES design_reviews(id),
  object_key TEXT NOT NULL REFERENCES customer_art_objects(object_key),
  PRIMARY KEY(review_id,object_key)
);
CREATE INDEX design_reviews_created ON design_reviews(created_at DESC);
CREATE INDEX design_review_source_object ON design_review_sources(object_key);
-- A review and its holds are committed together, competing atomically with the
-- cleanup claim. No review can be saved if even one source has expired.
CREATE TRIGGER design_review_hold_sources AFTER INSERT ON design_reviews BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.source_keys_json) j
    WHERE NOT EXISTS (SELECT 1 FROM customer_art_objects o WHERE o.object_key=j.value AND o.state='ready' AND o.expires_at > NEW.source_checked_at)
  ) THEN RAISE(ABORT,'review source unavailable') END;
  INSERT INTO design_review_sources(review_id,object_key)
    SELECT NEW.id,value FROM json_each(NEW.source_keys_json);
END;
