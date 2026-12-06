import { describe, expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "../lib/password";

describe("password verification", () => {
  test("hashes and verifies passwords without storing plaintext", async () => {
    const hash = await hashPassword("a strong test password");
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword("a strong test password", hash)).toBe(true);
    expect(await verifyPassword("a different password", hash)).toBe(false);
  });

  test("rejects unrecognized plaintext password values", async () => {
    expect(await verifyPassword("password", "password")).toBe(false);
  });
});
