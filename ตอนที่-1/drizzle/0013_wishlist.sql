-- Also created on demand by worker/wishlist.mjs, so running this by hand is optional.
CREATE TABLE IF NOT EXISTS wishlist (
 trip_id TEXT NOT NULL,
 mc TEXT NOT NULL,
 target_sku INTEGER NOT NULL DEFAULT 0,
 target_sales REAL NOT NULL DEFAULT 0,
 target_order REAL NOT NULL DEFAULT 0,
 updated INTEGER NOT NULL,
 PRIMARY KEY (trip_id, mc)
);
