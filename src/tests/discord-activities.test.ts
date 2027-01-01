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
        { name: "Themilo [✰]", type: 2, details: "Daun dan Ranting Menuju Surga", state: "Themilo" },
      ],
    };

    const transformed = transformPresence(presence);
    expect(transformed.activities).toHaveLength(3);
    expect(transformed.activities?.[0]).toMatchObject({
      name: "Game title",
      image: "https://cdn.discordapp.com/app-assets/123/cover.webp?size=512",
    });
    expect(transformed.activities?.[1]?.name).toBe("Video player");
    expect(hasActiveDiscordActivity(presence)).toBe(true);
    expect(describeDiscordActivity(presence)).toContain("playing Game title");
    expect(describeDiscordActivity(presence)).toContain("watching A film");
    expect(describeDiscordActivity(presence)).toContain("listening to Daun dan Ranting Menuju Surga");
    expect(describeDiscordActivity(presence)).not.toContain("polling");
  });

  it("treats a title-only activity as active", () => {
    const presence = { activities: [{ name: "A game", type: 0 }] };
    expect(hasActiveDiscordActivity(presence)).toBe(true);
    expect(describeDiscordActivity(presence)).toBe("playing A game");
  });

  it("shows rich listening activity with its track title", () => {
    const presence = {
      activities: [{
        name: "Themilo [✰]",
        type: 2,
        details: "Daun dan Ranting Menuju Surga",
        details_url: "https://music.youtube.com/watch?v=OcL-E1E4Zu8",
      }],
    };
    expect(transformPresence(presence).activities).toMatchObject([
      {
        name: "Themilo [✰]",
        type: 2,
        details: "Daun dan Ranting Menuju Surga",
        detailsUrl: "https://music.youtube.com/watch?v=OcL-E1E4Zu8",
      },
    ]);
    expect(transformPresence(presence).activity?.detailsUrl).toBe("https://music.youtube.com/watch?v=OcL-E1E4Zu8");
    expect(hasActiveDiscordActivity(presence)).toBe(true);
    expect(describeDiscordActivity(presence)).toBe("listening to Daun dan Ranting Menuju Surga");
  });

  it("drops unsafe activity detail URLs", () => {
    const presence = {
      activities: [{ name: "A game", type: 0, details_url: "javascript:alert(1)" }],
    };
    expect(transformPresence(presence).activities?.[0]?.detailsUrl).toBeNull();
  });

  it("does not expose Spotify under a generic Discord activity type", () => {
    const presence = { activities: [{ name: "Spotify", type: 0 }] };
    expect(transformPresence(presence).activities).toEqual([]);
    expect(hasActiveDiscordActivity(presence)).toBe(false);
    expect(describeDiscordActivity(presence)).toBeNull();
  });
});
