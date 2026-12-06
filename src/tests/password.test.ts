import { describe, expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "../lib/password";

describe("password verification", () => {
  test("hashes and verifies passwords without storing plaintext", async () => {
    const hash = await hashPassword("a strong test password");
    expect(hash).toMatch(
      /^\$pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/
    );
    expect(await verifyPassword("a strong test password", hash)).toBe(true);
    expect(await verifyPassword("a different password", hash)).toBe(false);
  });

  test("rejects malformed password hashes", async () => {
    expect(
      await verifyPassword("password", "$pbkdf2-sha256$999999$invalid$invalid")
    ).toBe(false);
    expect(await verifyPassword("password", "password")).toBe(false);
  });
});
