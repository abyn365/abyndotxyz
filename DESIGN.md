# Design and service boundaries

The site is a personal portfolio and archive. Its visual language is warm paper, dark ink, and a restrained rust accent; the profile, writing, photography, and live scene should carry the identity rather than a third-party service's branding.

- Use open layouts and fine dividers before adding card surfaces. Save framed panels for controls and media.
- Keep profile activity, GitHub data, photos, albums, and guestbook content real; do not add invented metrics.
- Keep navigation and controls usable by keyboard and touch, and respect reduced-motion preferences.
- The live scene starts minimized; its controls remain visible and it should not dominate the portfolio.
- Estimate article reading time from its Markdown content at about 200 words per minute.

## Backend

- Keep the Cloudflare Worker, D1, and R2 services in place. Existing D1 KV keys and R2 objects may contain production content; no provider swap or destructive data migration is implied by a visual redesign.
- Keep the KV table as a compatibility store for existing services. Opportunistic expiry cleanup is bounded to 100 rows per sweep so one request cannot trigger an unbounded table delete.
- Move data to domain-specific tables only when a service needs relational queries, and retain compatible reads/writes through a verified, non-destructive migration.
- Keep GitHub and other integrations server-side where credentials are involved; preserve existing API contracts when changing their internals.
