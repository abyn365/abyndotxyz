# Design direction

Reading this as: a personal site for friends, readers, and collaborators, in a quiet, text-led editorial style informed by broad cues from the supplied Phin reference, not a reproduction, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

- Palette: black, warm white, and accessible grey keep the site frame quiet; authored artwork and semantic activity data retain their real colors.
- Typography: Jost stays because it is already bundled and gives the site a recognizable voice without sacrificing body readability.
- Layout: the profile and scene share a centered frame; bio and data sections use narrow label/content rails, while photos widen again to give images room.
- Content: existing profile data, live activity, socials, projects, photos, and guestbook remain; Discord provides data and links but no longer defines the visual system.
- Reading time: estimate from each post's actual Markdown content at about 200 words per minute; do not store or invent a fixed estimate.
- Surfaces: mostly open space and fine dividers keep text primary; restrained rounding belongs to the live scene and photo thumbnails.
- Mobile: the profile and forms stack, photos scroll within their own strip, and interactive targets remain at least 44px.
- Motion: the live scene loads only when opened; short state transitions clarify the single expand/minimize control, and reduced-motion preferences disable decorative transitions.
- Texture: the authored Yogyakarta pixel scene carries the site's visual identity, so no added grid, glow, or Discord nameplate decoration is needed.

## Implementation learnings

- Keep live GitHub projects, events, pull requests, and releases API-backed. GitHub REST requests need a descriptive `User-Agent`; bump or expire cached responses when their source or shape changes.
- Keep server-rendered blog data access statically imported for the Cloudflare Worker. Log the server-side cause of a load failure while showing visitors a safe, useful error state.
- Reuse configured Worker secrets during routine deployments. Prompt only for missing values and make credential rotation explicit; keep the public Turnstile site key in the ignored local environment file for builds.
