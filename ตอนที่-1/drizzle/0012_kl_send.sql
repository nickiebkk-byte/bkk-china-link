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
