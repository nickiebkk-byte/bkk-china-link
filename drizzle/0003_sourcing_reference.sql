ALTER TABLE sourcing_work ADD COLUMN reference_number TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX sourcing_work_reference_number ON sourcing_work(reference_number);
--> statement-breakpoint
CREATE TABLE sourcing_monthly_sequence (
 prefix TEXT NOT NULL,
 month TEXT NOT NULL,
 last_number INTEGER NOT NULL,
 PRIMARY KEY (prefix,month)
);
--> statement-breakpoint
CREATE VIEW sourcing_company_prefix AS
WITH RECURSIVE letters(id,name,position,prefix) AS (
 SELECT id,name,1,'' FROM companies
 UNION ALL
 SELECT id,name,position+1,prefix ||
    CASE WHEN substr(name,position,1) GLOB '[A-Za-z]' THEN upper(substr(name,position,1)) ELSE '' END
 FROM letters WHERE position<=length(name) AND length(prefix)<3
)
SELECT id, CASE WHEN length(prefix)=3 THEN prefix ELSE 'VND' END AS prefix
FROM letters WHERE position>length(name) OR length(prefix)=3;
--> statement-breakpoint
WITH periods AS (
 SELECT w.id,w.created,COALESCE(c.prefix,'HOM') AS prefix,
   strftime('%Y%m',w.created/1000,'unixepoch','+7 hours') AS month
 FROM sourcing_work w LEFT JOIN sourcing_company_prefix c ON c.id=w.company_id
), numbered AS (
 SELECT id,prefix || '-' || month || '-' || printf('%03d', row_number() OVER (
   PARTITION BY prefix,month ORDER BY created,id
 )) AS ref FROM periods
)
UPDATE sourcing_work SET reference_number=(SELECT ref FROM numbered WHERE numbered.id=sourcing_work.id);
--> statement-breakpoint
INSERT INTO sourcing_monthly_sequence (prefix,month,last_number)
SELECT substr(reference_number,1,3),substr(reference_number,5,6),MAX(CAST(substr(reference_number,12) AS INTEGER))
FROM sourcing_work GROUP BY substr(reference_number,1,3),substr(reference_number,5,6);
--> statement-breakpoint
CREATE TRIGGER sourcing_allocate_reference AFTER INSERT ON sourcing_work
BEGIN
 INSERT INTO sourcing_monthly_sequence(prefix,month,last_number)
 VALUES (
  COALESCE((SELECT prefix FROM sourcing_company_prefix WHERE id=new.company_id),'HOM'),
  strftime('%Y%m',new.created/1000,'unixepoch','+7 hours'),
  1
 )
 ON CONFLICT(prefix,month) DO UPDATE SET last_number=last_number+1;

 UPDATE sourcing_work
 SET reference_number=(
  SELECT prefix || '-' || month || '-' || printf('%03d',last_number)
  FROM sourcing_monthly_sequence
  WHERE prefix=COALESCE((SELECT prefix FROM sourcing_company_prefix WHERE id=new.company_id),'HOM')
    AND month=strftime('%Y%m',new.created/1000,'unixepoch','+7 hours')
 )
 WHERE id=new.id;
END;
