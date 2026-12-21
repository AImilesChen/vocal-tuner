CREATE TABLE IF NOT EXISTS practice_sessions (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  seconds REAL NOT NULL,
  preview TEXT NOT NULL,
  traces TEXT NOT NULL,
  PRIMARY KEY(account_id,id)
);
CREATE INDEX IF NOT EXISTS practice_dates ON practice_sessions(account_id,created DESC);
