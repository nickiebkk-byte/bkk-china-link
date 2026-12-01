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
