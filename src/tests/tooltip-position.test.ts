import { describe, expect, test } from "bun:test";
import { getTooltipPosition } from "../lib/tooltip-position";

describe("tooltip position", () => {
  test("flips away from the viewport edges and stays inside", () => {
    expect(getTooltipPosition(310, 230, 100, 40, 320, 240)).toEqual({
      left: 198,
      top: 178,
    });
    expect(getTooltipPosition(4, 6, 100, 40, 320, 240)).toEqual({
      left: 16,
      top: 18,
    });
    expect(getTooltipPosition(315, 155, 304, 120, 320, 180)).toEqual({
      left: 8,
      top: 23,
    });
  });
});
