import { describe, expect, it } from "bun:test";
import {
  getDiscordNameplateAnimationUrl,
  getDiscordNameplateUrl,
  getDiscordProfileBackgroundColor,
  normalizeDiscordProfile,
} from "../lib/discord-profile";

describe("normalizeDiscordProfile", () => {
  it("keeps public profile fields and drops private or unrecognized data", () => {
    const profile = normalizeDiscordProfile({
      user: {
        id: "877018055815868426",
        username: "abyn",
        email: "private@example.com",
        phone: "123",
        global_name: "Abyan",
        collectibles: {
          nameplate: {
            asset: "nameplate-asset",
            sku_id: "nameplate-sku",
            label: "Gothica Nevermore",
            palette: "white",
          },
        },
      },
      user_profile: {
        bio: "Hello",
        profile_effect: { sku_id: "effect-sku" },
      },
      connected_accounts: [
        {
          type: "tiktok",
          id: "account-id",
          name: "abyn",
          verified: true,
          metadata: {
            follower_count: 42,
            email: "private@example.com",
          },
        },
      ],
      badges: [],
      widgets: [
        {
          id: "widget-id",
          data: {
            type: "current_games",
            games: [{ game_id: "12345" }, { game_id: "not-an-id" }],
          },
        },
      ],
      token: "private-token",
    });

    expect(profile?.user.collectibles?.nameplate?.label).toBe(
      "Gothica Nevermore"
    );
    expect(profile?.connected_accounts[0].metadata).toEqual({
      follower_count: 42,
    });
    expect(profile?.widgets[0].game_ids).toEqual(["12345"]);
    expect(
      getDiscordNameplateUrl(profile?.user.collectibles?.nameplate)
    ).toBeNull();
    expect(
      getDiscordNameplateAnimationUrl(profile?.user.collectibles?.nameplate)
    ).toBeNull();
    expect(JSON.stringify(profile)).not.toContain("private@example.com");
    expect(JSON.stringify(profile)).not.toContain("private-token");
  });

  it("uses the static and animated Discord CDN assets for a valid nameplate path", () => {
    const profile = normalizeDiscordProfile({
      user: {
        id: "877018055815868426",
        username: "abyn",
        collectibles: {
          nameplate: {
            asset: "nameplates/gothica/nevermore/",
            sku_id: "nameplate-sku",
            label: "COLLECTIBLES_GOTHICA_NEVERMORE_NP_A11Y",
            palette: "white",
          },
        },
      },
    });
    const nameplate = profile?.user.collectibles?.nameplate;

    expect(getDiscordNameplateUrl(nameplate)).toBe(
      "https://cdn.discordapp.com/assets/collectibles/nameplates/gothica/nevermore/static.png"
    );
    expect(getDiscordNameplateAnimationUrl(nameplate)).toBe(
      "https://cdn.discordapp.com/assets/collectibles/nameplates/gothica/nevermore/asset.webm"
    );
  });

  it("rejects invalid users and derives a background accent from profile colors", () => {
    expect(normalizeDiscordProfile({ user: { username: "abyn" } })).toBeNull();

    const profile = normalizeDiscordProfile({
      user: {
        id: "877018055815868426",
        username: "abyn",
      },
      user_profile: { theme_colors: [0, 0x123abc] },
    });

    expect(getDiscordProfileBackgroundColor(profile)).toBe("#123abc");
  });
});
