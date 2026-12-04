-- Add moderation messages and lease recovery while retaining queued reply messages.
ALTER TABLE review_notifications RENAME TO review_notifications_v1;
CREATE TABLE review_notifications (
 id TEXT PRIMARY KEY, review_id TEXT NOT NULL REFERENCES reviews(id),
 reply_id TEXT REFERENCES review_replies(id), recipient TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','sending','sent','failed')),
 attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
 kind TEXT NOT NULL CHECK(kind IN ('reply','moderation')), outcome TEXT,
 claim_until INTEGER, claim_token TEXT, UNIQUE(reply_id,recipient)
);
INSERT INTO review_notifications(id,review_id,reply_id,recipient,state,attempts,last_error,kind)
 SELECT id,review_id,reply_id,recipient,state,attempts,last_error,'reply' FROM review_notifications_v1;
DROP TABLE review_notifications_v1;
CREATE TABLE review_rate_limits (bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TABLE review_recipients (order_ref TEXT NOT NULL, line_key TEXT NOT NULL, email TEXT NOT NULL, PRIMARY KEY(order_ref,line_key));
INSERT INTO review_recipients(order_ref,line_key,email)
 SELECT c.order_ref,c.line_key,c.email FROM review_capabilities c
 WHERE c.rowid=(SELECT c2.rowid FROM review_capabilities c2 WHERE c2.order_ref=c.order_ref AND c2.line_key=c.line_key ORDER BY c2.expires_at DESC,c2.rowid DESC LIMIT 1);
