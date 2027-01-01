# Design direction

Reading this as: a personal homepage for friends, readers, and collaborators, in an original Yogyakarta street-journal style, dial ENERGY 3 / RHYTHM 3 / MOTION 2.

- Palette: warm paper, deep botanical ink, and fired-clay red make the page feel rooted in the city without borrowing Discord's colors.
- Typography: Sen gives the profile name a broad, friendly voice; Jost keeps dense activity and guestbook details easy to read.
- Layout: an oversized profile lead, an opt-in pixel-scene window, paired biography and connection areas, and varied lower sections make the page feel authored rather than templated.
- Content: live profile, Discord activity, GitHub data, photos, and guestbook entries stay real; no new stats, people, or claims are added.
- Surfaces: paper and ink do most of the work; stronger framing is reserved for the live scene and controls that need a clear boundary.
- Mobile: the lead, profile details, sections, and guestbook reflow in source order; tap targets stay at least 44px.
- Motion: the live scene remains minimized until opened, and minimizing unmounts it; decorative transitions yield to reduced-motion preferences.
- Identity: wayfinding-style labels and the user's own Yogyakarta pixel art connect the page's sections without a decorative grid or Discord styling.
- Reading time: estimate from each post's actual Markdown content at about 200 words per minute; do not store or invent a fixed estimate.

## Implementation learnings

- Keep live GitHub projects, events, pull requests, and releases API-backed. GitHub REST requests need a descriptive `User-Agent`; bump or expire cached responses when their source or shape changes.
- Keep server-rendered blog data access statically imported for the Cloudflare Worker. Log the server-side cause of a load failure while showing visitors a safe, useful error state.
- Reuse configured Worker secrets during routine deployments. Prompt only for missing values and make credential rotation explicit; keep the public Turnstile site key in the ignored local environment file for builds.
