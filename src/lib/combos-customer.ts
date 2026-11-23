/**
 * Pure customer-side helpers for fixed promotional combos (display only —
 * the server re-prices every combo line at checkout).
 */
import {
  createPredefinedComboLines, isFixedRecipe, offerMaths, type ComboDto, type OfferMaths,
} from "@/lib/combos";

type ProductLike = {
  id: string; slug: string; name: string; basePrice: number; isAvailable: boolean;
  images?: Array<{ url: string }>;
};

export function isSellableFixedCombo(c: ComboDto | null | undefined): c is ComboDto {
  return Boolean(c && c.isActive === true && isFixedRecipe(c));
}
export function offerCombos(combos: ComboDto[]): ComboDto[] {
  return combos.filter((c) => isSellableFixedCombo(c) && c.showInOffers !== false);
}
export function popularCombos(combos: ComboDto[]): ComboDto[] {
  return combos.filter((c) => isSellableFixedCombo(c) && c.showInPopular === true);
}
/** Shareable route lookup: fails closed (null) for missing, inactive or customizable combos. */
export function findFixedComboBySlug(combos: ComboDto[], slug: string): ComboDto | null {
  const c = combos.find((x) => x.slug === slug);
  return isSellableFixedCombo(c) ? c : null;
}

export interface FixedComboView {
  items: Array<{ productId: string; name: string; quantity: number; unitPrice: number; available: boolean }>;
  maths: OfferMaths;
  available: boolean;
}
export function fixedComboView(combo: ComboDto, products: ProductLike[]): FixedComboView {
  const items = combo.groups.map((g) => {
    const p = products.find((x) => x.id === g.productIds[0]);
    return {
      productId: g.productIds[0] as string,
      name: p?.name ?? "Unavailable item",
      quantity: g.maxSelect,
      unitPrice: p?.basePrice ?? 0,
      available: Boolean(p?.isAvailable),
    };
  });
  const regular = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  return { items, maths: offerMaths(regular, combo.fixedPrice), available: items.every((i) => i.available) };
}

/** `copies` complete bundles, each with its own combo key. */
export function bundleCartLines(combo: ComboDto, products: ProductLike[], copies: number, seed = Date.now().toString(36)) {
  const n = Math.max(1, Math.min(20, Math.floor(copies)));
  const lines = [];
  for (let i = 0; i < n; i += 1) lines.push(...createPredefinedComboLines(combo, products, `${seed}-${i}`));
  return lines;
}

/** Fixed combos open a root-level detail page, never the /combos ComboBuilder. */
export const FIXED_COMBO_ROUTE = "/combo/$comboSlug" as const;
