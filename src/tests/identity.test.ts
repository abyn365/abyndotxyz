import { describe, expect, test } from "bun:test";
import { matchesAdminUsername } from "../lib/identity";

describe("admin username matching", () => {
  test("matches configured names without case sensitivity", () => {
    expect(matchesAdminUsername("AbYnB", "abynb")).toBe(true);
    expect(matchesAdminUsername("visitor", "abynb")).toBe(false);
  });

  test("does not mark an author when no admin name is configured", () => {
    expect(matchesAdminUsername("abynb", null)).toBe(false);
    expect(matchesAdminUsername("abynb", "")).toBe(false);
  });
});
