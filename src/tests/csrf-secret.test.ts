import { describe, expect, test } from "bun:test";
import { createCsrfSecretLoader } from "../lib/auth";

describe("CSRF fallback secret initialization", () => {
  test("shares one fallback-secret initialization across parallel requests", async () => {
    let storedSecret: string | null = null;
    let configuredReads = 0;
    let fallbackReads = 0;
    const getSecret = createCsrfSecretLoader(
      async () => {
        configuredReads++;
        return null;
      },
      async () => {
        fallbackReads++;
        await Promise.resolve();
        if (!storedSecret) storedSecret = crypto.randomUUID();
        return storedSecret;
      }
    );

    const secrets = await Promise.all([getSecret(), getSecret()]);

    expect(configuredReads).toBe(1);
    expect(fallbackReads).toBe(1);
    expect(secrets[0]).toBe(secrets[1]);
  });
});
