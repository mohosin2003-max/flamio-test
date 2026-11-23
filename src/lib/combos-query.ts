import { queryOptions } from "@tanstack/react-query";

import { listCombos } from "@/lib/combos.functions";

/** Active customer combos (same key as the /combos page). */
export const combosQueryOptions = () =>
  queryOptions({ queryKey: ["combos"], queryFn: () => listCombos(), staleTime: 60 * 1000 });
