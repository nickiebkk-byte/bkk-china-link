CREATE TABLE sourcing_delivery (
 work_id TEXT PRIMARY KEY NOT NULL REFERENCES sourcing_work(id),
 stage TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '{}',
 history TEXT NOT NULL DEFAULT '[]',
 revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE sourcing_sales (
 work_id TEXT NOT NULL REFERENCES sourcing_work(id),
 month TEXT NOT NULL,
 channel TEXT NOT NULL,
 units INTEGER NOT NULL,
 returns INTEGER NOT NULL,
 revenue REAL NOT NULL,
 cost REAL NOT NULL,
 stock INTEGER NOT NULL,
 decision TEXT NOT NULL,
 note TEXT NOT NULL,
 updated INTEGER NOT NULL,
 PRIMARY KEY(work_id,month,channel)
);
