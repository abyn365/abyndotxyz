import { describe, expect, it } from "bun:test";
import { createMiscObjectKey } from "../lib/misc-upload";

describe("miscellaneous object keys", () => {
  it("keeps uploaded names inside the misc folder and strips path segments", () => {
    expect(createMiscObjectKey("../../private notes.txt", 1, "id")).toBe(
      "misc/1-id-private_notes.txt",
    );
  });

  it("uses a safe fallback for dot-only file names", () => {
    expect(createMiscObjectKey("..", 1, "id")).toBe("misc/1-id-file");
  });
});
