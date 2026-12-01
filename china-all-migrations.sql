-- ===== drizzle/0000_memberships.sql =====
CREATE TABLE IF NOT EXISTS companies (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL COLLATE NOCASE UNIQUE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS memberships (
 user_id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('homepro', 'vendor')),
 company_id TEXT REFERENCES companies(id),
 status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')),
 CHECK ((role = 'homepro' AND company_id IS NULL) OR (role = 'vendor' AND company_id IS NOT NULL))
);

-- ===== drizzle/0001_vendor_offers.sql =====
CREATE TABLE offer_photos (
 company_id TEXT NOT NULL REFERENCES companies(id),
 photo_id TEXT NOT NULL,
 jpeg TEXT NOT NULL,
 PRIMARY KEY (company_id, photo_id)
);
--> statement-breakpoint
CREATE TABLE vendor_offers (
 id TEXT PRIMARY KEY NOT NULL,
 company_id TEXT NOT NULL REFERENCES companies(id),
 sender_id TEXT NOT NULL REFERENCES memberships(user_id),
 client_id TEXT NOT NULL,
 details TEXT NOT NULL,
 photo_id TEXT,
 status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewed')),
 sent_at INTEGER NOT NULL,
 UNIQUE (sender_id, client_id),
 FOREIGN KEY (company_id, photo_id) REFERENCES offer_photos(company_id,photo_id)
);
--> statement-breakpoint
CREATE INDEX vendor_offers_company_time ON vendor_offers (company_id,sent_at,id);

-- ===== drizzle/0002_sourcing_work.sql =====
CREATE TABLE sourcing_work (
 id TEXT PRIMARY KEY NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('field','offer','request')),
 company_id TEXT REFERENCES companies(id),
 author_id TEXT NOT NULL REFERENCES memberships(user_id),
 source_id TEXT REFERENCES sourcing_work(id),
 status TEXT NOT NULL,
 details TEXT NOT NULL,
 photo TEXT,
 quote_photo TEXT,
 history TEXT NOT NULL DEFAULT '[]',
 created INTEGER NOT NULL,
 touched INTEGER NOT NULL,
 buyer_sent INTEGER,
 due TEXT,
 revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX sourcing_work_scope ON sourcing_work(kind,company_id,touched);
--> statement-breakpoint
INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,created,touched)
SELECT id,'offer',company_id,sender_id,'buyer',details,sent_at,sent_at FROM vendor_offers;
--> statement-breakpoint
CREATE TRIGGER legacy_offer_to_sourcing AFTER INSERT ON vendor_offers
BEGIN
 INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,created,touched)
 VALUES (new.id,'offer',new.company_id,new.sender_id,'buyer',new.details,new.sent_at,new.sent_at);
END;

-- ===== drizzle/0003_sourcing_reference.sql =====
ALTER TABLE sourcing_work ADD COLUMN reference_number TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX sourcing_work_reference_number ON sourcing_work(reference_number);
--> statement-breakpoint
CREATE TABLE sourcing_monthly_sequence (
 prefix TEXT NOT NULL,
 month TEXT NOT NULL,
 last_number INTEGER NOT NULL,
 PRIMARY KEY (prefix,month)
);
--> statement-breakpoint
CREATE VIEW sourcing_company_prefix AS
WITH RECURSIVE letters(id,name,position,prefix) AS (
 SELECT id,name,1,'' FROM companies
 UNION ALL
 SELECT id,name,position+1,prefix ||
    CASE WHEN substr(name,position,1) GLOB '[A-Za-z]' THEN upper(substr(name,position,1)) ELSE '' END
 FROM letters WHERE position<=length(name) AND length(prefix)<3
)
SELECT id, CASE WHEN length(prefix)=3 THEN prefix ELSE 'VND' END AS prefix
FROM letters WHERE position>length(name) OR length(prefix)=3;
--> statement-breakpoint
WITH periods AS (
 SELECT w.id,w.created,COALESCE(c.prefix,'HOM') AS prefix,
   strftime('%Y%m',w.created/1000,'unixepoch','+7 hours') AS month
 FROM sourcing_work w LEFT JOIN sourcing_company_prefix c ON c.id=w.company_id
), numbered AS (
 SELECT id,prefix || '-' || month || '-' || printf('%03d', row_number() OVER (
   PARTITION BY prefix,month ORDER BY created,id
 )) AS ref FROM periods
)
UPDATE sourcing_work SET reference_number=(SELECT ref FROM numbered WHERE numbered.id=sourcing_work.id);
--> statement-breakpoint
INSERT INTO sourcing_monthly_sequence (prefix,month,last_number)
SELECT substr(reference_number,1,3),substr(reference_number,5,6),MAX(CAST(substr(reference_number,12) AS INTEGER))
FROM sourcing_work GROUP BY substr(reference_number,1,3),substr(reference_number,5,6);
--> statement-breakpoint
CREATE TRIGGER sourcing_allocate_reference AFTER INSERT ON sourcing_work
BEGIN
 INSERT INTO sourcing_monthly_sequence(prefix,month,last_number)
 VALUES (
  COALESCE((SELECT prefix FROM sourcing_company_prefix WHERE id=new.company_id),'HOM'),
  strftime('%Y%m',new.created/1000,'unixepoch','+7 hours'),
  1
 )
 ON CONFLICT(prefix,month) DO UPDATE SET last_number=last_number+1;

 UPDATE sourcing_work
 SET reference_number=(
  SELECT prefix || '-' || month || '-' || printf('%03d',last_number)
  FROM sourcing_monthly_sequence
  WHERE prefix=COALESCE((SELECT prefix FROM sourcing_company_prefix WHERE id=new.company_id),'HOM')
    AND month=strftime('%Y%m',new.created/1000,'unixepoch','+7 hours')
 )
 WHERE id=new.id;
END;

-- ===== drizzle/0004_delivery_sales.sql =====
CREATE TABLE sourcing_delivery (
 work_id TEXT PRIMARY KEY NOT NULL REFERENCES sourcing_work(id),
 stage TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '{}',
 history TEXT NOT NULL DEFAULT '[]',
 revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE sourcing_sales (
 work_id TEXT NOT NULL REFERENCES sourcing_work(id),
 month TEXT NOT NULL,
 channel TEXT NOT NULL,
 units INTEGER NOT NULL,
 returns INTEGER NOT NULL,
 revenue REAL NOT NULL,
 cost REAL NOT NULL,
 stock INTEGER NOT NULL,
 decision TEXT NOT NULL,
 note TEXT NOT NULL,
 updated INTEGER NOT NULL,
 PRIMARY KEY(work_id,month,channel)
);

-- ===== drizzle/0005_commercial.sql =====
CREATE TABLE sourcing_company_cost (
 company_id TEXT PRIMARY KEY NOT NULL REFERENCES companies(id),
 fx REAL NOT NULL CHECK(fx>0),
 fee REAL NOT NULL CHECK(fee>=0)
);
--> statement-breakpoint
CREATE TABLE sourcing_commercial (
 work_id TEXT PRIMARY KEY NOT NULL REFERENCES sourcing_work(id),
 prices TEXT NOT NULL,
 recorded_cost REAL CHECK(recorded_cost>0)
);

-- ===== drizzle/0006_auth.sql =====
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 pass TEXT NOT NULL,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_attempts (
 key TEXT PRIMARY KEY NOT NULL,
 fails INTEGER NOT NULL,
 since INTEGER NOT NULL
);

-- ===== drizzle/0007_signup_profiles.sql =====
CREATE TABLE IF NOT EXISTS signup_profiles (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
 role TEXT NOT NULL CHECK(role IN ('homepro', 'vendor')),
 first_name TEXT NOT NULL,
 last_name TEXT NOT NULL,
 position TEXT NOT NULL,
 company_name TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'rejected')),
 created INTEGER NOT NULL
);

-- ===== drizzle/0008_trips.sql =====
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

-- ===== drizzle/0009_trip_cover.sql =====
ALTER TABLE trips ADD COLUMN cover TEXT;
--> statement-breakpoint
ALTER TABLE trips ADD COLUMN cover_at INTEGER;

-- ===== drizzle/0010_kl.sql =====
CREATE TABLE IF NOT EXISTS kl_members (
 user_id TEXT PRIMARY KEY NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 first_name TEXT NOT NULL,
 last_name TEXT NOT NULL,
 position TEXT NOT NULL,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS kl_rounds (
 id TEXT PRIMARY KEY NOT NULL,
 trip_id TEXT NOT NULL REFERENCES trips(id),
 name TEXT NOT NULL,
 deadline INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 finalized_at INTEGER,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS kl_rounds_trip ON kl_rounds(trip_id,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS kl_orders (
 round_id TEXT NOT NULL,
 work_id TEXT NOT NULL,
 qty INTEGER NOT NULL DEFAULT 0 CHECK(qty>=0),
 updated_by TEXT,
 updated INTEGER NOT NULL,
 s_ref TEXT,
 s_name TEXT,
 s_model TEXT,
 s_company_id TEXT,
 s_cny REAL,
 s_sale REAL,
 s_tqty INTEGER,
 s_moq INTEGER,
 s_fx REAL,
 s_fee REAL,
 PRIMARY KEY (round_id,work_id)
);

-- ===== drizzle/0011_kl_confirm.sql =====
ALTER TABLE kl_orders ADD COLUMN confirmed_by TEXT;
--> statement-breakpoint
ALTER TABLE kl_orders ADD COLUMN confirmed_at INTEGER;
--> statement-breakpoint
ALTER TABLE kl_orders ADD COLUMN edit_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS kl_order_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 round_id TEXT NOT NULL,
 work_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('confirm','unlock')),
 qty INTEGER NOT NULL,
 user_id TEXT NOT NULL,
 user_name TEXT NOT NULL,
 at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS kl_order_log_item ON kl_order_log(round_id,work_id,at);

-- ===== drizzle/0012_kl_send.sql =====
ALTER TABLE kl_orders ADD COLUMN sent_by TEXT;
--> statement-breakpoint
ALTER TABLE kl_orders ADD COLUMN sent_at INTEGER;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS kl_send_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 round_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 user_name TEXT NOT NULL,
 items INTEGER NOT NULL,
 pcs INTEGER NOT NULL,
 at INTEGER NOT NULL
);

-- ===== drizzle/0013_wishlist.sql =====
-- Also created on demand by worker/wishlist.mjs, so running this by hand is optional.
CREATE TABLE IF NOT EXISTS wishlist (
 trip_id TEXT NOT NULL,
 mc TEXT NOT NULL,
 target_sku INTEGER NOT NULL DEFAULT 0,
 target_sales REAL NOT NULL DEFAULT 0,
 target_order REAL NOT NULL DEFAULT 0,
 updated INTEGER NOT NULL,
 PRIMARY KEY (trip_id, mc)
);

-- ===== drizzle/0014_proforma.sql =====
-- Proforma Invoice (PI): created from order lines that are "ยืนยันการสั่งซื้อ" (hpApproved + vdApproved).
-- Form values are stored as JSON per document so the field list can change without a migration;
-- field ownership (HomePro vs Vendor) is enforced in worker/pi.mjs.
CREATE TABLE IF NOT EXISTS pi_doc (
 id TEXT PRIMARY KEY NOT NULL,
 trip_id TEXT NOT NULL REFERENCES trips(id),
 company_id TEXT NOT NULL REFERENCES companies(id),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','vendor','review','approved')),
 currency TEXT NOT NULL DEFAULT '' CHECK(currency IN ('','USD','CNY')),
 fx_usd REAL NOT NULL DEFAULT 0.14,
 fields TEXT NOT NULL DEFAULT '{}',
 note TEXT NOT NULL DEFAULT '',
 signed_file TEXT NOT NULL DEFAULT '',
 total_qty INTEGER NOT NULL DEFAULT 0,
 total_cartons INTEGER NOT NULL DEFAULT 0,
 total_cbm REAL NOT NULL DEFAULT 0,
 total_amount REAL NOT NULL DEFAULT 0,
 created_by TEXT,
 created INTEGER NOT NULL,
 updated INTEGER NOT NULL,
 updated_by TEXT,
 sent_vendor_at INTEGER,
 returned_at INTEGER,
 approved_at INTEGER,
 approved_by TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pi_doc_trip ON pi_doc(trip_id,status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pi_doc_company ON pi_doc(company_id,status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pi_item (
 pi_id TEXT NOT NULL REFERENCES pi_doc(id) ON DELETE CASCADE,
 work_id TEXT NOT NULL,
 ref TEXT,
 name TEXT,
 qty INTEGER NOT NULL,
 cny REAL,
 sort_no INTEGER NOT NULL DEFAULT 0,
 fields TEXT NOT NULL DEFAULT '{}',
 PRIMARY KEY (pi_id,work_id)
);
--> statement-breakpoint
-- one order line can sit in only one PI at a time (delete the draft to free it)
CREATE UNIQUE INDEX IF NOT EXISTS pi_item_work ON pi_item(work_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS vendor_profile (
 company_id TEXT PRIMARY KEY NOT NULL,
 fields TEXT NOT NULL DEFAULT '{}',
 updated_by TEXT,
 updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS vendor_bank (
 company_id TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('USD','CNY')),
 fields TEXT NOT NULL DEFAULT '{}',
 updated_by TEXT,
 updated INTEGER NOT NULL,
 PRIMARY KEY (company_id,currency)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pack_master (
 company_id TEXT NOT NULL,
 ref TEXT NOT NULL,
 fields TEXT NOT NULL DEFAULT '{}',
 updated_by TEXT,
 updated INTEGER NOT NULL,
 PRIMARY KEY (company_id,ref)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pi_hp_defaults (
 id INTEGER PRIMARY KEY CHECK(id=1),
 fields TEXT NOT NULL DEFAULT '{}',
 updated_by TEXT,
 updated INTEGER NOT NULL
);
--> statement-breakpoint
-- who changed what, when. Bank account numbers are never copied here; only the last 4 digits.
CREATE TABLE IF NOT EXISTS pi_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 at INTEGER NOT NULL,
 trip_id TEXT,
 company_id TEXT,
 pi_id TEXT,
 who TEXT NOT NULL,
 role TEXT NOT NULL,
 action TEXT NOT NULL,
 detail TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pi_audit_company ON pi_audit(company_id,at);

-- ===== drizzle/0014_proforma_console.sql =====
CREATE TABLE IF NOT EXISTS pi_doc ( id TEXT PRIMARY KEY NOT NULL, trip_id TEXT NOT NULL REFERENCES trips(id), company_id TEXT NOT NULL REFERENCES companies(id), status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','vendor','review','approved')), currency TEXT NOT NULL DEFAULT '' CHECK(currency IN ('','USD','CNY')), fx_usd REAL NOT NULL DEFAULT 0.14, fields TEXT NOT NULL DEFAULT '{}', note TEXT NOT NULL DEFAULT '', signed_file TEXT NOT NULL DEFAULT '', total_qty INTEGER NOT NULL DEFAULT 0, total_cartons INTEGER NOT NULL DEFAULT 0, total_cbm REAL NOT NULL DEFAULT 0, total_amount REAL NOT NULL DEFAULT 0, created_by TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, updated_by TEXT, sent_vendor_at INTEGER, returned_at INTEGER, approved_at INTEGER, approved_by TEXT );
CREATE INDEX IF NOT EXISTS pi_doc_trip ON pi_doc(trip_id,status);
CREATE INDEX IF NOT EXISTS pi_doc_company ON pi_doc(company_id,status);
CREATE TABLE IF NOT EXISTS pi_item ( pi_id TEXT NOT NULL REFERENCES pi_doc(id) ON DELETE CASCADE, work_id TEXT NOT NULL, ref TEXT, name TEXT, qty INTEGER NOT NULL, cny REAL, sort_no INTEGER NOT NULL DEFAULT 0, fields TEXT NOT NULL DEFAULT '{}', PRIMARY KEY (pi_id,work_id) );
CREATE UNIQUE INDEX IF NOT EXISTS pi_item_work ON pi_item(work_id);
CREATE TABLE IF NOT EXISTS vendor_profile ( company_id TEXT PRIMARY KEY NOT NULL, fields TEXT NOT NULL DEFAULT '{}', updated_by TEXT, updated INTEGER NOT NULL );
CREATE TABLE IF NOT EXISTS vendor_bank ( company_id TEXT NOT NULL, currency TEXT NOT NULL CHECK(currency IN ('USD','CNY')), fields TEXT NOT NULL DEFAULT '{}', updated_by TEXT, updated INTEGER NOT NULL, PRIMARY KEY (company_id,currency) );
CREATE TABLE IF NOT EXISTS pack_master ( company_id TEXT NOT NULL, ref TEXT NOT NULL, fields TEXT NOT NULL DEFAULT '{}', updated_by TEXT, updated INTEGER NOT NULL, PRIMARY KEY (company_id,ref) );
CREATE TABLE IF NOT EXISTS pi_hp_defaults ( id INTEGER PRIMARY KEY CHECK(id=1), fields TEXT NOT NULL DEFAULT '{}', updated_by TEXT, updated INTEGER NOT NULL );
CREATE TABLE IF NOT EXISTS pi_audit ( id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, trip_id TEXT, company_id TEXT, pi_id TEXT, who TEXT NOT NULL, role TEXT NOT NULL, action TEXT NOT NULL, detail TEXT );
CREATE INDEX IF NOT EXISTS pi_audit_company ON pi_audit(company_id,at);

-- ===== drizzle/0015_chat.sql =====
CREATE TABLE IF NOT EXISTS chat_messages (
 id TEXT PRIMARY KEY NOT NULL,
 trip_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 role TEXT NOT NULL,
 sender TEXT NOT NULL,
 body TEXT NOT NULL DEFAULT '',
 image TEXT,
 created INTEGER NOT NULL,
 edited INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS chat_messages_room ON chat_messages (trip_id,company_id,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS chat_reads (
 trip_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 read_at INTEGER NOT NULL,
 PRIMARY KEY (trip_id,company_id,user_id)
);

-- ===== drizzle/0016_chat_presence.sql =====
CREATE TABLE IF NOT EXISTS chat_presence (
 trip_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 seen INTEGER NOT NULL,
 PRIMARY KEY (trip_id,user_id)
);

-- ===== drizzle/0017_chat_avatar.sql =====
CREATE TABLE IF NOT EXISTS chat_avatars (
 user_id TEXT PRIMARY KEY NOT NULL,
 avatar INTEGER NOT NULL
);

