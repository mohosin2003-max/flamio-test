import { describe, expect, test } from "bun:test";
import { fixedRecipeGroups, isFixedRecipe } from "./combos.ts";
import { FIXED_COMBO_ROUTE, bundleCartLines, findFixedComboBySlug, fixedComboView, offerCombos, popularCombos } from "./combos-customer.ts";

const burger = { id: "b", slug: "burger", name: "Classic Burger", basePrice: 181, isAvailable: true, images: [] };
const fries = { id: "f", slug: "fries", name: "Fries", basePrice: 60, isAvailable: true, images: [] };
const products = [burger, fries];
const fixed = (o = {}) => ({
  id: "c1", slug: "deal", name: "Deal", description: null, imageUrl: null, pricingMode: "fixed", fixedPrice: 260,
  isActive: true, sortOrder: 0, showInOffers: true, showInPopular: false,
  groups: fixedRecipeGroups([{ productId: "b", quantity: 1 }, { productId: "f", quantity: 2 }]).map((g, i) => ({ ...g, id: `g${i}` })),
  ...o,
});
const custom = { ...fixed({ id: "c2", slug: "build" }), pricingMode: "calculated",
  groups: [{ id: "x", name: "Burger", isRequired: true, minSelect: 1, maxSelect: 1, extraCharge: 0, productIds: ["b", "f"], sortOrder: 0 }] };

describe("fixed combo customer flow", () => {
  test("card data: quantities, 301 → 260 = 41 saved, 14% OFF", () => {
    const v = fixedComboView(fixed(), products);
    expect(v.items.map((i) => [i.name, i.quantity])).toEqual([["Classic Burger", 1], ["Fries", 2]]);
    expect(v.maths.regularTotal).toBe(301);
    expect(v.maths.savings).toBe(41);
    expect(v.maths.discountPercent).toBe(14);
  });
  test("bundle → cart lines: 3 lines totalling 260 under one combo key", () => {
    const lines = bundleCartLines(fixed(), products, 1, "s");
    expect(lines).toHaveLength(3);
    expect(new Set(lines.map((l) => l.comboKey)).size).toBe(1);
    expect(lines.reduce((s, l) => s + l.unitPrice, 0)).toBe(260);
  });
  test("quantity 3 → 3 complete bundles, 9 lines, total 780", () => {
    const lines = bundleCartLines(fixed(), products, 3, "s");
    expect(lines).toHaveLength(9);
    expect(new Set(lines.map((l) => l.comboKey)).size).toBe(3);
    expect(lines.reduce((s, l) => s + l.unitPrice, 0)).toBe(780);
  });
  test("inactive combo is unavailable everywhere", () => {
    const off = fixed({ isActive: false, showInPopular: true });
    expect(findFixedComboBySlug([off], "deal")).toBeNull();
    expect(offerCombos([off])).toHaveLength(0);
    expect(popularCombos([off])).toHaveLength(0);
  });
  test("showInOffers filter", () => {
    expect(offerCombos([fixed(), fixed({ id: "z", showInOffers: false })]).map((c) => c.id)).toEqual(["c1"]);
  });
  test("showInPopular filter", () => {
    expect(popularCombos([fixed(), fixed({ id: "p", showInPopular: true })]).map((c) => c.id)).toEqual(["p"]);
  });
  test("shareable route resolves fixed by slug, fails closed for unknown/customizable", () => {
    expect(findFixedComboBySlug([fixed(), custom], "deal")?.id).toBe("c1");
    expect(findFixedComboBySlug([fixed(), custom], "nope")).toBeNull();
    expect(findFixedComboBySlug([fixed(), custom], "build")).toBeNull();
  });
  test("customizable ComboBuilder combos untouched: not fixed, never in offers/popular", () => {
    expect(isFixedRecipe(custom)).toBe(false);
    expect(offerCombos([custom])).toHaveLength(0);
    expect(() => bundleCartLines(custom, products, 1)).toThrow();
  });
  test("sold-out component blocks adding", () => {
    expect(() => bundleCartLines(fixed(), [burger, { ...fries, isAvailable: false }], 1)).toThrow();
  });
  test("fixed combo click targets root /combo detail route, never /combos builder", () => {
    expect(FIXED_COMBO_ROUTE).toBe("/combo/$comboSlug");
    expect(FIXED_COMBO_ROUTE.startsWith("/combos")).toBe(false);
  });
});
