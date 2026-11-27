import { describe, expect, test } from "bun:test";
import { cappedGameplayDiscountDisplay } from "./burger-boost-pause.ts";

describe("in-game Store Discount owner-max cap", () => {
  test("meter below ownerMax is unchanged", () => {
    expect(cappedGameplayDiscountDisplay(9, 20)).toBe(9);
  });
  test("meter equal to ownerMax is unchanged", () => {
    expect(cappedGameplayDiscountDisplay(20, 20)).toBe(20);
  });
  test("meter above ownerMax is capped, not scaled", () => {
    expect(cappedGameplayDiscountDisplay(75, 20)).toBe(20);
  });
  test("negative and invalid meters display zero", () => {
    for (const meter of [-10, NaN, Infinity, -Infinity, undefined, null, "9"]) {
      expect(cappedGameplayDiscountDisplay(meter, 20)).toBe(0);
    }
  });
  test("missing and invalid ownerMax fail closed", () => {
    expect(cappedGameplayDiscountDisplay(75)).toBe(0);
    for (const max of [undefined, null, NaN, Infinity, -Infinity, -1, 20.5, 51, "20"]) {
      expect(cappedGameplayDiscountDisplay(75, max)).toBe(0);
    }
  });
  test("ownerMax zero displays zero", () => {
    expect(cappedGameplayDiscountDisplay(75, 0)).toBe(0);
  });
});