import { describe, expect, test } from "bun:test";
import { encodeBase64 } from "../lib/file-base64";

describe("file base64 encoding", () => {
  test("encodes bytes across chunk boundaries", () => {
    const bytes = new Uint8Array(0x8001);
    bytes.fill(255);
    expect(encodeBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});
