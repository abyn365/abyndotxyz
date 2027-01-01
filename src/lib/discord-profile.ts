import type {
  DiscordProfileBadge,
  DiscordProfileConnection,
  DiscordProfileData,
  DiscordProfileDecoration,
  DiscordProfileEffect,
  DiscordProfileGuild,
  DiscordProfileMetadata,
  DiscordProfileNameplate,
  DiscordProfileWidget,
} from "../@types/discord-profile.type";

type JsonRecord = Record<string, unknown>;

const CONNECTION_COUNT_FIELDS = new Set([
  "follower_count",
  "followers_count",
  "following_count",
  "likes_count",
  "statuses_count",
]);

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function nullableString(value: unknown): string | null | undefined {
  return value === null ? null : stringValue(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function nullableNumber(value: unknown): number | null | undefined {
  return value === null ? null : finiteNumber(value);
}

function expirationValue(value: unknown): number | string | null | undefined {
  if (value === null) return null;
  if (typeof value === "string") return value;
  return finiteNumber(value);
}

function httpsUrl(value: unknown): string | undefined {
  const url = stringValue(value);
  if (!url) return undefined;

  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

function parseDecoration(value: unknown): DiscordProfileDecoration | null {
  const item = asRecord(value);
  const asset = stringValue(item?.asset);
  const skuId = stringValue(item?.sku_id);
  if (!asset || !skuId) return null;

  return {
    asset,
    sku_id: skuId,
    expires_at: expirationValue(item?.expires_at),
  };
}

function parseNameplate(value: unknown): DiscordProfileNameplate | null {
  const item = asRecord(value);
  const decoration = parseDecoration(item);
  const palette = stringValue(item?.palette);
  const label = stringValue(item?.label);
  if (!decoration || !palette || !label) return null;

  return { ...decoration, palette, label };
}

function parseGuild(value: unknown): DiscordProfileGuild | null {
  const guild = asRecord(value);
  if (!guild) return null;

  const identityGuildId = stringValue(guild.identity_guild_id);
  const tag = nullableString(guild.tag);
  const badge = nullableString(guild.badge);
  const identityEnabled =
    typeof guild.identity_enabled === "boolean"
      ? guild.identity_enabled
      : undefined;

  if (!identityGuildId && !tag && !badge) return null;

  return {
    identity_guild_id: identityGuildId,
    identity_enabled: identityEnabled,
    tag,
    badge,
  };
}

function parseProfileEffect(value: unknown): DiscordProfileEffect | null {
  const effect = asRecord(value);
  if (!effect) return null;

  const skuId = stringValue(effect.sku_id);
  const id = stringValue(effect.id);
  if (!skuId && !id) return null;

  return {
    sku_id: skuId,
    id,
    expires_at: expirationValue(effect.expires_at),
  };
}

function parseMetadata(
  value: unknown
): Record<string, string | number> | undefined {
  const metadata = asRecord(value);
  if (!metadata) return undefined;

  const safeMetadata: Record<string, string | number> = {};
  for (const [key, field] of Object.entries(metadata)) {
    if (!CONNECTION_COUNT_FIELDS.has(key)) continue;
    if (typeof field === "string" || typeof field === "number") {
      safeMetadata[key] = field;
    }
  }
  return Object.keys(safeMetadata).length ? safeMetadata : undefined;
}

function parseConnection(value: unknown): DiscordProfileConnection | null {
  const account = asRecord(value);
  const type = stringValue(account?.type);
  const id = stringValue(account?.id);
  const name = stringValue(account?.name);
  if (!account || !type || !id || !name) return null;

  return {
    type,
    id,
    name,
    verified:
      typeof account.verified === "boolean" ? account.verified : undefined,
    metadata: parseMetadata(account.metadata),
  };
}

function parseBadge(value: unknown): DiscordProfileBadge | null {
  const badge = asRecord(value);
  const id = stringValue(badge?.id);
  const description = stringValue(badge?.description);
  const icon = stringValue(badge?.icon);
  if (!badge || !id || !description || !icon) return null;

  return {
    id,
    description,
    icon,
    link: httpsUrl(badge.link),
    simple_icon_url: httpsUrl(badge.simple_icon_url),
  };
}

function parseWidgets(value: unknown): DiscordProfileWidget[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry): DiscordProfileWidget[] => {
    const widget = asRecord(entry);
    const data = asRecord(widget?.data);
    const id = stringValue(widget?.id);
    if (!widget || !id || data?.type !== "current_games") return [];

    const gameIds = Array.isArray(data.games)
      ? data.games.flatMap((game) => {
          const gameId = stringValue(asRecord(game)?.game_id);
          return gameId && /^\d{1,24}$/.test(gameId) ? [gameId] : [];
        })
      : [];

    return [
      {
        id,
        updated_at: stringValue(widget.updated_at),
        game_ids: gameIds,
      },
    ];
  });
}

function parseProfileMetadata(
  value: unknown
): DiscordProfileMetadata | undefined {
  const metadata = asRecord(value);
  if (!metadata) return undefined;

  const themeColors = Array.isArray(metadata.theme_colors)
    ? metadata.theme_colors.flatMap((color) => {
        const parsed = finiteNumber(color);
        return parsed !== undefined &&
          Number.isInteger(parsed) &&
          parsed >= 0 &&
          parsed <= 0xffffff
          ? [parsed]
          : [];
      })
    : undefined;

  const collectibles = Array.isArray(metadata.collectibles)
    ? metadata.collectibles.flatMap((entry) => {
        const collectible = asRecord(entry);
        const skuId = stringValue(collectible?.sku_id);
        const type = finiteNumber(collectible?.type);
        if (!collectible || !skuId || type === undefined) return [];
        return [
          {
            sku_id: skuId,
            type,
            expires_at: expirationValue(collectible.expires_at),
          },
        ];
      })
    : undefined;

  return {
    bio: stringValue(metadata.bio),
    pronouns: stringValue(metadata.pronouns),
    accent_color: nullableNumber(metadata.accent_color),
    theme_colors: themeColors,
    profile_effect: parseProfileEffect(metadata.profile_effect),
    collectibles,
  };
}

export function normalizeDiscordProfile(
  value: unknown
): DiscordProfileData | null {
  const payload = asRecord(value);
  const user = asRecord(payload?.user);
  const id = stringValue(user?.id);
  const username = stringValue(user?.username);
  if (!payload || !user || !id || !/^\d{1,24}$/.test(id) || !username) {
    return null;
  }

  const avatarDecoration = parseDecoration(user.avatar_decoration_data);
  const userCollectibles = asRecord(user.collectibles);
  const nameplate = parseNameplate(userCollectibles?.nameplate);
  const connectedAccounts = Array.isArray(payload.connected_accounts)
    ? payload.connected_accounts.flatMap((account) => {
        const parsed = parseConnection(account);
        return parsed ? [parsed] : [];
      })
    : [];
  const badges = Array.isArray(payload.badges)
    ? payload.badges.flatMap((badge) => {
        const parsed = parseBadge(badge);
        return parsed ? [parsed] : [];
      })
    : [];

  return {
    user: {
      id,
      username,
      global_name: nullableString(user.global_name),
      avatar: nullableString(user.avatar),
      banner: nullableString(user.banner),
      banner_color: nullableString(user.banner_color),
      accent_color: nullableNumber(user.accent_color),
      public_flags: finiteNumber(user.public_flags),
      bio: stringValue(user.bio),
      avatar_decoration_data: avatarDecoration,
      collectibles: { nameplate },
      primary_guild: parseGuild(user.primary_guild),
      clan: parseGuild(user.clan),
    },
    user_profile: parseProfileMetadata(payload.user_profile),
    connected_accounts: connectedAccounts,
    badges,
    legacy_username: nullableString(payload.legacy_username),
    premium_since: nullableString(payload.premium_since),
    premium_type: nullableNumber(payload.premium_type),
    premium_guild_since: nullableString(payload.premium_guild_since),
    widgets: parseWidgets(payload.widgets),
  };
}

export function getDiscordProfileBackgroundColor(
  profile: DiscordProfileData | null | undefined
): string | null {
  const metadata = profile?.user_profile;
  const themeColor = metadata?.theme_colors?.find((color) => color > 0);
  const accentColor =
    themeColor ?? metadata?.accent_color ?? profile?.user.accent_color;

  if (
    typeof accentColor === "number" &&
    accentColor > 0 &&
    accentColor <= 0xffffff
  ) {
    return `#${accentColor.toString(16).padStart(6, "0")}`;
  }

  const bannerColor = profile?.user.banner_color;
  return bannerColor && /^#[\da-f]{6}$/i.test(bannerColor) ? bannerColor : null;
}

export function getDiscordProfileBannerUrl(
  profile: DiscordProfileData | null | undefined
): string | null {
  return profile?.user.banner
    ? `https://dcdn.dstn.to/banners/${profile.user.id}`
    : null;
}

function getDiscordNameplateAssetBase(
  nameplate: DiscordProfileNameplate | null | undefined
): string | null {
  if (
    !nameplate ||
    !/^nameplates\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/$/i.test(nameplate.asset)
  ) {
    return null;
  }

  return `https://cdn.discordapp.com/assets/collectibles/${nameplate.asset}`;
}

export function getDiscordNameplateUrl(
  nameplate: DiscordProfileNameplate | null | undefined
): string | null {
  const assetBase = getDiscordNameplateAssetBase(nameplate);
  return assetBase ? `${assetBase}static.png` : null;
}

export function getDiscordNameplateAnimationUrl(
  nameplate: DiscordProfileNameplate | null | undefined
): string | null {
  const assetBase = getDiscordNameplateAssetBase(nameplate);
  return assetBase ? `${assetBase}asset.webm` : null;
}
