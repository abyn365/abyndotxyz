# Design direction

Reading this as: a personal portfolio for friends, readers, and collaborators, in a dark, text-led city journal style informed by the supplied Phin screenshots, dial ENERGY 3 / RHYTHM 3 / MOTION 2.

- Palette: near-black and warm white follow the reference's high contrast; muted gray-blue labels support a pale-blue accent reserved for selected controls and links.
- Typography: Jost carries the text-heavy page, while Sen gives the profile name a distinct voice.
- Layout: a compact introduction leads into the opt-in Yogyakarta scene; narrow reading sections give way to wider artwork and photography.
- Content: preserve real profile, Discord, GitHub, photo, and guestbook data; add no invented metrics or claims.
- Surfaces: open space and quiet dividers keep attention on the writing; frame only interactive panels, photos, and forms.
- Mobile: reflow the introduction and sections for narrow screens; keep controls thumb-sized and confine photo-strip scrolling to its own region.
- Motion: transitions clarify state changes; the live scene starts minimized and honors reduced-motion preferences.
- Identity: the site's own Yogyakarta pixel art and live profile data provide its character. Use Phin's visual cues without copying its identity, wording, or exact composition.
- Reading time: estimate from each post's actual Markdown content at about 200 words per minute; do not store or invent a fixed estimate.

## Implementation learnings

- Keep live GitHub projects, events, pull requests, and releases API-backed. GitHub REST requests need a descriptive `User-Agent`; bump or expire cached responses when their source or shape changes.
- Keep server-rendered blog data access statically imported for the Cloudflare Worker. Log the server-side cause of a load failure while showing visitors a safe, useful error state.
- Reuse configured Worker secrets during routine deployments. Prompt only for missing values and make credential rotation explicit; keep the public Turnstile site key in the ignored local environment file for builds.
