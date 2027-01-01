import { describe, expect, it } from "bun:test";
import { createD1ApiDatabase } from "../lib/render-storage";

describe("Render D1 adapter", () => {
  it("sends bound values to D1 and returns query rows", async () => {
    let requestedUrl = "";
    let requestBody: { sql: string; params: unknown[] } | undefined;
    const database = createD1ApiDatabase({
      accountId: "account",
      databaseId: "database",
      apiToken: "test-token",
      fetcher: async (input, init) => {
        requestedUrl = String(input);
        requestBody = JSON.parse(String(init?.body));
        return Response.json({
          success: true,
          result: [{ success: true, results: [{ value: "kept" }], meta: { changes: 1 } }],
        });
      },
    });

    const result = await database
      .prepare("SELECT value FROM kv WHERE key = ?")
      .bind("stored-key")
      .first<{ value: string }>();

    expect(requestedUrl).toContain("/accounts/account/d1/database/database/query");
    expect(requestBody).toEqual({
      sql: "SELECT value FROM kv WHERE key = ?",
      params: ["stored-key"],
    });
    expect(result).toEqual({ value: "kept" });
  });

  it("surfaces D1 API query failures", async () => {
    const database = createD1ApiDatabase({
      accountId: "account",
      databaseId: "database",
      apiToken: "test-token",
      fetcher: async () => Response.json({
        success: false,
        errors: [{ message: "Invalid SQL" }],
        result: [{ success: false }],
      }),
    });

    await expect(database.prepare("INVALID").run()).rejects.toThrow("Invalid SQL");
  });
});
