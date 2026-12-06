# Authentication and storage

Production authentication state and application data live in Cloudflare D1 through the `DB` binding. The private R2 bucket `mine` stores blog uploads through the `MEDIA` binding. The app serves those files through `/api/media/`; it does not need S3 credentials or a public bucket.

Admin and visitor passwords are hashed before storage. Admin and visitor sessions, CSRF state, blog comments and likes, guestbook entries, and badges use the shared key/value interface backed by D1.

For required secrets, resource bindings, migrations, and legacy data imports, see the [Cloudflare deployment guide](./cloudflare-deployment.md).
