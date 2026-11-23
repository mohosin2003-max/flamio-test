import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { useCart } from "@/context/cart";
import { bundleCartLines, findFixedComboBySlug, fixedComboView } from "@/lib/combos-customer";
import { combosQueryOptions } from "@/lib/combos-query";
import { formatTaka } from "@/lib/format";
import { menuQueryOptions } from "@/lib/menu-repository";

export const Route = createFileRoute("/combos/$comboSlug")({
  loader: async ({ context, params }) => {
    const [combos] = await Promise.all([
      context.queryClient.ensureQueryData(combosQueryOptions()),
      context.queryClient.ensureQueryData(menuQueryOptions()),
    ]);
    const combo = findFixedComboBySlug(combos, params.comboSlug);
    if (!combo) throw notFound();
    return { name: combo.name, description: combo.description, image: combo.imageUrl };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData ? `${loaderData.name} — Flamio Combo Deal` : "Combo unavailable — Flamio";
    const desc = loaderData?.description ?? "A Flamio fixed combo deal, ready to order.";
    const meta = [
      { title },
      { name: "description", content: desc },
      { property: "og:title", content: title },
      { property: "og:description", content: desc },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: `https://flamio.bd/combos/${params.comboSlug}` },
    ];
    if (!loaderData) meta.push({ name: "robots", content: "noindex" });
    if (loaderData?.image?.startsWith("https://")) {
      meta.push({ property: "og:image", content: loaderData.image }, { name: "twitter:image", content: loaderData.image });
    }
    return { meta };
  },
  component: FixedComboPage,
  notFoundComponent: Unavailable,
  errorComponent: Unavailable,
});

function Unavailable() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <EmptyState
        title="This combo isn't available"
        description="It may have ended or be sold out today."
        action={<Button asChild><Link to="/offers">See current offers</Link></Button>}
      />
    </div>
  );
}

function FixedComboPage() {
  const { comboSlug } = Route.useParams();
  const { data: combos } = useSuspenseQuery(combosQueryOptions());
  const { data: menu } = useSuspenseQuery(menuQueryOptions());
  const { addComboLines } = useCart();
  const navigate = useNavigate();
  const [qty, setQty] = useState(1);
  const combo = findFixedComboBySlug(combos, comboSlug);
  if (!combo) return <Unavailable />;
  const view = fixedComboView(combo, menu.products);
  const { maths } = view;

  const add = () => {
    try {
      addComboLines(bundleCartLines(combo, menu.products, qty) as never);
      toast.success(`${qty} × ${combo.name} added to cart`);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add this combo.");
      return false;
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2">
      <div className="aspect-[4/3] overflow-hidden rounded-xl bg-muted">
        {combo.imageUrl ? (
          <img src={combo.imageUrl} alt={combo.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center font-display text-4xl font-black text-muted-foreground">COMBO</div>
        )}
      </div>
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-black">{combo.name}</h1>
        {combo.description && <p className="text-muted-foreground">{combo.description}</p>}
        <ul className="space-y-1 rounded-lg border border-border p-3 text-sm">
          {view.items.map((i) => (
            <li key={i.productId} className="flex justify-between">
              <span>{i.quantity} × {i.name}</span>
              <span className="text-muted-foreground">{formatTaka(i.unitPrice * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-black">{formatTaka(maths.offerPrice)}</span>
          {maths.savings > 0 && <s className="text-muted-foreground">{formatTaka(maths.regularTotal)}</s>}
          {maths.discountPercent > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{maths.discountPercent}% OFF</span>
          )}
        </div>
        {maths.savings > 0 && <p className="text-sm font-medium text-primary">You save {formatTaka(maths.savings)}</p>}
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" aria-label="Fewer combos" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</Button>
          <span aria-label="Combo quantity" className="w-8 text-center font-bold">{qty}</span>
          <Button variant="outline" size="icon" aria-label="More combos" onClick={() => setQty((q) => Math.min(20, q + 1))}>+</Button>
        </div>
        <div className="flex gap-3">
          <Button onClick={add} disabled={!view.available || !maths.valid}>Add to Cart</Button>
          <Button variant="secondary" disabled={!view.available || !maths.valid}
            onClick={() => { if (add()) void navigate({ to: "/checkout" }); }}>Buy Now</Button>
        </div>
      </div>
    </div>
  );
}
