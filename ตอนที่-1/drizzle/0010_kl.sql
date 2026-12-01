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
