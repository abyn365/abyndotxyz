# Authentication and storage

Production authentication state and application data live in Cloudflare D1 through the `DB` binding. The private R2 bucket `mine` stores blog uploads through the `MEDIA` binding. The app serves those files through `/api/media/`; it does not need S3 credentials or a public bucket.

Admin and visitor passwords are hashed before storage. Admin and visitor sessions, CSRF state, blog comments and likes, guestbook entries, and badges use the shared key/value interface backed by D1.

Visitor IP logs, cached VPNAPI.io results, manual IP bans, and daily lookup reservations use dedicated D1 tables created by `migrations/0002_ip_security.sql`, `migrations/0003_ip_security_limits.sql`, and `migrations/0004_ip_visit_user_agent.sql`. Logs contain the Cloudflare-provided IP address, pathname without query parameters, user-agent string (up to 512 characters), lookup status, and any returned security, location, and network fields. Duplicate IP/path visits are suppressed for 15 minutes, visitor-log writes are capped at 1,000 per UTC day, and VPNAPI lookups are capped at 800 per UTC day. The admin view groups unique paths by IP in visit order and shows the latest visit's timestamp, user-agent, and lookup result. Entries older than 30 days are removed when a visit is recorded or an admin explicitly prunes the logs; reading the security log does not delete records.

New guestbook entries and blog comments also store their Cloudflare-provided author IP for admin moderation. Public community responses omit this field.

For required secrets, resource bindings, migrations, and legacy data imports, see the [Cloudflare deployment guide](./cloudflare-deployment.md). For the VPNAPI key and ban behavior, see [Environment and Worker configuration](./configuration.md).
