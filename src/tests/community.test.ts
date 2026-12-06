import { describe, expect, test } from "bun:test";
import { isCommunityEntryOwner, toPublicCommunityEntry } from "../lib/community";

describe("community ownership and public fields", () => {
  test("authorizes by stable account ID, not username", () => {
    const entry = { ownerId: "account-a" };
    const renamedSession = { accountId: "account-a", username: "renamed" };
    const sameNameOtherAccount = { accountId: "account-b", username: "same-name" };

    expect(isCommunityEntryOwner(renamedSession, entry)).toBe(true);
    expect(isCommunityEntryOwner(sameNameOtherAccount, entry)).toBe(false);
    expect(isCommunityEntryOwner({ accountId: undefined }, entry)).toBe(false);
    expect(isCommunityEntryOwner(null, entry)).toBe(false);
  });

  test("removes moderation-only identity and IP fields from public records", () => {
    const entry = toPublicCommunityEntry({
      id: "entry-1",
      ownerId: "account-a",
      authorIp: "203.0.113.1",
      message: "Hello",
    });

    expect(entry).toEqual({ id: "entry-1", message: "Hello" });
    expect(entry).not.toHaveProperty("ownerId");
    expect(entry).not.toHaveProperty("authorIp");
  });
});
