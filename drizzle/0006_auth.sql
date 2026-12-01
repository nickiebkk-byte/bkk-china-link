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
