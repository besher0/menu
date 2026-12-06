import { RestaurantCollection } from "@/components/public/restaurant-collection";
import { preferredCollectionUrl } from "@/lib/public-routes";
import type { Metadata } from "next";
import { getPublicEntry } from "@/lib/public-menu-page";
import { publicMenuMetadata } from "@/lib/public-menu-metadata";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getPublicEntry(slug);

  if (entry.kind === "collection") {
    const collection = entry.collection;

    return {
      title: collection.name + " | تجمع مطاعم",
      alternates: {
        canonical: preferredCollectionUrl(slug)
      },
      openGraph: {
        title: collection.name,
        url: preferredCollectionUrl(slug),
        images: collection.heroImageUrl
          ? [collection.heroImageUrl] : undefined
      }
    };
  }

  return publicMenuMetadata(entry.menu, { view: "home" });
}

// The persistent restaurant layout owns the original public UI. This route
// keeps direct entry, server metadata and Next's normal route/error boundaries.
export default async function PublicPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const entry = await getPublicEntry(slug);

  if (entry.kind === "collection") {
    return <RestaurantCollection collection={entry.collection} />;
  }

  return null;
}
