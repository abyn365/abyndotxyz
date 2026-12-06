CREATE TABLE IF NOT EXISTS site_ip_security_cache (
  ip TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS site_ip_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  path TEXT NOT NULL,
  visited_at INTEGER NOT NULL,
  lookup_status TEXT NOT NULL,
  security TEXT,
  location TEXT,
  network TEXT
);

CREATE INDEX IF NOT EXISTS site_ip_visits_visited_at
  ON site_ip_visits(visited_at DESC);

CREATE TABLE IF NOT EXISTS site_ip_bans (
  ip TEXT PRIMARY KEY NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL
);
