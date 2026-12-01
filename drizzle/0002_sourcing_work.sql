CREATE TABLE sourcing_work (
 id TEXT PRIMARY KEY NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('field','offer','request')),
 company_id TEXT REFERENCES companies(id),
 author_id TEXT NOT NULL REFERENCES memberships(user_id),
 source_id TEXT REFERENCES sourcing_work(id),
 status TEXT NOT NULL,
 details TEXT NOT NULL,
 photo TEXT,
 quote_photo TEXT,
 history TEXT NOT NULL DEFAULT '[]',
 created INTEGER NOT NULL,
 touched INTEGER NOT NULL,
 buyer_sent INTEGER,
 due TEXT,
 revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX sourcing_work_scope ON sourcing_work(kind,company_id,touched);
--> statement-breakpoint
INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,created,touched)
SELECT id,'offer',company_id,sender_id,'buyer',details,sent_at,sent_at FROM vendor_offers;
--> statement-breakpoint
CREATE TRIGGER legacy_offer_to_sourcing AFTER INSERT ON vendor_offers
BEGIN
 INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,created,touched)
 VALUES (new.id,'offer',new.company_id,new.sender_id,'buyer',new.details,new.sent_at,new.sent_at);
END;
