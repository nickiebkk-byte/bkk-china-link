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
