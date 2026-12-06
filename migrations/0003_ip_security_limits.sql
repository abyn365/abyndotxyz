CREATE TABLE IF NOT EXISTS site_ip_security_lookups (
  lookup_day TEXT NOT NULL,
  ip TEXT NOT NULL,
  reserved_at INTEGER NOT NULL,
  PRIMARY KEY (lookup_day, ip)
);
