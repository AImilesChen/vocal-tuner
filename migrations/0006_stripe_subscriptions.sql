CREATE TABLE IF NOT EXISTS stripe_customers (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  customer_id TEXT UNIQUE NOT NULL,
  checkout_id TEXT,
  checkout_tier TEXT,
  checkout_expires INTEGER NOT NULL DEFAULT 0,
  checkout_session TEXT,
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  processed INTEGER NOT NULL
);
