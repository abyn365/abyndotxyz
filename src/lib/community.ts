import type { VisitorSession } from "./auth";

export function isCommunityEntryOwner(
  session: Pick<VisitorSession, "accountId"> | null,
  entry: { ownerId?: string }
): boolean {
  return Boolean(session?.accountId && entry.ownerId && session.accountId === entry.ownerId);
}

export function toPublicCommunityEntry<T extends { authorIp?: string | null; ownerId?: string }>(
  entry: T
): Omit<T, "authorIp" | "ownerId"> {
  const { authorIp: _authorIp, ownerId: _ownerId, ...publicEntry } = entry;
  return publicEntry;
}
