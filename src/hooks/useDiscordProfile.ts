import useSWR from "swr";
import type { DiscordProfileData } from "../@types/discord-profile.type";
import { fetcher } from "../lib/fetcher";

export default function useDiscordProfile() {
  return useSWR<DiscordProfileData>("/api/discord-profile", fetcher, {
    dedupingInterval: 24 * 60 * 60 * 1000,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  });
}
