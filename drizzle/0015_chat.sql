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
