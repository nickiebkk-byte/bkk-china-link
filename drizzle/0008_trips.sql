CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE trips (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 fx REAL NOT NULL DEFAULT 4.8,
 fee REAL NOT NULL DEFAULT 1,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE trip_keys (
 id TEXT PRIMARY KEY NOT NULL,
 trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
 key_hash TEXT NOT NULL UNIQUE,
 hint TEXT NOT NULL,
 expires INTEGER,
 revoked INTEGER NOT NULL DEFAULT 0,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE trip_members (
 trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL,
 joined INTEGER NOT NULL,
 PRIMARY KEY (trip_id,user_id)
);
--> statement-breakpoint
CREATE TABLE trip_attempts (user_id TEXT NOT NULL, at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX trip_attempts_user ON trip_attempts(user_id,at);
--> statement-breakpoint
ALTER TABLE sourcing_work ADD COLUMN trip_id TEXT REFERENCES trips(id);
--> statement-breakpoint
CREATE INDEX sourcing_work_trip ON sourcing_work(trip_id,kind,touched);
--> statement-breakpoint
INSERT INTO trips (id,name,status,fx,fee,created) VALUES ('trip-trial','ทริปทดลองระบบ','open',
 COALESCE((SELECT json_extract(value,'$.fx') FROM app_settings WHERE key='work_rates' AND json_valid(value)),4.8),
 COALESCE((SELECT json_extract(value,'$.fee') FROM app_settings WHERE key='work_rates' AND json_valid(value)),1),
 CAST(strftime('%s','now') AS INTEGER)*1000);
--> statement-breakpoint
UPDATE sourcing_work SET trip_id='trip-trial';
--> statement-breakpoint
INSERT INTO trip_members (trip_id,user_id,joined)
SELECT 'trip-trial',user_id,CAST(strftime('%s','now') AS INTEGER)*1000 FROM memberships WHERE status='approved';
--> statement-breakpoint
DROP TRIGGER IF EXISTS legacy_offer_to_sourcing;
--> statement-breakpoint
CREATE TRIGGER legacy_offer_to_sourcing AFTER INSERT ON vendor_offers
BEGIN
 INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,created,touched,trip_id)
 VALUES (new.id,'offer',new.company_id,new.sender_id,'buyer',new.details,new.sent_at,new.sent_at,'trip-trial');
END;
