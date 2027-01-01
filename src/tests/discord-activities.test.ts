import { describe, expect, it } from "bun:test";
import {
  describeDiscordActivity,
  hasActiveDiscordActivity,
  transformPresence,
} from "../lib/discord";

describe("Discord presence activity", () => {
  it("keeps simultaneous activities and titles when optional details are absent", () => {
    const presence = {
      discord_status: "online",
      activities: [
        {
          name: "Game title",
          type: 0,
          application_id: "123",
          assets: { large_image: "cover" },
        },
        { name: "Video player", type: 3, details: "A film" },
      ],
      spotify: {
        song: "A song",
        artist: "An artist",
        album: "An album",
        album_art_url: "https://images.example/album.jpg",
        track_id: "track",
      },
    };

    const transformed = transformPresence(presence);
    expect(transformed.activities).toHaveLength(2);
    expect(transformed.activities?.[0]).toMatchObject({
      name: "Game title",
      image: "https://cdn.discordapp.com/app-assets/123/cover.webp?size=512",
    });
    expect(transformed.activities?.[1]?.name).toBe("Video player");
    expect(hasActiveDiscordActivity(presence)).toBe(true);
    expect(describeDiscordActivity(presence)).toContain("playing Game title");
    expect(describeDiscordActivity(presence)).toContain("watching A film");
    expect(describeDiscordActivity(presence)).toContain("listening to A song");
    expect(describeDiscordActivity(presence)).not.toContain("polling");
  });

  it("treats a title-only activity as active", () => {
    const presence = { activities: [{ name: "A game", type: 0 }] };
    expect(hasActiveDiscordActivity(presence)).toBe(true);
    expect(describeDiscordActivity(presence)).toBe("playing A game");
  });
});
