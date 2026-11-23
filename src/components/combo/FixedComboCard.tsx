import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useCart } from "@/context/cart";
import type { ComboDto } from "@/lib/combos";
import { FIXED_COMBO_ROUTE, bundleCartLines, fixedComboView } from "@/lib/combos-customer";
import { formatTaka } from "@/lib/format";
import type { Product } from "@/types/menu";

export function FixedComboCard({ combo, products }: { combo: ComboDto; products: Product[] }) {
  const { addComboLines } = useCart();
  const view = fixedComboView(combo, products);
  const { maths } = view;

  const add = () => {
    try {
      addComboLines(bundleCartLines(combo, products, 1) as never);
      toast.success(`${combo.name} added to cart`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add this combo.");
    }
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <Link to={FIXED_COMBO_ROUTE} params={{ comboSlug: combo.slug }} className="relative block aspect-[4/3] bg-muted">
        {combo.imageUrl ? (
          <img src={combo.imageUrl} alt={combo.name} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center font-display text-2xl font-black text-muted-foreground">COMBO</div>
        )}
        {maths.discountPercent > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
            {maths.discountPercent}% OFF
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link to={FIXED_COMBO_ROUTE} params={{ comboSlug: combo.slug }} className="font-display font-extrabold leading-tight">
          {combo.name}
        </Link>
        {combo.description && <p className="line-clamp-2 text-xs text-muted-foreground">{combo.description}</p>}
        <ul className="text-xs text-muted-foreground">
          {view.items.map((i) => (
            <li key={i.productId}>{i.quantity} × {i.name}</li>
          ))}
        </ul>
        <div className="mt-auto flex items-baseline gap-2">
          <span className="font-bold">{formatTaka(maths.offerPrice)}</span>
          {maths.savings > 0 && <s className="text-xs text-muted-foreground">{formatTaka(maths.regularTotal)}</s>}
        </div>
        {maths.savings > 0 && <p className="text-xs font-medium text-primary">Save {formatTaka(maths.savings)}</p>}
        <Button size="sm" onClick={add} disabled={!view.available || !maths.valid}>
          {view.available ? "Add to Cart" : "Sold out"}
        </Button>
      </div>
    </article>
  );
}
