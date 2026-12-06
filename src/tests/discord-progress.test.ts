import { describe, expect, it } from "bun:test";
import { getTimestampProgress } from "../lib/discord-progress";

describe("getTimestampProgress", () => {
  it("calculates current position and duration from timestamps", () => {
    expect(getTimestampProgress(10_000, 70_000, 35_000)).toEqual({
      current: 25_000,
      duration: 60_000,
    });
  });

  it("clamps position before and after the timestamp range", () => {
    expect(getTimestampProgress(10_000, 70_000, 5_000)).toEqual({
      current: 0,
      duration: 60_000,
    });
    expect(getTimestampProgress(10_000, 70_000, 90_000)).toEqual({
      current: 60_000,
      duration: 60_000,
    });
  });

  it("rejects missing, invalid, and reversed timestamps", () => {
    expect(getTimestampProgress(undefined, 70_000, 35_000)).toBeNull();
    expect(getTimestampProgress(10_000, undefined, 35_000)).toBeNull();
    expect(getTimestampProgress(Number.NaN, 70_000, 35_000)).toBeNull();
    expect(getTimestampProgress(10_000, Number.POSITIVE_INFINITY, 35_000)).toBeNull();
    expect(getTimestampProgress(70_000, 10_000, 35_000)).toBeNull();
    expect(getTimestampProgress(10_000, 10_000, 35_000)).toBeNull();
    expect(getTimestampProgress(10_000, 70_000, Number.NaN)).toBeNull();
  });
});
