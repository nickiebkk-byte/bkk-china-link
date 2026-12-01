CREATE TABLE IF NOT EXISTS chat_presence (
 trip_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 seen INTEGER NOT NULL,
 PRIMARY KEY (trip_id,user_id)
);
