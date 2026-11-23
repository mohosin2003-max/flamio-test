import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ArrowLeft, ShoppingBag } from "lucide-react";

import { QuantityStepper } from "@/components/menu/QuantityStepper";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { useCart } from "@/context/cart";
import { bundleCartLines, findFixedComboBySlug, fixedComboView } from "@/lib/combos-customer";
import { combosQueryOptions } from "@/lib/combos-query";
import { formatTaka } from "@/lib/format";
import { menuQueryOptions } from "@/lib/menu-repository";

export const Route = createFileRoute("/combo/$comboSlug")({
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
      { property: "og:url", content: `https://flamio.bd/combo/${params.comboSlug}` },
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

  const disabled = !view.available || !maths.valid;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <Link to="/offers" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-smooth hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to offers
      </Link>
      <div className="mt-5 grid gap-8 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-card shadow-card">
          {combo.imageUrl ? (
            <img src={combo.imageUrl} alt={combo.name} width={800} height={800} className="aspect-square w-full object-cover" />
          ) : (
            <div className="grid aspect-square place-items-center bg-muted font-display text-4xl font-black text-muted-foreground">COMBO</div>
          )}
          {maths.discountPercent > 0 && (
            <span className="absolute left-3 top-3 rounded-full bg-primary px-3 py-1 text-sm font-bold text-primary-foreground">{maths.discountPercent}% OFF</span>
          )}
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-semibold uppercase tracking-widest text-primary">Combo deal</span>
          <h1 className="mt-2 font-display text-3xl font-black sm:text-4xl">{combo.name}</h1>
          {combo.description && <p className="mt-3 text-muted-foreground">{combo.description}</p>}
          <div className="mt-5 flex flex-wrap items-baseline gap-3">
            <span className="font-display text-3xl font-extrabold text-gradient-ember">{formatTaka(maths.offerPrice)}</span>
            {maths.savings > 0 && <s className="text-muted-foreground">{formatTaka(maths.regularTotal)}</s>}
            {maths.discountPercent > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{maths.discountPercent}% OFF</span>
            )}
          </div>
          {maths.savings > 0 && <p className="mt-1 text-sm font-medium text-primary">You save {formatTaka(maths.savings)}</p>}
          <section aria-label="Included in this combo" className="mt-6">
            <h2 className="text-sm font-semibold">Included in this combo</h2>
            <ul className="mt-3 space-y-1 rounded-xl border border-border p-3 text-sm">
              {view.items.map((i) => (
                <li key={i.productId} className="flex justify-between">
                  <span>{i.quantity} × {i.name}</span>
                  <span className="text-muted-foreground">{formatTaka(i.unitPrice * i.quantity)}</span>
                </li>
              ))}
            </ul>
          </section>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <QuantityStepper
              value={qty}
              label={combo.name}
              onDecrease={() => setQty((q) => Math.max(1, q - 1))}
              onIncrease={() => setQty((q) => Math.min(20, q + 1))}
            />
            <Button size="lg" className="flex-1 shadow-ember sm:flex-none" disabled={disabled} onClick={add}>
              <ShoppingBag aria-hidden="true" />
              Add to cart · {formatTaka(maths.offerPrice * qty)}
            </Button>
          </div>
          <Button size="lg" variant="secondary" className="mt-3" disabled={disabled}
            onClick={() => { if (add()) void navigate({ to: "/checkout" }); }}>
            Buy Now
          </Button>
        </div>
      </div>
    </div>
  );
}
