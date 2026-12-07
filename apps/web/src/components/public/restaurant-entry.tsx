import type { Metadata } from "next";
import { headers } from "next/headers";
import { getPublicEntry } from "@/lib/public-menu-page";
import { publicMenuMetadata } from "@/lib/public-menu-metadata";
import { isRestaurantSubdomainHost, preferredCollectionUrl, restaurantPath } from "@/lib/public-routes";
import { networkOrderTestPageEnabled } from "@/lib/network-order-test-guard";
import { BranchSelectorClient } from "./branch-selector-client";
import { RestaurantCollection } from "./restaurant-collection";
import { RestaurantShell } from "./restaurant-shell";
import { PublicSplash, SplashBootstrap } from "./public-splash";
import type { RestaurantRoute } from "./restaurant-shell-model";

export type EntryPageProps = {
  params: Promise<{ slug: string; productSlug?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function resolveEntry(props: EntryPageProps, view: RestaurantRoute["view"]) {
  const [{ slug, productSlug }, query] = await Promise.all([props.params, props.searchParams]);
  const entry = await getPublicEntry(slug, first(query.selectedBranch), first(query.branch), view === "home");
  const route: RestaurantRoute = view === "product" ? { view, productSlug: productSlug! } : { view };
  return { slug, entry, route };
}

export async function restaurantEntryMetadata(props: EntryPageProps, view: RestaurantRoute["view"]): Promise<Metadata> {
  const { entry, slug, route } = await resolveEntry(props, view);
  if (entry.kind === "restaurant") return publicMenuMetadata(entry.menu, route);
  if (entry.kind === "picker") return { title: `اختر الفرع | ${entry.restaurant.name}` };
  const { name, heroImageUrl } = entry.collection;
  const url = preferredCollectionUrl(slug);
  return { title: `${name} | تجمع مطاعم`, alternates: { canonical: url },
    openGraph: { title: name, url, images: heroImageUrl ? [heroImageUrl] : undefined } };
}

export async function renderRestaurantEntry(props: EntryPageProps, view: RestaurantRoute["view"]) {
  const { entry, slug, route } = await resolveEntry(props, view);
  if (entry.kind === "collection") return <RestaurantCollection collection={entry.collection} />;
  const h = await headers();
  const shortRoutes = isRestaurantSubdomainHost(h.get("x-forwarded-host") ?? h.get("host"), slug);
  if (entry.kind === "picker") {
    const path = route.view === "product" ? "/product/" + encodeURIComponent(route.productSlug!)
      : route.view === "home" ? "/" : "/" + route.view;
    // A branch is chosen with a client transition; register before that first menu mounts.
    return <><SplashBootstrap /><BranchSelectorClient restaurant={entry.restaurant}
      destination={restaurantPath(slug, path, shortRoutes)} /></>;
  }
  return <>
    <PublicSplash key={slug} restaurant={entry.menu.restaurant} primary={entry.menu.theme.colors.primary} />
    <RestaurantShell key={JSON.stringify([slug, entry.menu.selectedBranchId])} initialData={entry.menu}
      shortRoutes={shortRoutes} testEnabled={await networkOrderTestPageEnabled()} />
  </>;
}
