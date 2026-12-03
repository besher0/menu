import type { Metadata } from "next";
import { getPublicMenuForBranch } from "@/lib/public-menu-page";
import { preferredRestaurantUrl, preferredCollectionUrl } from "@/lib/public-routes";
import { PublicMenuClient } from "@/components/public/public-menu-client";
import { RestaurantCollection } from "@/components/public/restaurant-collection";
import { getPublicBranches, getPublicMenu, getPublicCollection, isPublicMenuNotFoundError } from "@/lib/api";
import { notFound } from "next/navigation";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublicMenu(slug, { track: false }).catch(error => {
    if (isPublicMenuNotFoundError(error)) return null;
    throw error;
  });
  if (!data) {
    const collection = await collectionOrNotFound(slug);
    return { title: collection.name + " | تجمع مطاعم", alternates: { canonical: preferredCollectionUrl(slug) },
      openGraph: { title: collection.name, url: preferredCollectionUrl(slug), images: collection.heroImageUrl ? [collection.heroImageUrl] : undefined } };
  }
  const title = `${data.restaurant.name} | المنيو`;
  const description = data.restaurant.type
    ? `${data.restaurant.name} - ${data.restaurant.type} في ${data.restaurant.city ?? ""}`
    : `منيو ${data.restaurant.name}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: preferredRestaurantUrl(slug),
      images: data.restaurant.heroImageUrl ? [data.restaurant.heroImageUrl] : undefined
    },
    alternates: {
      canonical: preferredRestaurantUrl(slug)
    }
  };
}

export default async function PublicMenuHome({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const discovery = await getPublicBranches(slug).catch(error => {
    if (isPublicMenuNotFoundError(error)) return null;
    throw error;
  });
  if (!discovery) return <RestaurantCollection collection={await collectionOrNotFound(slug)} />;
  const data = await getPublicMenuForBranch(slug, query, "/", discovery);
  return (
    <div className="public-page">
      <PublicMenuClient data={data} view="home" initialUseSubdomainRoutes />
    </div>
  );
}

async function collectionOrNotFound(slug: string) {
  try { return await getPublicCollection(slug); }
  catch (error) {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  }
}
