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
