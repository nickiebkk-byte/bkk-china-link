CREATE TABLE offer_photos (
 company_id TEXT NOT NULL REFERENCES companies(id),
 photo_id TEXT NOT NULL,
 jpeg TEXT NOT NULL,
 PRIMARY KEY (company_id, photo_id)
);
--> statement-breakpoint
CREATE TABLE vendor_offers (
 id TEXT PRIMARY KEY NOT NULL,
 company_id TEXT NOT NULL REFERENCES companies(id),
 sender_id TEXT NOT NULL REFERENCES memberships(user_id),
 client_id TEXT NOT NULL,
 details TEXT NOT NULL,
 photo_id TEXT,
 status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewed')),
 sent_at INTEGER NOT NULL,
 UNIQUE (sender_id, client_id),
 FOREIGN KEY (company_id, photo_id) REFERENCES offer_photos(company_id,photo_id)
);
--> statement-breakpoint
CREATE INDEX vendor_offers_company_time ON vendor_offers (company_id,sent_at,id);
