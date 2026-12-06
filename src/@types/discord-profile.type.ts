export interface DiscordProfileDecoration {
  asset: string;
  sku_id: string;
  expires_at?: number | string | null;
}

export interface DiscordProfileNameplate extends DiscordProfileDecoration {
  palette: string;
  label: string;
}

export interface DiscordProfileGuild {
  identity_guild_id?: string;
  identity_enabled?: boolean;
  tag?: string | null;
  badge?: string | null;
}

export interface DiscordProfileEffect {
  sku_id?: string;
  id?: string;
  expires_at?: number | string | null;
}

export interface DiscordProfileUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  banner?: string | null;
  banner_color?: string | null;
  accent_color?: number | null;
  public_flags?: number;
  bio?: string;
  avatar_decoration_data?: DiscordProfileDecoration | null;
  collectibles?: { nameplate?: DiscordProfileNameplate | null } | null;
  primary_guild?: DiscordProfileGuild | null;
  clan?: DiscordProfileGuild | null;
}

export interface DiscordProfileMetadata {
  bio?: string;
  pronouns?: string;
  accent_color?: number | null;
  theme_colors?: number[] | null;
  profile_effect?: DiscordProfileEffect | null;
  collectibles?: Array<{
    sku_id: string;
    type: number;
    expires_at?: number | string | null;
  }>;
}

export interface DiscordProfileConnection {
  type: string;
  id: string;
  name: string;
  verified?: boolean;
  metadata?: Record<string, string | number>;
}

export interface DiscordProfileBadge {
  id: string;
  description: string;
  icon: string;
  link?: string;
  simple_icon_url?: string;
}

export interface DiscordProfileWidget {
  id: string;
  updated_at?: string;
  game_ids: string[];
}

export interface DiscordProfileData {
  user: DiscordProfileUser;
  user_profile?: DiscordProfileMetadata;
  connected_accounts: DiscordProfileConnection[];
  badges: DiscordProfileBadge[];
  legacy_username?: string | null;
  premium_since?: string | null;
  premium_type?: number | null;
  premium_guild_since?: string | null;
  widgets: DiscordProfileWidget[];
}
