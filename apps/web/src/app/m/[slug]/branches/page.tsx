import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPublicBranchesOrNotFound } from "@/lib/public-menu-page";
import { isRestaurantSubdomainHost, preferredRestaurantUrl, restaurantPath } from "@/lib/public-routes";
import { BranchSelectorClient } from "@/components/public/branch-selector-client";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  // The page emits the restaurant-specific title and description with its result.
  // Redirect error rendering must not perform a second branch-options lookup.
  return { title: null, description: null, alternates: { canonical: preferredRestaurantUrl(slug, "/branches") } };
}

export default async function RestaurantBranchesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublicBranchesOrNotFound(slug);

  const branches = data.restaurant.branches ?? [];
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const pathname = restaurantPath(slug, "/", isRestaurantSubdomainHost(host, slug));
  if (branches.length === 1) {
    redirect(`${pathname}?selectedBranch=${encodeURIComponent(branches[0].id)}`);
  }

  return <>
    <title>{`اختر الفرع | ${data.restaurant.name}`}</title>
    <meta name="description" content={`اختر فرع ${data.restaurant.name} لعرض المنيو والطلب عبر واتساب.`} />
    <BranchSelectorClient restaurant={data.restaurant} destination={pathname} />
  </>;
}
