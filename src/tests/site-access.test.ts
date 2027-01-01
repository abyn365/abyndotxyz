import { describe, expect, test } from "bun:test";
import { createSiteAccessToken, hasSiteAccess } from "../lib/site-access";

describe("site access token", () => {
  test("accepts a signed token until it expires", async () => {
    const now = 1_700_000_000_000;
    const token = await createSiteAccessToken("test-secret", now);
    expect(await hasSiteAccess(token, "test-secret", now)).toBe(true);
    expect(await hasSiteAccess(token, "test-secret", now + 8 * 60 * 60 * 1000)).toBe(false);
  });

  test("rejects altered tokens and missing secrets", async () => {
    const token = await createSiteAccessToken("test-secret");
    const [expiry, signature] = token.split(".");
    expect(await hasSiteAccess(`${expiry}.${signature}x`, "test-secret")).toBe(false);
    expect(await hasSiteAccess(token, undefined)).toBe(false);
  });
});
