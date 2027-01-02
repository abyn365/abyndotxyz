import { describe, expect, test } from "bun:test";
import {
  getAllowedStorageOrigin,
  isStorageApiAuthorized,
  isStorageObjectKey,
} from "../lib/storage-api";

describe("storage API authorization", () => {
  test("accepts only a matching bearer token", () => {
    const token = "a".repeat(64);
    expect(isStorageApiAuthorized(`Bearer ${token}`, token)).toBe(true);
    expect(isStorageApiAuthorized(`Bearer ${"b".repeat(64)}`, token)).toBe(false);
    expect(isStorageApiAuthorized(token, token)).toBe(false);
    expect(isStorageApiAuthorized(null, token)).toBe(false);
    expect(isStorageApiAuthorized(`Bearer ${token}`, undefined)).toBe(false);
  });
});

describe("storage API object keys", () => {
  test("limits access to safe misc keys", () => {
    expect(isStorageObjectKey("misc/file.png")).toBe(true);
    expect(isStorageObjectKey("misc/nested/file.png")).toBe(true);
    expect(isStorageObjectKey("blog/assets/file.png")).toBe(false);
    expect(isStorageObjectKey("misc/../private.txt")).toBe(false);
    expect(isStorageObjectKey("misc//file.png")).toBe(false);
    expect(isStorageObjectKey("misc\\private.txt")).toBe(false);
  });
});

describe("storage API CORS origins", () => {
  test("allows only exact configured origins", () => {
    const origins = "https://app.example, https://admin.example";
    expect(getAllowedStorageOrigin("https://app.example", origins)).toBe("https://app.example");
    expect(getAllowedStorageOrigin("https://app.example.evil", origins)).toBeNull();
    expect(getAllowedStorageOrigin("null", origins)).toBeNull();
    expect(getAllowedStorageOrigin("https://app.example", "*")).toBeNull();
  });
});
