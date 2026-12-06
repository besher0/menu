import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isRestaurantSubdomainHost, restaurantPath } from "@/lib/public-routes";
import type { EntryPageProps } from "@/components/public/restaurant-entry";

export default async function ProductIndexPage({ params, searchParams }: EntryPageProps) {
  const [{ slug }, search, h] = await Promise.all([params, searchParams, headers()]);
  const short = isRestaurantSubdomainHost(h.get("x-forwarded-host") ?? h.get("host"), slug);
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(search)) {
    if (values !== undefined) for (const value of [values].flat()) query.append(key, value);
  }
  redirect(restaurantPath(slug, "/menu", short) + (query.size ? "?" + query : ""));
}
