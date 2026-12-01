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
