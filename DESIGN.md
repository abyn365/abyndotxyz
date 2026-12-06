# Design direction

Reading this as: a personal portfolio for friends, readers, and collaborators, with a dark editorial style informed by the supplied references, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

- Palette: graphite surfaces and warm white text follow the user's dark-only request and the Discord profile identity; a quiet cyan marks links and active controls.
- Typography: Sen gives the profile name a distinct voice, while Jost keeps longer descriptions easy to read.
- Layout: the Discord profile stays the focal point; activity, projects, guestbook, and writing follow as clear content sections rather than a dashboard.
- Writing: blog posts use a plain editorial index so titles, dates, and descriptions carry the hierarchy instead of repeated cards.
- Reading time: estimate from each post's actual Markdown content at about 200 words per minute; do not store or invent a fixed estimate.
- Surfaces: flat panels separate interactive areas; the profile keeps restrained elevation, while hover sharpens borders.
- Mobile: profile details stack in reading order, navigation stays labeled, and controls retain 44px touch targets.
- Motion: short transitions clarify state changes and navigation; avoid parallax, decorative loops, and pointer-driven 3D effects.
- Interactive background: a restrained glow uses the available Discord profile color or banner and tracks mouse movement, giving pointer feedback without depth or looping motion; hidden for reduced-motion preferences. No grid is used.

## Implementation learnings

- Keep live GitHub projects, events, pull requests, and releases API-backed. GitHub REST requests need a descriptive `User-Agent`; bump or expire cached responses when their source or shape changes.
- Keep server-rendered blog data access statically imported for the Cloudflare Worker. Log the server-side cause of a load failure while showing visitors a safe, useful error state.
- Reuse configured Worker secrets during routine deployments. Prompt only for missing values and make credential rotation explicit; keep the public Turnstile site key in the ignored local environment file for builds.
