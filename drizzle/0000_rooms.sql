CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  host TEXT NOT NULL UNIQUE,
  guest TEXT,
  seen_host INTEGER NOT NULL,
  seen_guest INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rooms_expiration ON rooms (expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS room_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS limits_expiration ON room_limits (expires);
