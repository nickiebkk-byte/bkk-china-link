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
